import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, GridReadyEvent, IRowNode } from 'ag-grid-community';
import { Globe, Download, MapPinned, Loader2, CheckCircle, RefreshCw } from 'lucide-react';
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet';
import type { FeatureCollection } from 'geojson';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { Municipality } from '../types';

interface OsmWay {
  osm_id: number;
  name_he?: string;
  name_ar?: string;
  name_en?: string;
  highway_type?: string;
  geometry?: any;
}

export function OsmImportPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [selectedMuniId, setSelectedMuniId] = useState<number | null>(null);
  const [ways, setWays] = useState<OsmWay[]>([]);
  const [fetching, setFetching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const gridRef = useRef<AgGridReact<OsmWay>>(null);
  const mapRef = useRef<L.Map | null>(null);

  // Load municipalities
  useEffect(() => {
    if (!token) return;
    api.municipalities(token).then(setMunicipalities).catch(() => {});
  }, [token]);

  const selectedMuni = useMemo(
    () => municipalities.find(m => m.id === selectedMuniId) ?? null,
    [municipalities, selectedMuniId],
  );

  // Fetch OSM data
  const handleFetch = useCallback(async () => {
    if (!selectedMuni) return;
    setFetching(true);
    setError(null);
    setImportResult(null);
    setWays([]);
    setSelectedIds(new Set());
    try {
      const res = await api.osmFetch(selectedMuni.name_he, undefined, token);
      const fetched: OsmWay[] = res.ways ?? res ?? [];
      setWays(fetched);
      // Auto-select all
      setSelectedIds(new Set(fetched.map(w => w.osm_id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to fetch OSM data.');
    } finally {
      setFetching(false);
    }
  }, [selectedMuni, token]);

  // Import selected
  const handleImport = useCallback(async () => {
    if (!selectedMuniId || selectedIds.size === 0) return;
    setImporting(true);
    setError(null);
    setImportResult(null);
    try {
      const selected = ways.filter(w => selectedIds.has(w.osm_id));
      const res = await api.osmImport(selectedMuniId, selected, token);
      setImportResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }, [selectedMuniId, selectedIds, ways, token]);

  // Build GeoJSON for map
  const geoJson = useMemo<FeatureCollection>(() => {
    const features = ways
      .filter(w => w.geometry)
      .map(w => ({
        type: 'Feature' as const,
        properties: {
          osm_id: w.osm_id,
          name: w.name_he || w.name_en || w.name_ar || `OSM ${w.osm_id}`,
          selected: selectedIds.has(w.osm_id),
        },
        geometry: w.geometry,
      }));
    return { type: 'FeatureCollection', features };
  }, [ways, selectedIds]);

  // Fit map to bounds when data changes
  useEffect(() => {
    if (mapRef.current && geoJson.features.length > 0) {
      try {
        const layer = L.geoJSON(geoJson);
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
          mapRef.current.fitBounds(bounds, { padding: [20, 20] });
        }
      } catch { /* ignore invalid bounds */ }
    }
  }, [geoJson]);

  // Toggle row selection
  const toggleSelection = useCallback((osmId: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(osmId)) next.delete(osmId);
      else next.add(osmId);
      return next;
    });
  }, []);

  // AG Grid columns
  const columnDefs = useMemo<ColDef<OsmWay>[]>(() => [
    {
      headerName: '',
      field: 'osm_id',
      width: 50,
      headerCheckboxSelection: true,
      checkboxSelection: true,
      sortable: false,
      filter: false,
    },
    { headerName: 'OSM ID', field: 'osm_id', width: 110 },
    {
      headerName: 'Name',
      valueGetter: p => {
        const d = p.data;
        if (!d) return '';
        return [d.name_he, d.name_ar, d.name_en].filter(Boolean).join(' / ');
      },
      flex: 1,
      minWidth: 200,
    },
    { headerName: 'Highway', field: 'highway_type', width: 130 },
  ], []);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true, filter: true }), []);

  const onGridReady = useCallback((event: GridReadyEvent<OsmWay>) => {
    // Select all rows initially
    event.api.selectAll();
  }, []);

  const onSelectionChanged = useCallback(() => {
    if (!gridRef.current?.api) return;
    const selected = gridRef.current.api.getSelectedRows();
    setSelectedIds(new Set(selected.map(r => r.osm_id)));
  }, []);

  // Style GeoJSON features
  const geoJsonStyle = useCallback((feature: any) => ({
    color: feature?.properties?.selected ? '#2563eb' : '#94a3b8',
    weight: feature?.properties?.selected ? 3 : 1.5,
    opacity: 0.8,
  }), []);

  const geoJsonKey = useMemo(() => JSON.stringify([...selectedIds].sort()) + ways.length, [selectedIds, ways]);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Globe className="w-5 h-5" /></div>
        <h2 className="page-header-title">OSM Import</h2>
        {ways.length > 0 && (
          <span className="page-header-badge page-header-badge-default">
            {ways.length} ways fetched
          </span>
        )}
      </div>

      {/* Action bar */}
      <div className="action-bar mx-4 mt-3 mb-2 flex items-center gap-2 shrink-0 flex-wrap">
        <select
          value={selectedMuniId ?? ''}
          onChange={e => {
            setSelectedMuniId(Number(e.target.value) || null);
            setWays([]);
            setImportResult(null);
            setError(null);
          }}
          className="input-base w-64"
        >
          <option value="">Select municipality...</option>
          {municipalities.map(m => (
            <option key={m.id} value={m.id}>
              {m.name_he} {m.name_en ? `(${m.name_en})` : ''}
            </option>
          ))}
        </select>

        <button
          onClick={handleFetch}
          disabled={!selectedMuniId || fetching}
          className="btn btn-primary btn-md flex items-center gap-1.5"
        >
          {fetching
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Fetching...</>
            : <><RefreshCw className="w-4 h-4" /> Fetch from OSM</>
          }
        </button>

        {ways.length > 0 && (
          <button
            onClick={handleImport}
            disabled={importing || selectedIds.size === 0}
            className="btn btn-secondary btn-md flex items-center gap-1.5"
          >
            {importing
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Importing...</>
              : <><Download className="w-4 h-4" /> Import Selected ({selectedIds.size})</>
            }
          </button>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
      )}

      {/* Import result */}
      {importResult && (
        <div className="mx-4 mb-2 rounded-lg border border-green-200 bg-green-50 p-3 text-green-800 text-sm flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>
            Import complete. <strong>{importResult.imported ?? importResult.created ?? 0}</strong> streets imported
            {importResult.skipped ? <>, <strong>{importResult.skipped}</strong> skipped</> : null}
            {importResult.updated ? <>, <strong>{importResult.updated}</strong> updated</> : null}.
          </span>
        </div>
      )}

      {/* Split layout: grid left, map right */}
      <div className="flex-1 min-h-0 px-4 pb-4 flex gap-4">
        {/* Left: AG Grid */}
        <div className="w-1/2 min-h-0 flex flex-col">
          <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
            <AgGridReact<OsmWay>
              ref={gridRef}
              rowData={ways}
              columnDefs={columnDefs}
              defaultColDef={defaultColDef}
              rowSelection={{ mode: 'multiRow' }}
              suppressRowClickSelection
              onGridReady={onGridReady}
              onSelectionChanged={onSelectionChanged}
              getRowId={p => String(p.data.osm_id)}
              pagination
              paginationPageSize={50}
              paginationPageSizeSelector={[25, 50, 100]}
            />
          </div>
        </div>

        {/* Right: Leaflet map */}
        <div className="w-1/2 min-h-0 rounded-lg overflow-hidden border border-gray-200 shadow-sm">
          <MapContainer
            center={[31.5, 34.8]}
            zoom={8}
            className="h-full w-full"
            ref={mapRef}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {geoJson.features.length > 0 && (
              <GeoJSON
                key={geoJsonKey}
                data={geoJson}
                style={geoJsonStyle}
                onEachFeature={(feature, layer) => {
                  const props = feature.properties;
                  if (props?.name) {
                    layer.bindTooltip(props.name, { sticky: true });
                  }
                }}
              />
            )}
          </MapContainer>
        </div>
      </div>
    </div>
  );
}
