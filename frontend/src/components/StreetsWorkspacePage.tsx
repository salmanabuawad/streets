import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, RowClickedEvent } from 'ag-grid-community';
import { MapPinned, RefreshCw, Search, Link2, Unlink, MapPin, CheckCircle, XCircle } from 'lucide-react';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { StreetFull } from '../types';

/* ------------------------------------------------------------------ */
/*  Status badge helpers                                              */
/* ------------------------------------------------------------------ */

const WORKFLOW_COLORS: Record<string, string> = {
  draft:        'bg-gray-100 text-gray-600',
  imported:     'bg-blue-100 text-blue-700',
  validated:    'bg-green-100 text-green-700',
  approved:     'bg-emerald-100 text-emerald-700',
  export_ready: 'bg-cyan-100 text-cyan-700',
  rejected:     'bg-red-100 text-red-700',
};

const LINK_COLORS: Record<string, string> = {
  unlinked:    'bg-gray-100 text-gray-600',
  linked:      'bg-green-100 text-green-700',
  partial:     'bg-amber-100 text-amber-700',
  no_geometry: 'bg-slate-100 text-slate-600',
  approved:    'bg-emerald-100 text-emerald-700',
};

const GOV_COLORS: Record<string, string> = {
  pending:       'bg-gray-100 text-gray-600',
  exact_match:   'bg-green-100 text-green-700',
  synonym_match: 'bg-blue-100 text-blue-700',
  no_match:      'bg-red-100 text-red-700',
  ambiguous:     'bg-amber-100 text-amber-700',
};

function WorkflowBadgeCell({ value }: { value: string }) {
  return <Badge value={value} colorMap={WORKFLOW_COLORS} />;
}

function LinkBadgeCell({ value }: { value: string }) {
  return <Badge value={value} colorMap={LINK_COLORS} />;
}

function GovBadgeCell({ value }: { value: string }) {
  return <Badge value={value} colorMap={GOV_COLORS} />;
}

function Badge({ value, colorMap }: { value: string | null | undefined; colorMap: Record<string, string> }) {
  const label = value ?? 'unknown';
  const cls = colorMap[label] ?? 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label.replace(/_/g, ' ')}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Main component                                                    */
/* ------------------------------------------------------------------ */

export function StreetsWorkspacePage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [streets, setStreets] = useState<StreetFull[]>([]);
  const [selectedStreet, setSelectedStreet] = useState<StreetFull | null>(null);
  const [segments, setSegments] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);

  // Load streets
  const loadStreets = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.streets(token);
      // Cast to StreetFull - the full endpoint may return extended fields
      setStreets(data as unknown as StreetFull[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load streets.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadStreets(); }, [loadStreets]);

  // Filter streets by search
  const filteredStreets = useMemo(() => {
    if (!searchText.trim()) return streets;
    const q = searchText.toLowerCase();
    return streets.filter(s =>
      s.name_he.toLowerCase().includes(q) ||
      (s.name_ar ?? '').toLowerCase().includes(q) ||
      (s.name_en ?? '').toLowerCase().includes(q) ||
      (s.municipality_name ?? '').toLowerCase().includes(q)
    );
  }, [streets, searchText]);

  // Column definitions
  const columnDefs = useMemo<ColDef<StreetFull>[]>(() => [
    { field: 'name_he', headerName: 'Name (HE)', flex: 1, sortable: true, filter: true, minWidth: 150 },
    {
      headerName: 'Municipality',
      width: 140,
      sortable: true,
      filter: true,
      valueGetter: p => p.data?.municipality_name ?? '',
    },
    {
      field: 'workflow_status',
      headerName: 'Workflow',
      width: 120,
      sortable: true,
      filter: true,
      cellRenderer: WorkflowBadgeCell,
    },
    {
      field: 'map_link_status',
      headerName: 'Map Link',
      width: 120,
      sortable: true,
      filter: true,
      cellRenderer: LinkBadgeCell,
    },
    {
      field: 'gov_validation_status',
      headerName: 'Gov Status',
      width: 120,
      sortable: true,
      filter: true,
      cellRenderer: GovBadgeCell,
    },
  ], []);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  // Row click
  function onRowClicked(e: RowClickedEvent<StreetFull>) {
    const street = e.data ?? null;
    setSelectedStreet(street);
    setCandidates([]);
    if (street) {
      // Load segments for the municipality
      api.segments(street.municipality_id, token).then(setSegments).catch(() => setSegments([]));
    }
  }

  // Link panel actions
  async function handleFindCandidates() {
    if (!selectedStreet || !token) return;
    setLinkLoading(true);
    try {
      const c = await api.mapCandidates(selectedStreet.id, token);
      setCandidates(c);
    } catch {
      setCandidates([]);
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleAssign(segmentIds: number[]) {
    if (!selectedStreet || !token || segmentIds.length === 0) return;
    setLinkLoading(true);
    try {
      await api.mapAssignSegments(selectedStreet.id, segmentIds, token);
      loadStreets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Assign failed.');
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleUnassign(segmentIds: number[]) {
    if (!selectedStreet || !token || segmentIds.length === 0) return;
    setLinkLoading(true);
    try {
      await api.mapUnassignSegments(selectedStreet.id, segmentIds, token);
      loadStreets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unassign failed.');
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleApproveLink() {
    if (!selectedStreet || !token) return;
    setLinkLoading(true);
    try {
      await api.mapApproveLink(selectedStreet.id, token);
      loadStreets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Approve failed.');
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleMarkNoGeometry() {
    if (!selectedStreet || !token) return;
    setLinkLoading(true);
    try {
      await api.mapMarkNoGeometry(selectedStreet.id, token);
      loadStreets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mark failed.');
    } finally {
      setLinkLoading(false);
    }
  }

  // Build GeoJSON feature collection from segments
  const segmentGeoJSON = useMemo(() => {
    const features = segments
      .filter(s => s.geometry)
      .map(s => ({
        type: 'Feature' as const,
        geometry: s.geometry,
        properties: { id: s.id, street_id: s.street_id, ...s.properties },
      }));
    return { type: 'FeatureCollection' as const, features };
  }, [segments]);

  // Style segments - highlight ones linked to selected street
  function segmentStyle(feature: any) {
    const isLinked = selectedStreet && feature?.properties?.street_id === selectedStreet.id;
    return {
      color: isLinked ? '#2563eb' : '#6b7280',
      weight: isLinked ? 4 : 2,
      opacity: isLinked ? 1 : 0.5,
    };
  }

  const linkedSegmentCount = useMemo(() => {
    if (!selectedStreet) return 0;
    return segments.filter(s => s.street_id === selectedStreet.id).length;
  }, [segments, selectedStreet]);

  return (
    <div className="relative" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 124px)', overflow: 'hidden' }}>
      {/* Page header */}
      <div className="page-header px-4 py-3 flex items-center gap-3" style={{ flexShrink: 0 }}>
        <div className="page-header-icon"><MapPinned className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">Streets Workspace</h2>
        <span className="page-header-badge page-header-badge-default">{streets.length} streets</span>
      </div>

      {error && (
        <div className="mx-4 mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
      )}

      {/* Split layout — takes all remaining height */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, padding: '1rem', gap: '1rem', overflow: 'hidden' }}>
        {/* Left panel: street list (40%) */}
        <div style={{ width: '40%', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', flexShrink: 0 }}>
          {/* Search + refresh */}
          <div className="action-bar flex items-center gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-theme-text-muted" />
              <input
                type="text"
                placeholder="Search streets..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-theme-tab-active/30"
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
              />
            </div>
            <button
              onClick={loadStreets}
              className="btn btn-secondary btn-md flex items-center gap-1.5"
              disabled={loading}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* AG Grid */}
          <div className="flex-1 min-h-0">
            <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
              <AgGridReact
                rowData={filteredStreets}
                columnDefs={columnDefs}
                defaultColDef={defaultColDef}
                rowSelection={{ mode: 'singleRow' }}
                onRowClicked={onRowClicked}
                pagination
                paginationPageSize={50}
                paginationPageSizeSelector={[25, 50, 100]}
                getRowId={p => String(p.data.id)}
              />
            </div>
          </div>
        </div>

        {/* Right panel: map (60%) */}
        <div className="rounded-xl border border-theme-card-border shadow-sm" style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
          <MapContainer
            center={[31.5, 34.8]}
            zoom={8}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            scrollWheelZoom={true}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {segmentGeoJSON.features.length > 0 && (
              <GeoJSON
                key={JSON.stringify(segmentGeoJSON)}
                data={segmentGeoJSON as any}
                style={segmentStyle}
              />
            )}
          </MapContainer>

          {/* Link panel overlay */}
          {selectedStreet && (
            <div className="absolute top-3 right-3 w-72 bg-white/95 backdrop-blur-sm rounded-xl border border-theme-card-border shadow-lg overflow-hidden z-[1000]">
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-theme-text-primary flex items-center gap-1.5">
                  <Link2 className="w-4 h-4" /> Link Panel
                </h3>
                <button
                  onClick={() => setSelectedStreet(null)}
                  className="text-theme-text-muted hover:text-theme-text-primary"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                {/* Street details */}
                <div>
                  <div className="text-sm font-semibold text-theme-text-primary">{selectedStreet.name_he}</div>
                  {selectedStreet.name_ar && (
                    <div className="text-xs text-theme-text-muted">{selectedStreet.name_ar}</div>
                  )}
                  {selectedStreet.name_en && (
                    <div className="text-xs text-theme-text-muted">{selectedStreet.name_en}</div>
                  )}
                  <div className="text-xs text-theme-text-muted mt-1">
                    {selectedStreet.municipality_name ?? `Municipality #${selectedStreet.municipality_id}`}
                  </div>
                </div>

                {/* Status badges */}
                <div className="flex flex-wrap gap-1.5">
                  <Badge value={selectedStreet.workflow_status} colorMap={WORKFLOW_COLORS} />
                  <Badge value={selectedStreet.map_link_status} colorMap={LINK_COLORS} />
                  <Badge value={selectedStreet.gov_validation_status} colorMap={GOV_COLORS} />
                </div>

                {/* Linked segments count */}
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="w-4 h-4 text-theme-text-muted" />
                  <span className="text-theme-text-muted">Linked segments:</span>
                  <span className="font-semibold text-theme-text-primary">{linkedSegmentCount}</span>
                </div>

                {/* Candidates list */}
                {candidates.length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-theme-text-muted mb-1">
                      Candidates ({candidates.length})
                    </div>
                    <div className="max-h-[120px] overflow-auto space-y-1">
                      {candidates.map((c: any) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between bg-gray-50 rounded px-2 py-1 text-xs"
                        >
                          <span>Segment #{c.id}</span>
                          <button
                            onClick={() => handleAssign([c.id])}
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            Assign
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                <div className="space-y-2 pt-1">
                  <button
                    onClick={handleFindCandidates}
                    disabled={linkLoading}
                    className="w-full btn btn-primary btn-md flex items-center justify-center gap-1.5 text-xs"
                  >
                    <Search className={`w-3.5 h-3.5 ${linkLoading ? 'animate-spin' : ''}`} />
                    Find Candidates
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => {
                        const linked = segments.filter(s => s.street_id === selectedStreet.id).map(s => s.id);
                        if (linked.length > 0) handleUnassign(linked);
                      }}
                      className="btn btn-secondary btn-md flex items-center justify-center gap-1 text-xs"
                    >
                      <Unlink className="w-3.5 h-3.5" /> Unassign
                    </button>
                    <button
                      onClick={handleMarkNoGeometry}
                      disabled={linkLoading}
                      className="btn btn-cancel btn-md flex items-center justify-center gap-1 text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" /> No Geometry
                    </button>
                  </div>

                  <button
                    onClick={handleApproveLink}
                    disabled={linkLoading}
                    className="w-full btn btn-primary btn-md flex items-center justify-center gap-1.5 text-xs"
                    style={{ backgroundColor: 'rgb(16 185 129)', borderColor: 'rgb(16 185 129)' }}
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Approve Link
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
