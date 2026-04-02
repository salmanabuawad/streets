import { useEffect, useState } from 'react';
import { Building2, GitPullRequest, MapPinned, SignpostBig, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import type { DashboardStats } from '../types';

const cards = [
  { key: 'municipality_count', label: 'Municipalities', icon: Building2 },
  { key: 'street_count', label: 'Streets', icon: SignpostBig },
  { key: 'place_count', label: 'Public Places', icon: MapPinned },
  { key: 'pending_proposals', label: 'Pending Proposals', icon: GitPullRequest },
] as const;

export function DashboardPage() {
  const { session } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!session) return;
    try {
      setError(null);
      setStats(await api.dashboard(session.access_token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dashboard.');
    }
  }

  useEffect(() => { load(); }, [session?.access_token]);

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Building2 className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">Dashboard</h2>
      </div>
      <div className="page-body-scroll p-4 space-y-4">
        <div className="action-bar flex items-center gap-2">
          <button onClick={load} className="btn btn-secondary btn-md flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Refresh</button>
        </div>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700 text-sm">{error}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {cards.map(card => {
            const Icon = card.icon;
            const value = stats ? stats[card.key] : '…';
            return (
              <div key={card.key} className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-sm text-theme-text-muted">{card.label}</div>
                  <div className="w-10 h-10 rounded-lg bg-theme-tab-active/10 flex items-center justify-center"><Icon className="w-5 h-5 text-theme-tab-active" /></div>
                </div>
                <div className="text-3xl font-semibold text-theme-text-primary">{value}</div>
              </div>
            );
          })}
        </div>
        <div className="bg-white rounded-xl border border-theme-card-border shadow-sm p-5 space-y-2">
          <h3 className="text-lg font-semibold text-theme-text-primary">What is included in this starter</h3>
          <p className="text-sm text-theme-text-muted">Authentication, dashboard metrics, AG Grid list pages, role-ready backend, PostgreSQL models, seed data, and a modular FastAPI structure.</p>
        </div>
      </div>
    </div>
  );
}
