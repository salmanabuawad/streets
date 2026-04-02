import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { Search, Globe, Building2, MapPinned, Loader2, ArrowLeft } from 'lucide-react';
import { api } from '../lib/api';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface PublicMunicipality {
  id: number;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  street_count?: number;
}

interface PublicStreet {
  id: number;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  municipality_name?: string;
  road_type?: string | null;
}

type Language = 'he' | 'ar' | 'en';

function RoadTypeBadge({ value }: { value: string | null }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
      {value}
    </span>
  );
}

const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: 'he', label: 'Hebrew' },
  { value: 'ar', label: 'Arabic' },
  { value: 'en', label: 'English' },
];

/* ------------------------------------------------------------------ */
/*  Municipality Card                                                  */
/* ------------------------------------------------------------------ */

function MunicipalityCard({
  muni,
  onClick,
}: {
  muni: PublicMunicipality;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="bg-white rounded-xl border border-theme-card-border p-4 text-left hover:shadow-md hover:border-blue-300 transition-all group"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center shrink-0 group-hover:bg-blue-100 transition-colors">
          <Building2 className="w-5 h-5 text-blue-600" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-theme-text-primary truncate" dir="rtl">
            {muni.name_he}
          </div>
          {muni.name_ar && (
            <div className="text-xs text-theme-text-muted truncate" dir="rtl">{muni.name_ar}</div>
          )}
          {muni.name_en && (
            <div className="text-xs text-theme-text-muted truncate">{muni.name_en}</div>
          )}
          {muni.street_count != null && (
            <div className="mt-1.5 flex items-center gap-1 text-xs text-theme-text-muted">
              <MapPinned className="w-3 h-3" />
              {muni.street_count} streets
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                          */
/* ------------------------------------------------------------------ */

export function PublicMunicipalityPage() {
  const [municipalities, setMunicipalities] = useState<PublicMunicipality[]>([]);
  const [selectedMuni, setSelectedMuni] = useState<PublicMunicipality | null>(null);
  const [muniStreets, setMuniStreets] = useState<PublicStreet[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLang, setSearchLang] = useState<Language>('he');
  const [searchResults, setSearchResults] = useState<PublicStreet[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [streetsLoading, setStreetsLoading] = useState(false);

  // Load municipalities on mount
  useEffect(() => {
    setLoading(true);
    api.publicMunicipalities()
      .then(setMunicipalities)
      .catch(() => setMunicipalities([]))
      .finally(() => setLoading(false));
  }, []);

  // Load streets when municipality selected
  const selectMunicipality = useCallback((muni: PublicMunicipality) => {
    setSelectedMuni(muni);
    setSearchResults(null);
    setStreetsLoading(true);
    api.publicStreets(muni.id)
      .then(setMuniStreets)
      .catch(() => setMuniStreets([]))
      .finally(() => setStreetsLoading(false));
  }, []);

  function handleBack() {
    setSelectedMuni(null);
    setMuniStreets([]);
  }

  // Search
  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearchLoading(true);
    try {
      const results = await api.publicSearch(q, searchLang);
      setSearchResults(results);
      setSelectedMuni(null);
    } catch {
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  }

  // Search results columns
  const searchColumns = useMemo<ColDef<PublicStreet>[]>(() => [
    { field: 'name_he', headerName: 'Name (HE)', flex: 1, minWidth: 160, sortable: true, filter: true },
    { field: 'name_ar', headerName: 'Name (AR)', flex: 1, minWidth: 160, sortable: true, filter: true },
    { field: 'name_en', headerName: 'Name (EN)', flex: 1, minWidth: 160, sortable: true, filter: true },
    { field: 'municipality_name', headerName: 'Municipality', width: 160, sortable: true, filter: true },
    {
      field: 'road_type',
      headerName: 'Type',
      width: 110,
      sortable: true,
      filter: true,
      cellRenderer: RoadTypeBadge,
    },
  ], []);

  // Municipality streets columns
  const streetColumns = useMemo<ColDef<PublicStreet>[]>(() => [
    { field: 'name_he', headerName: 'Name (HE)', flex: 1, minWidth: 160, sortable: true, filter: true },
    { field: 'name_ar', headerName: 'Name (AR)', flex: 1, minWidth: 160, sortable: true, filter: true },
    { field: 'name_en', headerName: 'Name (EN)', flex: 1, minWidth: 160, sortable: true, filter: true },
    {
      field: 'road_type',
      headerName: 'Type',
      width: 110,
      sortable: true,
      filter: true,
      cellRenderer: RoadTypeBadge,
    },
  ], []);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden bg-gradient-to-b from-blue-50 to-white">
      {/* Header branding */}
      <div className="px-6 py-5 shrink-0">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center">
            <Globe className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Streetbase</h1>
            <p className="text-sm text-gray-500">Public Street Directory</p>
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div className="px-6 pb-4 shrink-0">
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search streets by name..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-400/40 focus:border-blue-400 shadow-sm"
            />
          </div>
          <select
            value={searchLang}
            onChange={e => setSearchLang(e.target.value as Language)}
            className="px-3 py-2.5 rounded-xl border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-400/40 shadow-sm"
          >
            {LANGUAGE_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={searchLoading}
            className="btn btn-primary btn-md flex items-center gap-1.5 rounded-xl shadow-sm"
          >
            {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </button>
        </form>
      </div>

      {/* Content area */}
      <div className="flex-1 min-h-0 overflow-auto px-6 pb-6">
        {/* Search results */}
        {searchResults !== null && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <h2 className="text-sm font-semibold text-gray-700">
                Search Results ({searchResults.length})
              </h2>
              <button
                onClick={() => { setSearchResults(null); setSearchQuery(''); }}
                className="text-xs text-blue-600 hover:text-blue-800"
              >
                Clear
              </button>
            </div>
            {searchResults.length > 0 ? (
              <div className="h-72">
                <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
                  <AgGridReact
                    rowData={searchResults}
                    columnDefs={searchColumns}
                    defaultColDef={defaultColDef}
                    pagination
                    paginationPageSize={10}
                    paginationPageSizeSelector={[10, 25, 50]}
                    getRowId={p => String(p.data.id)}
                  />
                </div>
              </div>
            ) : (
              <div className="text-sm text-gray-500 py-4 text-center bg-white rounded-lg border border-gray-200">
                No results found for your search.
              </div>
            )}
          </div>
        )}

        {/* Selected municipality streets */}
        {selectedMuni && (
          <div className="mb-6">
            <div className="flex items-center gap-3 mb-3">
              <button
                onClick={handleBack}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h2 className="text-sm font-semibold text-gray-700">
                {selectedMuni.name_he}
                {selectedMuni.name_en && ` - ${selectedMuni.name_en}`}
              </h2>
              <span className="text-xs text-gray-500">({muniStreets.length} streets)</span>
            </div>
            {streetsLoading ? (
              <div className="flex items-center justify-center py-12 text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading streets...
              </div>
            ) : (
              <div className="h-80">
                <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
                  <AgGridReact
                    rowData={muniStreets}
                    columnDefs={streetColumns}
                    defaultColDef={defaultColDef}
                    pagination
                    paginationPageSize={15}
                    paginationPageSizeSelector={[15, 25, 50]}
                    getRowId={p => String(p.data.id)}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Municipality cards grid */}
        {!selectedMuni && searchResults === null && (
          <>
            <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              Municipalities ({municipalities.length})
            </h2>
            {loading ? (
              <div className="flex items-center justify-center py-16 text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading municipalities...
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {municipalities.map(muni => (
                  <MunicipalityCard
                    key={muni.id}
                    muni={muni}
                    onClick={() => selectMunicipality(muni)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
