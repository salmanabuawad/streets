import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { Download, RefreshCw } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

interface EntityGridPageProps<T extends object> {
  title: string;
  badgeLabel: string;
  icon: ReactNode;
  loader: (token: string) => Promise<T[]>;
  columns: ColDef<T>[];
  actionBarExtra?: ReactNode;
  refreshTrigger?: number;
}

export function EntityGridPage<T extends object>({ title, badgeLabel, icon, loader, columns, actionBarExtra, refreshTrigger }: EntityGridPageProps<T>) {
  const { session } = useApp();
  const [rows, setRows] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!session) return;
    try {
      setError(null);
      setRows(await loader(session.access_token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data.');
    }
  }

  useEffect(() => { load(); }, [session?.access_token, refreshTrigger]);
  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true, filter: true }), []);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon">{icon}</div>
        <h2 className="page-header-title">{title}</h2>
        <span className="page-header-badge page-header-badge-default">{rows.length} {badgeLabel}</span>
      </div>
      <div className="action-bar mx-4 mt-3 mb-2 flex items-center gap-2 shrink-0">
        <button onClick={load} className="btn btn-secondary btn-md flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Refresh</button>
        <button className="btn btn-cancel btn-md flex items-center gap-1.5"><Download className="w-4 h-4" /> Export</button>
        {actionBarExtra}
      </div>
      {error && <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>}
      <div className="flex-1 min-h-0 px-4 pb-4">
        <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
          <AgGridReact rowData={rows} columnDefs={columns} defaultColDef={defaultColDef} rowSelection={{ mode: 'multiRow' }} pagination paginationPageSize={25} paginationPageSizeSelector={[25, 50, 100]} />
        </div>
      </div>
    </div>
  );
}
