import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, RowClickedEvent } from 'ag-grid-community';
import { Shield, CheckCircle, AlertTriangle, XCircle, RefreshCw, Search } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { ImportJob, ImportJobRow, GovValidationSummary } from '../types';

/* ------------------------------------------------------------------ */
/*  Status colour helpers                                             */
/* ------------------------------------------------------------------ */

const STATUS_COLORS: Record<string, string> = {
  exact_match:    'bg-green-100 text-green-700',
  synonym_match:  'bg-blue-100 text-blue-700',
  probable_match: 'bg-cyan-100 text-cyan-700',
  ambiguous:      'bg-amber-100 text-amber-700',
  no_match:       'bg-red-100 text-red-700',
  invalid:        'bg-gray-100 text-gray-600',
};

function StatusBadge({ value }: { value: string | null | undefined }) {
  const label = value ?? 'unknown';
  const cls = STATUS_COLORS[label] ?? 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label.replace(/_/g, ' ')}
    </span>
  );
}

function ConfidenceCell({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="text-theme-text-muted">--</span>;
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? 'text-green-700' : pct >= 50 ? 'text-amber-700' : 'text-red-700';
  return <span className={`font-medium ${color}`}>{pct}%</span>;
}

/* ------------------------------------------------------------------ */
/*  Filter tabs                                                       */
/* ------------------------------------------------------------------ */

type FilterTab = 'all' | 'exact_match' | 'synonym_match' | 'no_match' | 'ambiguous';

const TABS: { key: FilterTab; label: string }[] = [
  { key: 'all',           label: 'All' },
  { key: 'exact_match',   label: 'Exact Match' },
  { key: 'synonym_match', label: 'Synonym' },
  { key: 'no_match',      label: 'No Match' },
  { key: 'ambiguous',     label: 'Ambiguous' },
];

/* ------------------------------------------------------------------ */
/*  Summary card helper                                               */
/* ------------------------------------------------------------------ */

interface SummaryCard {
  key: keyof GovValidationSummary;
  label: string;
  bg: string;
  text: string;
  icon: typeof CheckCircle;
}

const SUMMARY_CARDS: SummaryCard[] = [
  { key: 'total',         label: 'Total',          bg: 'bg-slate-100',  text: 'text-slate-700', icon: Shield },
  { key: 'exact_match',   label: 'Exact Match',    bg: 'bg-green-100',  text: 'text-green-700', icon: CheckCircle },
  { key: 'synonym_match', label: 'Synonym Match',  bg: 'bg-blue-100',   text: 'text-blue-700',  icon: CheckCircle },
  { key: 'probable_match',label: 'Probable Match',  bg: 'bg-cyan-100',   text: 'text-cyan-700',  icon: CheckCircle },
  { key: 'ambiguous',     label: 'Ambiguous',       bg: 'bg-amber-100',  text: 'text-amber-700', icon: AlertTriangle },
  { key: 'no_match',      label: 'No Match',        bg: 'bg-red-100',    text: 'text-red-700',   icon: XCircle },
];

/* ------------------------------------------------------------------ */
/*  Main component                                                    */
/* ------------------------------------------------------------------ */

export function GovValidationPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  // Data state
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [summary, setSummary] = useState<GovValidationSummary | null>(null);
  const [rows, setRows] = useState<ImportJobRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<ImportJobRow | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');

  // Load import jobs
  useEffect(() => {
    if (!token) return;
    api.importJobs(token).then(setJobs).catch(() => {});
  }, [token]);

  // Load summary + rows when job changes
  const loadJobData = useCallback(async (jobId: number) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setSelectedRow(null);
    try {
      const [s, r] = await Promise.all([
        api.govValidationSummary(jobId, token),
        api.govValidationRows(jobId, token),
      ]);
      setSummary(s);
      setRows(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load validation data.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (selectedJobId != null) loadJobData(selectedJobId);
  }, [selectedJobId, loadJobData]);

  // Run validation
  async function handleRunValidation() {
    if (!token || selectedJobId == null) return;
    setLoading(true);
    setError(null);
    try {
      const s = await api.govValidationRun(selectedJobId, token);
      setSummary(s);
      const r = await api.govValidationRows(selectedJobId, token);
      setRows(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Validation failed.');
    } finally {
      setLoading(false);
    }
  }

  // Resolve row
  async function handleResolve(rowId: number, action: 'accepted' | 'override' | 'skip') {
    if (!token) return;
    try {
      await api.govResolveRow(rowId, { resolution: action }, token);
      if (selectedJobId != null) loadJobData(selectedJobId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Resolve failed.');
    }
  }

  // Filtered rows
  const filteredRows = useMemo(() => {
    let result = rows;
    if (activeTab !== 'all') {
      result = result.filter(r => r.gov_match_status === activeTab);
    }
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      result = result.filter(r => {
        const mapped = r.mapped_data ?? {};
        return (
          (mapped.name_he ?? '').toLowerCase().includes(q) ||
          (mapped.name_ar ?? '').toLowerCase().includes(q) ||
          (mapped.name_en ?? '').toLowerCase().includes(q)
        );
      });
    }
    return result;
  }, [rows, activeTab, searchText]);

  // AG Grid columns
  const columnDefs = useMemo<ColDef<ImportJobRow>[]>(() => [
    { field: 'row_number', headerName: '#', width: 70, sortable: true },
    {
      headerName: 'Name (HE)',
      width: 180,
      sortable: true,
      filter: true,
      valueGetter: p => p.data?.mapped_data?.name_he ?? '',
    },
    {
      headerName: 'Name (AR)',
      width: 160,
      sortable: true,
      filter: true,
      valueGetter: p => p.data?.mapped_data?.name_ar ?? '',
    },
    {
      headerName: 'Name (EN)',
      width: 160,
      sortable: true,
      filter: true,
      valueGetter: p => p.data?.mapped_data?.name_en ?? '',
    },
    {
      field: 'gov_match_status',
      headerName: 'Match Status',
      width: 150,
      sortable: true,
      filter: true,
      cellRenderer: StatusBadge,
    },
    {
      headerName: 'Method',
      width: 130,
      sortable: true,
      valueGetter: p => p.data?.gov_match_details?.method ?? '',
    },
    {
      headerName: 'Confidence',
      width: 110,
      sortable: true,
      valueGetter: p => p.data?.gov_match_details?.confidence_score ?? null,
      cellRenderer: ConfidenceCell,
    },
  ], []);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  function onRowClicked(e: RowClickedEvent<ImportJobRow>) {
    setSelectedRow(e.data ?? null);
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Page header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Shield className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">Government Validation</h2>
        {summary && (
          <span className="page-header-badge page-header-badge-default">
            {summary.total} rows
          </span>
        )}
      </div>

      <div className="page-body-scroll p-4 space-y-4 flex-1 min-h-0 overflow-auto">
        {/* Action bar */}
        <div className="action-bar flex items-center gap-3 flex-wrap">
          {/* Job selector */}
          <select
            className="btn btn-secondary btn-md min-w-[240px]"
            value={selectedJobId ?? ''}
            onChange={e => setSelectedJobId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Select Import Job...</option>
            {jobs.map(j => (
              <option key={j.id} value={j.id}>
                #{j.id} - {j.file_name} ({j.status})
              </option>
            ))}
          </select>

          <button
            onClick={handleRunValidation}
            disabled={!selectedJobId || loading}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Run Validation
          </button>

          {/* Search */}
          <div className="relative ml-auto">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-theme-text-muted" />
            <input
              type="text"
              placeholder="Search names..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-theme-tab-active/30"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
        )}

        {/* Summary cards */}
        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {SUMMARY_CARDS.map(card => {
              const Icon = card.icon;
              return (
                <div key={card.key} className={`rounded-xl p-4 ${card.bg}`}>
                  <div className="flex items-center gap-2 mb-1">
                    <Icon className={`w-4 h-4 ${card.text}`} />
                    <span className={`text-xs font-medium ${card.text}`}>{card.label}</span>
                  </div>
                  <div className={`text-2xl font-bold ${card.text}`}>{summary[card.key]}</div>
                </div>
              );
            })}
          </div>
        )}

        {/* Filter tabs */}
        {selectedJobId != null && (
          <div className="flex items-center gap-1 border-b border-gray-200">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-theme-tab-active text-theme-tab-active'
                    : 'border-transparent text-theme-text-muted hover:text-theme-text-primary'
                }`}
              >
                {tab.label}
                {summary && tab.key !== 'all' && (
                  <span className="ml-1.5 text-xs opacity-70">
                    ({summary[tab.key as keyof GovValidationSummary] ?? 0})
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Main content area: grid + detail panel */}
        {selectedJobId != null && (
          <div className="flex gap-4 min-h-[400px]" style={{ height: 'calc(100vh - 420px)' }}>
            {/* AG Grid */}
            <div className={`flex-1 min-w-0 ${selectedRow ? 'w-3/5' : 'w-full'}`}>
              <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
                <AgGridReact
                  rowData={filteredRows}
                  columnDefs={columnDefs}
                  defaultColDef={defaultColDef}
                  rowSelection={{ mode: 'singleRow' }}
                  onRowClicked={onRowClicked}
                  pagination
                  paginationPageSize={25}
                  paginationPageSizeSelector={[25, 50, 100]}
                  getRowId={p => String(p.data.id)}
                />
              </div>
            </div>

            {/* Detail panel */}
            {selectedRow && (
              <div className="w-2/5 min-w-[300px] bg-white rounded-xl border border-theme-card-border shadow-sm flex flex-col overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-theme-text-primary">
                    Row #{selectedRow.row_number} Details
                  </h3>
                  <button
                    onClick={() => setSelectedRow(null)}
                    className="text-theme-text-muted hover:text-theme-text-primary"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-auto p-4 space-y-4">
                  {/* Names */}
                  <div>
                    <div className="text-xs font-medium text-theme-text-muted mb-1">Mapped Names</div>
                    <div className="space-y-1 text-sm">
                      <div><span className="font-medium">HE:</span> {selectedRow.mapped_data?.name_he ?? '--'}</div>
                      <div><span className="font-medium">AR:</span> {selectedRow.mapped_data?.name_ar ?? '--'}</div>
                      <div><span className="font-medium">EN:</span> {selectedRow.mapped_data?.name_en ?? '--'}</div>
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <div className="text-xs font-medium text-theme-text-muted mb-1">Match Status</div>
                    <StatusBadge value={selectedRow.gov_match_status} />
                  </div>

                  {/* Gov match details JSON */}
                  <div>
                    <div className="text-xs font-medium text-theme-text-muted mb-1">Government Match Details</div>
                    <pre className="bg-gray-50 rounded-lg p-3 text-xs overflow-auto max-h-[200px] border border-gray-200">
                      {JSON.stringify(selectedRow.gov_match_details ?? {}, null, 2)}
                    </pre>
                  </div>

                  {/* Resolve actions */}
                  <div>
                    <div className="text-xs font-medium text-theme-text-muted mb-2">Resolve</div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => handleResolve(selectedRow.id, 'accepted')}
                        className="btn btn-primary btn-md flex items-center gap-1.5 text-xs"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        onClick={() => handleResolve(selectedRow.id, 'override')}
                        className="btn btn-secondary btn-md flex items-center gap-1.5 text-xs"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" /> Override
                      </button>
                      <button
                        onClick={() => handleResolve(selectedRow.id, 'skip')}
                        className="btn btn-cancel btn-md flex items-center gap-1.5 text-xs"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Skip
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty state */}
        {!selectedJobId && (
          <div className="flex flex-col items-center justify-center py-16 text-theme-text-muted">
            <Shield className="w-12 h-12 mb-3 opacity-30" />
            <div className="text-sm">Select an import job to view government validation results.</div>
          </div>
        )}
      </div>
    </div>
  );
}
