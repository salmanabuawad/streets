import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { Download, FileSpreadsheet, CheckCircle, AlertTriangle, RefreshCw, Loader2, Play } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { Municipality, ExportJob, ExportReadinessResult } from '../types';

/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

const EXPORT_TYPES = [
  { value: 'csv',               label: 'CSV' },
  { value: 'excel',             label: 'Excel' },
  { value: 'government_format', label: 'Government Format' },
];

const STATUS_FILTERS = [
  { value: 'all',          label: 'All Statuses' },
  { value: 'approved',     label: 'Approved Only' },
  { value: 'export_ready', label: 'Export Ready' },
];

const JOB_STATUS_COLORS: Record<string, string> = {
  pending:    'bg-gray-100 text-gray-600',
  running:    'bg-blue-100 text-blue-700',
  completed:  'bg-green-100 text-green-700',
  failed:     'bg-red-100 text-red-700',
};

function ExportDownloadCell({ data }: { data: ExportJob }) {
  if (data?.status !== 'completed') return null;
  return (
    <a
      href={api.exportDownload(data.id, '')}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs font-medium"
    >
      <Download className="w-3.5 h-3.5" /> Download
    </a>
  );
}

function JobStatusBadge({ value }: { value: string }) {
  const cls = JOB_STATUS_COLORS[value] ?? 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {value}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                    */
/* ------------------------------------------------------------------ */

export function ExportCenterPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  // Municipalities
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [selectedMunicipalityId, setSelectedMunicipalityId] = useState<number | null>(null);

  // Export config
  const [exportType, setExportType] = useState('csv');
  const [statusFilter, setStatusFilter] = useState('all');
  const [includeUnresolved, setIncludeUnresolved] = useState(false);

  // Readiness
  const [readiness, setReadiness] = useState<ExportReadinessResult | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);

  // Export execution
  const [runningExport, setRunningExport] = useState<ExportJob | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  // History
  const [exportJobs, setExportJobs] = useState<ExportJob[]>([]);

  // Error
  const [error, setError] = useState<string | null>(null);

  // Load municipalities + export history
  useEffect(() => {
    if (!token) return;
    api.municipalities(token).then(setMunicipalities).catch(() => {});
    loadHistory();
  }, [token]);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    try {
      setExportJobs(await api.exportJobs(token));
    } catch {
      // silent
    }
  }, [token]);

  // Check readiness
  async function handleCheckReadiness() {
    if (!token || selectedMunicipalityId == null) return;
    setReadinessLoading(true);
    setReadiness(null);
    setError(null);
    try {
      const r = await api.exportReadiness(selectedMunicipalityId, exportType, token);
      setReadiness(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to check readiness.');
    } finally {
      setReadinessLoading(false);
    }
  }

  // Run export
  async function handleRunExport() {
    if (!token || selectedMunicipalityId == null) return;
    setExportLoading(true);
    setRunningExport(null);
    setError(null);
    try {
      const filters: Record<string, any> = {};
      if (statusFilter !== 'all') filters.status = statusFilter;
      if (includeUnresolved) filters.include_unresolved = true;

      const job = await api.exportRun(
        { municipality_id: selectedMunicipalityId, export_type: exportType, filters },
        token,
      );
      setRunningExport(job);

      // Poll for completion
      const pollInterval = setInterval(async () => {
        try {
          const updated = await api.exportJob(job.id, token);
          setRunningExport(updated);
          if (updated.status === 'completed' || updated.status === 'failed') {
            clearInterval(pollInterval);
            setExportLoading(false);
            loadHistory();
          }
        } catch {
          clearInterval(pollInterval);
          setExportLoading(false);
        }
      }, 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed.');
      setExportLoading(false);
    }
  }

  // Download link
  function getDownloadUrl(jobId: number) {
    return api.exportDownload(jobId, token);
  }

  // History grid columns
  const historyColumns = useMemo<ColDef<ExportJob>[]>(() => [
    { field: 'id', headerName: '#', width: 70, sortable: true },
    { field: 'export_type', headerName: 'Type', width: 140, sortable: true, filter: true },
    {
      field: 'status',
      headerName: 'Status',
      width: 120,
      sortable: true,
      filter: true,
      cellRenderer: JobStatusBadge,
    },
    { field: 'total_records', headerName: 'Records', width: 100, sortable: true },
    {
      field: 'created_at',
      headerName: 'Created',
      width: 170,
      sortable: true,
      valueFormatter: p => p.value ? new Date(p.value).toLocaleString() : '',
    },
    {
      field: 'completed_at',
      headerName: 'Completed',
      width: 170,
      sortable: true,
      valueFormatter: p => p.value ? new Date(p.value).toLocaleString() : '',
    },
    {
      headerName: 'Download',
      width: 110,
      cellRenderer: ExportDownloadCell,
    },
  ], [token]);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  const selectedMunicipality = municipalities.find(m => m.id === selectedMunicipalityId);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Page header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Download className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">Export Center</h2>
      </div>

      <div className="page-body-scroll p-4 space-y-4 flex-1 min-h-0 overflow-auto">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
        )}

        {/* Configuration section */}
        <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5 space-y-4">
          <h3 className="text-sm font-semibold text-theme-text-primary flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-theme-tab-active" />
            Export Configuration
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Municipality */}
            <div>
              <label className="block text-xs font-medium text-theme-text-muted mb-1">Municipality</label>
              <select
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-theme-tab-active/30"
                value={selectedMunicipalityId ?? ''}
                onChange={e => {
                  setSelectedMunicipalityId(e.target.value ? Number(e.target.value) : null);
                  setReadiness(null);
                  setRunningExport(null);
                }}
              >
                <option value="">Select Municipality...</option>
                {municipalities.map(m => (
                  <option key={m.id} value={m.id}>{m.name_he}{m.name_en ? ` (${m.name_en})` : ''}</option>
                ))}
              </select>
            </div>

            {/* Export type */}
            <div>
              <label className="block text-xs font-medium text-theme-text-muted mb-1">Export Type</label>
              <div className="flex gap-2">
                {EXPORT_TYPES.map(t => (
                  <button
                    key={t.value}
                    onClick={() => { setExportType(t.value); setReadiness(null); }}
                    className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      exportType === t.value
                        ? 'border-theme-tab-active bg-theme-tab-active/10 text-theme-tab-active'
                        : 'border-gray-300 text-theme-text-muted hover:border-gray-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Status filter */}
            <div>
              <label className="block text-xs font-medium text-theme-text-muted mb-1">Status Filter</label>
              <select
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-theme-tab-active/30"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
              >
                {STATUS_FILTERS.map(f => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </div>

            {/* Include unresolved */}
            <div className="flex items-end">
              <label className="flex items-center gap-2 cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={includeUnresolved}
                  onChange={e => setIncludeUnresolved(e.target.checked)}
                  className="rounded border-gray-300 text-theme-tab-active focus:ring-theme-tab-active/30"
                />
                <span className="text-sm text-theme-text-primary">Include unresolved</span>
              </label>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
            <button
              onClick={handleCheckReadiness}
              disabled={!selectedMunicipalityId || readinessLoading}
              className="btn btn-secondary btn-md flex items-center gap-1.5"
            >
              {readinessLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle className="w-4 h-4" />
              )}
              Check Readiness
            </button>

            <button
              onClick={handleRunExport}
              disabled={!selectedMunicipalityId || exportLoading}
              className="btn btn-primary btn-md flex items-center gap-1.5"
            >
              {exportLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              Run Export
            </button>
          </div>
        </div>

        {/* Readiness summary */}
        {readiness && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm text-theme-text-muted">Total Records</div>
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5 text-slate-600" />
                </div>
              </div>
              <div className="text-3xl font-semibold text-theme-text-primary">{readiness.total}</div>
            </div>
            <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm text-theme-text-muted">Ready</div>
                <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                </div>
              </div>
              <div className="text-3xl font-semibold text-green-700">{readiness.ready}</div>
            </div>
            <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm text-theme-text-muted">Not Ready</div>
                <div className="w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-red-600" />
                </div>
              </div>
              <div className="text-3xl font-semibold text-red-700">{readiness.not_ready}</div>
            </div>
          </div>
        )}

        {/* Readiness issues */}
        {readiness && readiness.issues.length > 0 && (
          <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
            <h3 className="text-sm font-semibold text-theme-text-primary flex items-center gap-2 mb-3">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Issues ({readiness.issues.length})
            </h3>
            <div className="max-h-[200px] overflow-auto space-y-1">
              {readiness.issues.slice(0, 50).map((issue, i) => (
                <div key={i} className="flex items-start gap-2 text-xs py-1 border-b border-gray-50">
                  <span className="text-theme-text-muted font-mono shrink-0">Street #{issue.street_id}</span>
                  <span className="text-red-600">{issue.reasons.join('; ')}</span>
                </div>
              ))}
              {readiness.issues.length > 50 && (
                <div className="text-xs text-theme-text-muted pt-1">
                  ...and {readiness.issues.length - 50} more issues
                </div>
              )}
            </div>
          </div>
        )}

        {/* Running export progress */}
        {runningExport && (
          <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
            <div className="flex items-center gap-3">
              {runningExport.status === 'running' || runningExport.status === 'pending' ? (
                <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
              ) : runningExport.status === 'completed' ? (
                <CheckCircle className="w-5 h-5 text-green-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-red-600" />
              )}
              <div>
                <div className="text-sm font-semibold text-theme-text-primary">
                  Export #{runningExport.id} - <JobStatusBadge value={runningExport.status} />
                </div>
                <div className="text-xs text-theme-text-muted mt-0.5">
                  {runningExport.total_records} records | {runningExport.export_type}
                </div>
              </div>
              {runningExport.status === 'completed' && (
                <a
                  href={getDownloadUrl(runningExport.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto btn btn-primary btn-md flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download
                </a>
              )}
            </div>
          </div>
        )}

        {/* Export history */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-theme-text-primary">Export History</h3>
            <button
              onClick={loadHistory}
              className="btn btn-secondary btn-md flex items-center gap-1.5 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <div className="h-[300px]">
            <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
              <AgGridReact
                rowData={exportJobs}
                columnDefs={historyColumns}
                defaultColDef={defaultColDef}
                pagination
                paginationPageSize={10}
                paginationPageSizeSelector={[10, 25, 50]}
                getRowId={p => String(p.data.id)}
              />
            </div>
          </div>
        </div>

        {/* Empty state when no municipality selected */}
        {!selectedMunicipalityId && (
          <div className="flex flex-col items-center justify-center py-8 text-theme-text-muted">
            <FileSpreadsheet className="w-12 h-12 mb-3 opacity-30" />
            <div className="text-sm">Select a municipality to configure and run exports.</div>
          </div>
        )}
      </div>
    </div>
  );
}
