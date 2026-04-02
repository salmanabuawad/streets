import { useMemo, useState, type ReactNode } from 'react';
import { Building2, ChevronDown, Download, FileSpreadsheet, FileText, Globe, GitPullRequest, Home, Loader2, LogOut, Map, MapPinned, Menu, Settings, Shield, SignpostBig, SlidersHorizontal, Sparkles, Tag, Upload, User, Users, X } from 'lucide-react';
import type { ColDef } from 'ag-grid-community';
import { useApp } from './contexts/AppContext';
import { Login } from './components/Login';
import { DashboardPage } from './components/DashboardPage';
import { EntityGridPage } from './components/EntityGridPage';
import { ImportStreetsModal } from './components/ImportStreetsModal';
import { ImportCenterPage } from './components/ImportCenterPage';
import { GovValidationPage } from './components/GovValidationPage';
import { StreetsWorkspacePage } from './components/StreetsWorkspacePage';
import { ExportCenterPage } from './components/ExportCenterPage';
import { OsmImportPage } from './components/OsmImportPage';
import { NamingCategoriesPage } from './components/NamingCategoriesPage';
import { MembershipPage } from './components/MembershipPage';
import { PublicMunicipalityPage } from './components/PublicMunicipalityPage';
import { api } from './lib/api';
import type { Municipality, PublicPlace, Street } from './types';

const APP_NAME = 'Streetbase';
const FOOTER_TEXT = '© Faris Municipal Solutions';

type TabType = 'dashboard' | 'municipalities' | 'streets' | 'places' | 'import_center' | 'gov_validation' | 'streets_workspace' | 'export_center' | 'osm_import' | 'naming_categories' | 'membership' | 'public_view' | 'settings';
interface Tab { id: string; type: TabType; label: string; pinned?: boolean; icon?: ReactNode; }

export default function App() {
  const { session, logout, brightness, setBrightness, fontSize, setFontSize, themeId, setThemeId } = useApp();
  const [isAuthenticated, setIsAuthenticated] = useState(!!session);
  const [tabs, setTabs] = useState<Tab[]>([
    { id: 'dashboard', type: 'dashboard', label: 'Dashboard', pinned: true, icon: <Home className="h-4 w-4" /> },
    { id: 'municipalities', type: 'municipalities', label: 'Municipalities', pinned: true, icon: <Building2 className="h-4 w-4" /> },
  ]);
  const [activeTabId, setActiveTabId] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [streetsRefreshKey, setStreetsRefreshKey] = useState(0);

  const municipalityColumns = useMemo<ColDef<Municipality>[]>(() => [
    { field: 'id', headerName: '#', width: 80 },
    { field: 'name_he', headerName: 'Hebrew Name', flex: 1 },
    { field: 'name_ar', headerName: 'Arabic Name', flex: 1 },
    { field: 'name_en', headerName: 'English Name', flex: 1 },
    { field: 'region', headerName: 'Region', width: 140 },
    { field: 'code', headerName: 'Code', width: 120 },
    { field: 'is_active', headerName: 'Active', width: 110 },
  ], []);
  const streetColumns = useMemo<ColDef<Street>[]>(() => [
    { field: 'id', headerName: '#', width: 80 },
    { field: 'municipality_name', headerName: 'Municipality', flex: 1 },
    { field: 'name_he', headerName: 'Hebrew Name', flex: 1 },
    { field: 'name_ar', headerName: 'Arabic Name', flex: 1 },
    { field: 'name_en', headerName: 'English Name', flex: 1 },
    { field: 'official_code', headerName: 'Code', width: 120 },
    { field: 'status', headerName: 'Status', width: 130 },
  ], []);
  const placeColumns = useMemo<ColDef<PublicPlace>[]>(() => [
    { field: 'id', headerName: '#', width: 80 },
    { field: 'municipality_name', headerName: 'Municipality', flex: 1 },
    { field: 'category', headerName: 'Category', width: 140 },
    { field: 'name_he', headerName: 'Hebrew Name', flex: 1 },
    { field: 'name_ar', headerName: 'Arabic Name', flex: 1 },
    { field: 'name_en', headerName: 'English Name', flex: 1 },
    { field: 'status', headerName: 'Status', width: 130 },
  ], []);

  function openTab(tab: Tab) {
    setTabs(prev => prev.some(t => t.id === tab.id) ? prev : [...prev, tab]);
    setActiveTabId(tab.id);
    setSidebarOpen(false);
  }
  function closeTab(tabId: string) {
    const tab = tabs.find(t => t.id === tabId);
    if (!tab || tab.pinned) return;
    const next = tabs.filter(t => t.id !== tabId);
    setTabs(next);
    if (activeTabId === tabId) setActiveTabId(next[next.length - 1]?.id || 'dashboard');
  }

  const nav = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home className="h-5 w-5" /> },
    { id: 'municipalities', label: 'Municipalities', icon: <Building2 className="h-5 w-5" /> },
    { id: 'streets', label: 'Streets', icon: <SignpostBig className="h-5 w-5" /> },
    { id: 'places', label: 'Public Places', icon: <MapPinned className="h-5 w-5" /> },
    { id: 'import_center', label: 'Import Center', icon: <FileSpreadsheet className="h-5 w-5" /> },
    { id: 'gov_validation', label: 'Gov Validation', icon: <Shield className="h-5 w-5" /> },
    { id: 'streets_workspace', label: 'Map Workspace', icon: <Map className="h-5 w-5" /> },
    { id: 'export_center', label: 'Export Center', icon: <Download className="h-5 w-5" /> },
    { id: 'osm_import', label: 'OSM Import', icon: <Globe className="h-5 w-5" /> },
    { id: 'naming_categories', label: 'Categories', icon: <Tag className="h-5 w-5" /> },
    { id: 'membership', label: 'Users & Roles', icon: <Users className="h-5 w-5" /> },
    { id: 'public_view', label: 'Public View', icon: <Globe className="h-5 w-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ] as const;

  const activeTab = tabs.find(t => t.id === activeTabId);

  function renderPage() {
    switch (activeTab?.type) {
      case 'dashboard': return <DashboardPage />;
      case 'municipalities': return <EntityGridPage title="Municipalities" badgeLabel="records" icon={<Building2 className="w-4 h-4 text-white" />} loader={api.municipalities} columns={municipalityColumns} />;
      case 'streets': return <>
            <EntityGridPage title="Streets" badgeLabel="records" icon={<SignpostBig className="w-4 h-4 text-white" />} loader={api.streets} columns={streetColumns} refreshTrigger={streetsRefreshKey} actionBarExtra={<button onClick={() => setImportModalOpen(true)} className="btn btn-primary btn-md flex items-center gap-1.5"><Upload className="w-4 h-4" /> Quick Import</button>} />
            <ImportStreetsModal open={importModalOpen} onClose={() => setImportModalOpen(false)} onImported={() => setStreetsRefreshKey(k => k + 1)} />
          </>;
      case 'places': return <EntityGridPage title="Public Places" badgeLabel="records" icon={<MapPinned className="w-4 h-4 text-white" />} loader={api.places} columns={placeColumns} />;
      case 'import_center': return <ImportCenterPage />;
      case 'gov_validation': return <GovValidationPage />;
      case 'streets_workspace': return <StreetsWorkspacePage />;
      case 'export_center': return <ExportCenterPage />;
      case 'osm_import': return <OsmImportPage />;
      case 'naming_categories': return <NamingCategoriesPage />;
      case 'membership': return <MembershipPage />;
      case 'public_view': return <PublicMunicipalityPage />;
      default:
        return <div className="flex-1 flex items-center justify-center bg-theme-content"><div className="text-center text-gray-400"><FileText className="w-10 h-10 mx-auto mb-3 opacity-30" /><p className="text-lg font-medium">{activeTab?.label}</p><p className="text-sm mt-1">This page is scaffolded and ready for forms, workflows, and approvals.</p></div></div>;
    }
  }

  if (!isAuthenticated) return <Login onLoginSuccess={() => setIsAuthenticated(true)} />;

  return (
    <div className="min-h-screen bg-theme-content flex flex-col">
      <header className="shrink-0 h-12 bg-app-header flex items-center justify-between px-4 text-white shadow-md z-50">
        <div className="flex items-center gap-2"><div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center"><MapPinned className="h-5 w-5 text-white" /></div><span className="font-semibold text-base hidden sm:inline">{APP_NAME}</span></div>
        <div className="flex items-center gap-1">
          <div className="relative">
            <button onClick={() => setSettingsOpen(v => !v)} className="h-9 w-9 rounded-lg hover:bg-white/10 flex items-center justify-center"><SlidersHorizontal className="h-4 w-4" /></button>
            {settingsOpen && <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white text-slate-700 shadow-xl border border-slate-200 p-3 space-y-3 z-50">
              <div><div className="text-xs font-semibold uppercase text-slate-400 mb-1">Theme</div><div className="flex gap-2"><button onClick={() => setThemeId('ocean')} className="btn btn-secondary btn-sm">Ocean</button><button onClick={() => setThemeId('mist')} className="btn btn-secondary btn-sm">Mist</button></div></div>
              <div><div className="text-xs font-semibold uppercase text-slate-400 mb-1">Brightness</div><div className="flex flex-wrap gap-2">{(['light','normal','dark','contrast'] as const).map(b => <button key={b} onClick={() => setBrightness(b)} className="btn btn-cancel btn-sm capitalize">{b}</button>)}</div></div>
              <div><div className="text-xs font-semibold uppercase text-slate-400 mb-1">Font Size</div><div className="flex gap-2">{(['small','normal','large'] as const).map(size => <button key={size} onClick={() => setFontSize(size)} className="btn btn-cancel btn-sm capitalize">{size}</button>)}</div></div>
            </div>}
          </div>
          <div className="relative">
            <button onClick={() => setUserMenuOpen(v => !v)} className="h-9 px-3 rounded-lg hover:bg-white/10 flex items-center gap-2"><User className="h-4 w-4" /><span className="hidden sm:inline text-sm">{session?.user.full_name}</span><ChevronDown className="h-4 w-4" /></button>
            {userMenuOpen && <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white text-slate-700 shadow-xl border border-slate-200 p-2 z-50"><div className="px-3 py-2 border-b border-slate-100"><div className="font-medium">{session?.user.full_name}</div><div className="text-xs text-slate-500">{session?.user.role}</div></div><button onClick={() => { logout(); setIsAuthenticated(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-50 text-left"><LogOut className="h-4 w-4" /> Sign out</button></div>}
          </div>
        </div>
      </header>
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <aside className="w-[72px] bg-app-sidebar border-r border-black/10 flex flex-col items-center py-3 gap-1 overflow-y-auto scrollbar-hide">
          <button onClick={() => setSidebarOpen(v => !v)} className="h-10 w-10 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0"><Menu className="h-5 w-5" /></button>
          {nav.map(item => <button key={item.id} onClick={() => openTab({ id: item.id, type: item.id as TabType, label: item.label, icon: item.icon, pinned: item.id === 'dashboard' || item.id === 'municipalities' })} className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${activeTab?.id === item.id ? 'bg-white text-app-sidebar' : 'bg-white/10 text-white hover:bg-white/20'}`}>{item.icon}</button>)}
        </aside>
        {sidebarOpen && <div className="absolute left-[72px] top-12 bottom-0 w-72 bg-white border-r border-slate-200 shadow-xl p-3 z-40 overflow-y-auto"><div className="font-semibold text-slate-700 mb-3">Navigation</div><div className="space-y-1">{nav.map(item => <button key={item.id} onClick={() => openTab({ id: item.id, type: item.id as TabType, label: item.label, icon: item.icon, pinned: item.id === 'dashboard' || item.id === 'municipalities' })} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-slate-50 text-left">{item.icon}<span>{item.label}</span></button>)}</div></div>}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="h-11 shrink-0 border-b border-theme-card-border bg-theme-nav-bg px-3 flex items-end gap-1 overflow-x-auto">{tabs.map(tab => <div key={tab.id} className={`group inline-flex items-center gap-2 px-3 h-10 rounded-t-xl border border-b-0 ${activeTabId === tab.id ? 'bg-theme-content border-slate-200 text-theme-text-primary' : 'bg-slate-50 border-transparent text-theme-text-muted'}`}><button className="inline-flex items-center gap-2" onClick={() => setActiveTabId(tab.id)}>{tab.icon}{tab.label}</button>{!tab.pinned && <button onClick={() => closeTab(tab.id)} className="opacity-60 group-hover:opacity-100"><X className="h-4 w-4" /></button>}</div>)}</div>
          <div className="flex-1 min-h-0 overflow-hidden">{activeTab ? renderPage() : <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-app-accent" /></div>}</div>
        </main>
      </div>
      <footer className="h-8 shrink-0 bg-theme-nav-bg border-t border-theme-card-border px-4 flex items-center justify-between text-xs text-theme-text-muted"><span>{FOOTER_TEXT}</span><span>{themeId} · {brightness} · {fontSize}</span></footer>
    </div>
  );
}
