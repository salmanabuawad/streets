import { useState, useEffect, useMemo } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Loader2,
  ChevronRight,
  Play,
  ArrowLeft,
} from 'lucide-react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type {
  Municipality,
  ImportJob,
  ImportJobRow,
  ColumnMappingItem,
  GovValidationSummary,
} from '../types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STEPS = [
  { num: 1, label: 'Upload' },
  { num: 2, label: 'Map Columns' },
  { num: 3, label: 'Normalize & Validate' },
  { num: 4, label: 'Gov Validation' },
  { num: 5, label: 'Review' },
  { num: 6, label: 'Commit' },
] as const;

const TARGET_FIELDS = [
  '_skip',
  'name_he',
  'name_ar',
  'name_en',
  'official_number',
  'road_type',
] as const;

const SOURCE_TYPES = [
  { value: 'legacy_csv', label: 'Legacy CSV' },
  { value: 'legacy_xlsx', label: 'Legacy XLSX' },
];

const MODES = [
  { value: 'insert', label: 'Insert' },
  { value: 'upsert', label: 'Upsert' },
  { value: 'skip_duplicates', label: 'Skip Duplicates' },
  { value: 'preview', label: 'Preview' },
];

// ---------------------------------------------------------------------------
// Status badge helper
// ---------------------------------------------------------------------------

function statusColor(value: string | null | undefined): string {
  switch (value) {
    case 'valid':
    case 'exact_match':
      return 'bg-green-100 text-green-800';
    case 'warning':
    case 'synonym_match':
    case 'probable_match':
      return 'bg-amber-100 text-amber-800';
    case 'error':
    case 'no_match':
    case 'invalid':
      return 'bg-red-100 text-red-800';
    case 'pending':
      return 'bg-gray-100 text-gray-600';
    case 'ambiguous':
      return 'bg-amber-100 text-amber-800';
    case 'committed':
      return 'bg-green-100 text-green-800';
    case 'skipped':
      return 'bg-gray-100 text-gray-600';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}

function StatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-xs text-theme-text-muted">--</span>;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(value)}`}
    >
      {value.replace(/_/g, ' ')}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Detect default column mappings
// ---------------------------------------------------------------------------

function guessMapping(sourceColumns: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const guesses: Record<string, string[]> = {
    name_he: ['name_he', 'name_heb', 'hebrew_name', 'heb_name', 'street_name_he', 'שם_רחוב'],
    name_ar: ['name_ar', 'name_ara', 'arabic_name', 'ara_name', 'street_name_ar'],
    name_en: ['name_en', 'name_eng', 'english_name', 'eng_name', 'street_name_en'],
    official_number: ['official_number', 'official_code', 'code', 'street_code', 'מספר_רשמי'],
    road_type: ['road_type', 'type', 'street_type', 'סוג_כביש'],
  };

  for (const col of sourceColumns) {
    const lower = col.toLowerCase().trim();
    let matched = false;
    for (const [target, patterns] of Object.entries(guesses)) {
      if (patterns.includes(lower)) {
        map[col] = target;
        matched = true;
        break;
      }
    }
    if (!matched) {
      map[col] = '_skip';
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function ImportCenterPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  // Wizard state
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 state
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [municipalityId, setMunicipalityId] = useState<number | ''>('');
  const [sourceType, setSourceType] = useState('legacy_csv');
  const [mode, setMode] = useState('insert');
  const [file, setFile] = useState<File | null>(null);

  // Job state (shared across steps)
  const [job, setJob] = useState<ImportJob | null>(null);
  const [rows, setRows] = useState<ImportJobRow[]>([]);

  // Step 2 state
  const [sourceColumns, setSourceColumns] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});

  // Step 3 state
  const [normalizeRan, setNormalizeRan] = useState(false);
  const [validateRan, setValidateRan] = useState(false);

  // Step 4 state
  const [govSummary, setGovSummary] = useState<GovValidationSummary | null>(null);

  // Step 5 state
  const [reviewFilter, setReviewFilter] = useState<string>('all');

  // Step 6 state
  const [commitResult, setCommitResult] = useState<ImportJob | null>(null);

  // ---------------------------------------------------------------------------
  // Load municipalities on mount
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!token) return;
    api.municipalities(token).then(setMunicipalities).catch(() => {});
  }, [token]);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  async function refreshJob() {
    if (!job || !token) return null;
    const updated = await api.importJob(job.id, token);
    setJob(updated);
    return updated;
  }

  async function loadRows(status?: string) {
    if (!job || !token) return;
    const r = await api.importJobRows(job.id, token, status === 'all' ? undefined : status);
    setRows(r);
  }

  function resetWizard() {
    setStep(1);
    setJob(null);
    setRows([]);
    setSourceColumns([]);
    setColumnMap({});
    setNormalizeRan(false);
    setValidateRan(false);
    setGovSummary(null);
    setReviewFilter('all');
    setCommitResult(null);
    setFile(null);
    setError(null);
  }

  // ---------------------------------------------------------------------------
  // Step 1 - Upload
  // ---------------------------------------------------------------------------

  async function handleUpload() {
    if (!file || !municipalityId || !token) return;
    setLoading(true);
    setError(null);
    try {
      const created = await api.importUpload(file, Number(municipalityId), sourceType, mode, token);
      setJob(created);

      // Fetch rows to extract source columns
      const jobRows = await api.importJobRows(created.id, token);
      setRows(jobRows);

      if (jobRows.length > 0 && jobRows[0].raw_data) {
        const cols = Object.keys(jobRows[0].raw_data);
        setSourceColumns(cols);
        setColumnMap(guessMapping(cols));
      }

      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Step 2 - Map Columns
  // ---------------------------------------------------------------------------

  async function handleApplyMapping() {
    if (!job || !token) return;
    setLoading(true);
    setError(null);
    try {
      const mappings: ColumnMappingItem[] = Object.entries(columnMap)
        .filter(([, target]) => target !== '_skip')
        .map(([source_column, target_field]) => ({ source_column, target_field }));

      const updated = await api.importMapColumns(job.id, mappings, token);
      setJob(updated);
      setStep(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mapping failed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Step 3 - Normalize & Validate
  // ---------------------------------------------------------------------------

  async function handleNormalize() {
    if (!job || !token) return;
    setLoading(true);
    setError(null);
    try {
      const updated = await api.importNormalize(job.id, token);
      setJob(updated);
      setNormalizeRan(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Normalization failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleValidate() {
    if (!job || !token) return;
    setLoading(true);
    setError(null);
    try {
      const updated = await api.importValidate(job.id, token);
      setJob(updated);
      setValidateRan(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Validation failed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Step 4 - Gov Validation
  // ---------------------------------------------------------------------------

  async function handleGovValidation() {
    if (!job || !token) return;
    setLoading(true);
    setError(null);
    try {
      const summary = await api.govValidationRun(job.id, token);
      setGovSummary(summary);
      await refreshJob();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Government validation failed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Step 5 - Review
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (step === 5 && job && token) {
      loadRows(reviewFilter);
    }
  }, [step, reviewFilter, job?.id]);

  const reviewColumns = useMemo<ColDef<ImportJobRow>[]>(
    () => [
      { field: 'row_number', headerName: '#', width: 70, sortable: true },
      {
        headerName: 'Name (HE)',
        valueGetter: (p) => p.data?.mapped_data?.name_he ?? '',
        flex: 1,
        minWidth: 150,
      },
      {
        headerName: 'Name (AR)',
        valueGetter: (p) => p.data?.mapped_data?.name_ar ?? '',
        flex: 1,
        minWidth: 150,
      },
      {
        headerName: 'Name (EN)',
        valueGetter: (p) => p.data?.mapped_data?.name_en ?? '',
        flex: 1,
        minWidth: 150,
      },
      {
        headerName: 'Road Type',
        valueGetter: (p) => p.data?.mapped_data?.road_type ?? '',
        width: 120,
      },
      {
        field: 'validation_status',
        headerName: 'Validation',
        width: 130,
        cellRenderer: StatusBadge,
      },
      {
        field: 'gov_match_status',
        headerName: 'Gov Match',
        width: 130,
        cellRenderer: StatusBadge,
      },
      {
        field: 'commit_status',
        headerName: 'Commit',
        width: 110,
        cellRenderer: StatusBadge,
      },
    ],
    [],
  );

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true, filter: true }), []);

  // ---------------------------------------------------------------------------
  // Step 6 - Commit
  // ---------------------------------------------------------------------------

  async function handleCommit() {
    if (!job || !token) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.importCommit(job.id, token);
      setCommitResult(result);
      setJob(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Commit failed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------

  function renderStepIndicator() {
    return (
      <div className="flex items-center gap-1 px-4 py-3 overflow-x-auto shrink-0">
        {STEPS.map((s, i) => {
          const isActive = s.num === step;
          const isComplete = s.num < step;
          return (
            <div key={s.num} className="flex items-center">
              {i > 0 && (
                <ChevronRight
                  className={`w-4 h-4 mx-1 shrink-0 ${
                    isComplete ? 'text-green-500' : 'text-theme-text-muted'
                  }`}
                />
              )}
              <button
                onClick={() => {
                  if (isComplete) setStep(s.num);
                }}
                disabled={!isComplete}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : isComplete
                      ? 'bg-green-100 text-green-700 hover:bg-green-200 cursor-pointer'
                      : 'bg-gray-100 text-gray-400 cursor-default'
                }`}
              >
                {isComplete ? (
                  <CheckCircle className="w-3.5 h-3.5" />
                ) : (
                  <span className="w-4 h-4 flex items-center justify-center rounded-full bg-white/20 text-[10px] font-bold">
                    {s.num}
                  </span>
                )}
                {s.label}
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  function renderError() {
    if (!error) return null;
    return (
      <div className="mx-4 mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm flex items-start gap-2">
        <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Step renderers
  // ---------------------------------------------------------------------------

  function renderStep1() {
    return (
      <div className="p-4 space-y-4 max-w-xl">
        {/* Municipality */}
        <div>
          <label className="label-base block mb-1">Municipality</label>
          <select
            value={municipalityId}
            onChange={(e) => setMunicipalityId(e.target.value ? Number(e.target.value) : '')}
            className="input-base w-full"
          >
            <option value="">Select municipality...</option>
            {municipalities.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name_he}
                {m.name_en ? ` / ${m.name_en}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Source Type */}
        <div>
          <label className="label-base block mb-1">Source Type</label>
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value)}
            className="input-base w-full"
          >
            {SOURCE_TYPES.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        {/* Mode */}
        <div>
          <label className="label-base block mb-1">Mode</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="input-base w-full"
          >
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        {/* File */}
        <div>
          <label className="label-base block mb-1">File</label>
          <input
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="input-base w-full"
          />
        </div>

        {/* Upload button */}
        <button
          onClick={handleUpload}
          disabled={loading || !file || !municipalityId}
          className="btn btn-primary btn-md flex items-center gap-1.5"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          Upload
        </button>
      </div>
    );
  }

  function renderStep2() {
    if (sourceColumns.length === 0) {
      return (
        <div className="p-4 text-theme-text-muted text-sm">
          No columns detected. The uploaded file may be empty.
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 max-w-2xl">
        <p className="text-sm text-theme-text-muted">
          Map each source column to a target field, or skip it.
        </p>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3 text-xs font-semibold text-theme-text-muted uppercase tracking-wider pb-1 border-b border-theme-card-border">
            <span>Source Column</span>
            <span>Target Field</span>
          </div>
          {sourceColumns.map((col) => (
            <div key={col} className="grid grid-cols-2 gap-3 items-center">
              <span className="text-sm text-theme-text-primary font-mono truncate" title={col}>
                {col}
              </span>
              <select
                value={columnMap[col] ?? '_skip'}
                onChange={(e) =>
                  setColumnMap((prev) => ({ ...prev, [col]: e.target.value }))
                }
                className="input-base w-full"
              >
                {TARGET_FIELDS.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf === '_skip' ? '(skip)' : tf}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setStep(1)}
            className="btn btn-cancel btn-md flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={handleApplyMapping}
            disabled={loading}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            Apply Mapping
          </button>
        </div>
      </div>
    );
  }

  function renderStep3() {
    return (
      <div className="p-4 space-y-4 max-w-xl">
        {/* Normalization */}
        <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-3">
          <h3 className="text-sm font-semibold text-theme-text-primary">Normalization</h3>
          <button
            onClick={handleNormalize}
            disabled={loading || normalizeRan}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {loading && !normalizeRan ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : normalizeRan ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {normalizeRan ? 'Normalization Complete' : 'Run Normalization'}
          </button>
        </div>

        {/* Validation */}
        <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-3">
          <h3 className="text-sm font-semibold text-theme-text-primary">Validation</h3>
          <button
            onClick={handleValidate}
            disabled={loading || !normalizeRan || validateRan}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {loading && normalizeRan && !validateRan ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : validateRan ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {validateRan ? 'Validation Complete' : 'Run Validation'}
          </button>
        </div>

        {/* Summary */}
        {job && (normalizeRan || validateRan) && (
          <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-2">
            <h3 className="text-sm font-semibold text-theme-text-primary">Summary</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <SummaryCard label="Total" value={job.total_rows} color="blue" />
              <SummaryCard label="Valid" value={job.valid_rows} color="green" />
              <SummaryCard label="Warnings" value={job.warning_rows} color="amber" />
              <SummaryCard label="Errors" value={job.error_rows} color="red" />
            </div>
          </div>
        )}

        {/* Nav */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setStep(2)}
            className="btn btn-cancel btn-md flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={() => setStep(4)}
            disabled={!validateRan}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            Continue <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  function renderStep4() {
    return (
      <div className="p-4 space-y-4 max-w-xl">
        <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-3">
          <h3 className="text-sm font-semibold text-theme-text-primary">
            Government Validation
          </h3>
          <p className="text-xs text-theme-text-muted">
            Match imported street names against the government registry.
          </p>
          <button
            onClick={handleGovValidation}
            disabled={loading || !!govSummary}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : govSummary ? (
              <CheckCircle className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {govSummary ? 'Gov Validation Complete' : 'Run Government Validation'}
          </button>
        </div>

        {govSummary && (
          <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-2">
            <h3 className="text-sm font-semibold text-theme-text-primary">Results</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              <SummaryCard label="Total" value={govSummary.total} color="blue" />
              <SummaryCard label="Exact Match" value={govSummary.exact_match} color="green" />
              <SummaryCard label="Synonym Match" value={govSummary.synonym_match} color="amber" />
              <SummaryCard label="Probable" value={govSummary.probable_match} color="amber" />
              <SummaryCard label="Ambiguous" value={govSummary.ambiguous} color="amber" />
              <SummaryCard label="No Match" value={govSummary.no_match} color="red" />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={() => setStep(3)}
            className="btn btn-cancel btn-md flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={() => setStep(5)}
            disabled={!govSummary}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            Continue <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  function renderStep5() {
    const filters = [
      { key: 'all', label: 'All' },
      { key: 'valid', label: 'Valid' },
      { key: 'warning', label: 'Warnings' },
      { key: 'error', label: 'Errors' },
    ];

    return (
      <div className="flex flex-col flex-1 min-h-0 p-4 space-y-3">
        {/* Filter tabs */}
        <div className="action-bar flex items-center gap-2 shrink-0">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setReviewFilter(f.key)}
              className={`btn btn-md ${
                reviewFilter === f.key ? 'btn-primary' : 'btn-secondary'
              }`}
            >
              {f.label}
              {f.key === 'all' && job ? ` (${job.total_rows})` : ''}
              {f.key === 'valid' && job ? ` (${job.valid_rows})` : ''}
              {f.key === 'warning' && job ? ` (${job.warning_rows})` : ''}
              {f.key === 'error' && job ? ` (${job.error_rows})` : ''}
            </button>
          ))}

          <button
            onClick={() => loadRows(reviewFilter)}
            className="btn btn-secondary btn-md flex items-center gap-1.5 ml-auto"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        {/* Grid */}
        <div className="flex-1 min-h-0">
          <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
            <AgGridReact
              rowData={rows}
              columnDefs={reviewColumns}
              defaultColDef={defaultColDef}
              pagination
              paginationPageSize={50}
              paginationPageSizeSelector={[25, 50, 100]}
              getRowId={(params) => String(params.data.id)}
            />
          </div>
        </div>

        {/* Nav */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setStep(4)}
            className="btn btn-cancel btn-md flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={() => setStep(6)}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            Continue <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  function renderStep6() {
    if (commitResult) {
      const imported = commitResult.valid_rows;
      const skipped = commitResult.total_rows - commitResult.valid_rows;
      return (
        <div className="p-4 space-y-4 max-w-xl">
          <div className="bg-white rounded-xl border border-green-200 p-6 space-y-3 text-center">
            <CheckCircle className="w-10 h-10 text-green-500 mx-auto" />
            <h3 className="text-lg font-semibold text-theme-text-primary">Import Complete</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <SummaryCard label="Imported" value={imported} color="green" />
              <SummaryCard label="Skipped" value={skipped} color="gray" />
            </div>
            {commitResult.error_rows > 0 && (
              <p className="text-xs text-amber-600 flex items-center justify-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                {commitResult.error_rows} rows had errors and were not imported.
              </p>
            )}
          </div>
          <button
            onClick={resetWizard}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" /> New Import
          </button>
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 max-w-xl">
        <div className="bg-white rounded-xl border border-theme-card-border p-4 space-y-3">
          <h3 className="text-sm font-semibold text-theme-text-primary">Commit Summary</h3>
          {job && (
            <div className="space-y-1 text-sm text-theme-text-muted">
              <p>
                File: <span className="font-medium text-theme-text-primary">{job.file_name}</span>
              </p>
              <p>
                Mode: <span className="font-medium text-theme-text-primary">{job.mode}</span>
              </p>
              <p>
                Total rows:{' '}
                <span className="font-medium text-theme-text-primary">{job.total_rows}</span>
              </p>
              <p>
                Valid (will import):{' '}
                <span className="font-medium text-green-600">{job.valid_rows}</span>
              </p>
              {job.warning_rows > 0 && (
                <p>
                  Warnings:{' '}
                  <span className="font-medium text-amber-600">{job.warning_rows}</span>
                </p>
              )}
              {job.error_rows > 0 && (
                <p>
                  Errors (will skip):{' '}
                  <span className="font-medium text-red-600">{job.error_rows}</span>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setStep(5)}
            className="btn btn-cancel btn-md flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <button
            onClick={handleCommit}
            disabled={loading}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle className="w-4 h-4" />
            )}
            Commit Import
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Main render
  // ---------------------------------------------------------------------------

  const stepRenderers: Record<number, () => JSX.Element> = {
    1: renderStep1,
    2: renderStep2,
    3: renderStep3,
    4: renderStep4,
    5: renderStep5,
    6: renderStep6,
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon">
          <FileSpreadsheet className="w-4 h-4 text-white" />
        </div>
        <h2 className="page-header-title">Import Center</h2>
        {job && (
          <span className="page-header-badge page-header-badge-default text-xs">
            Job #{job.id} &mdash; {job.status}
          </span>
        )}
      </div>

      {/* Step indicator */}
      {renderStepIndicator()}

      {/* Error banner */}
      {renderError()}

      {/* Step content */}
      <div className="flex-1 min-h-0 flex flex-col overflow-auto bg-theme-content">
        {stepRenderers[step]?.()}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small reusable summary card
// ---------------------------------------------------------------------------

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: 'blue' | 'green' | 'amber' | 'red' | 'gray';
}) {
  const colors: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    green: 'bg-green-50 text-green-700 border-green-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    gray: 'bg-gray-50 text-gray-600 border-gray-200',
  };

  return (
    <div className={`rounded-lg border p-3 text-center ${colors[color]}`}>
      <div className="text-lg font-semibold">{value}</div>
      <div className="text-xs">{label}</div>
    </div>
  );
}
