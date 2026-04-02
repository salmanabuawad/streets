import { useState, useEffect, useCallback } from 'react';
import { Sparkles, Copy, CheckCircle, AlertTriangle, X, Loader2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface AiSuggestDialogProps {
  open: boolean;
  onClose: () => void;
  streetId: number | null;
  municipalityId: number | null;
}

interface NameSuggestion {
  name_he?: string;
  name_ar?: string;
  name_en?: string;
  confidence: number;
  reason?: string;
}

interface DuplicateGroup {
  street_ids: number[];
  names: string[];
  confidence: number;
  reason?: string;
}

interface CategorySuggestion {
  category_id: number;
  category_code: string;
  category_name: string;
  confidence: number;
  reason?: string;
}

type TabId = 'names' | 'duplicates' | 'categories';

const TABS: { id: TabId; label: string }[] = [
  { id: 'names', label: 'Name Suggestions' },
  { id: 'duplicates', label: 'Duplicate Detection' },
  { id: 'categories', label: 'Category Suggestion' },
];

/* ------------------------------------------------------------------ */
/*  Confidence Bar                                                     */
/* ------------------------------------------------------------------ */

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color =
    pct >= 80 ? 'bg-green-500' :
    pct >= 50 ? 'bg-amber-500' :
    'bg-red-500';

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium text-theme-text-muted w-10 text-right">{pct}%</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Name Suggestions Tab                                               */
/* ------------------------------------------------------------------ */

function NameSuggestionsTab({ streetId, token }: { streetId: number | null; token: string }) {
  const [suggestions, setSuggestions] = useState<NameSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedIdx, setAppliedIdx] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!streetId || !token) return;
    setLoading(true);
    setError(null);
    setSuggestions([]);
    setAppliedIdx(null);
    try {
      const res = await api.aiSuggestNames({ street_id: streetId }, token);
      setSuggestions(res.suggestions ?? res ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to get name suggestions.');
    } finally {
      setLoading(false);
    }
  }, [streetId, token]);

  useEffect(() => { load(); }, [load]);

  async function handleApply(suggestion: NameSuggestion, idx: number) {
    if (!streetId || !token) return;
    try {
      if (suggestion.name_he) {
        await api.quickEditStreet(streetId, 'name_he', suggestion.name_he, token);
      }
      if (suggestion.name_ar) {
        await api.quickEditStreet(streetId, 'name_ar', suggestion.name_ar, token);
      }
      if (suggestion.name_en) {
        await api.quickEditStreet(streetId, 'name_en', suggestion.name_en, token);
      }
      setAppliedIdx(idx);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to apply suggestion.');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-theme-text-muted">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Generating suggestions...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
      </div>
    );
  }

  if (!streetId) {
    return <div className="text-sm text-theme-text-muted py-8 text-center">No street selected.</div>;
  }

  if (suggestions.length === 0) {
    return <div className="text-sm text-theme-text-muted py-8 text-center">No suggestions available.</div>;
  }

  return (
    <div className="space-y-3">
      {suggestions.map((s, idx) => (
        <div
          key={idx}
          className={`rounded-lg border p-3 space-y-2 ${
            appliedIdx === idx
              ? 'border-green-300 bg-green-50'
              : 'border-theme-card-border bg-white'
          }`}
        >
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              {s.name_he && <div className="text-sm font-semibold text-theme-text-primary" dir="rtl">{s.name_he}</div>}
              {s.name_ar && <div className="text-sm text-theme-text-muted" dir="rtl">{s.name_ar}</div>}
              {s.name_en && <div className="text-sm text-theme-text-muted">{s.name_en}</div>}
            </div>
            {appliedIdx === idx ? (
              <span className="flex items-center gap-1 text-xs text-green-700 font-medium">
                <CheckCircle className="w-4 h-4" /> Applied
              </span>
            ) : (
              <button
                onClick={() => handleApply(s, idx)}
                className="btn btn-primary btn-sm flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> Apply
              </button>
            )}
          </div>
          <ConfidenceBar value={s.confidence} />
          {s.reason && <p className="text-xs text-theme-text-muted">{s.reason}</p>}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Duplicate Detection Tab                                            */
/* ------------------------------------------------------------------ */

function DuplicateDetectionTab({ municipalityId, token }: { municipalityId: number | null; token: string }) {
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!municipalityId || !token) return;
    setLoading(true);
    setError(null);
    setGroups([]);
    try {
      const res = await api.aiSuggestDuplicates(municipalityId, token);
      setGroups(res.groups ?? res ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to detect duplicates.');
    } finally {
      setLoading(false);
    }
  }, [municipalityId, token]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-theme-text-muted">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Analyzing duplicates...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
      </div>
    );
  }

  if (!municipalityId) {
    return <div className="text-sm text-theme-text-muted py-8 text-center">No municipality selected.</div>;
  }

  if (groups.length === 0) {
    return (
      <div className="text-center py-8">
        <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2" />
        <p className="text-sm text-theme-text-muted">No duplicate groups found.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((g, idx) => (
        <div key={idx} className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-sm font-semibold text-amber-800">
              Potential Duplicate Group ({g.street_ids.length} streets)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {g.names.map((name, ni) => (
              <span
                key={ni}
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-white border border-amber-300 text-amber-800"
              >
                {name}
              </span>
            ))}
          </div>
          <div className="text-xs text-theme-text-muted">
            IDs: {g.street_ids.join(', ')}
          </div>
          <ConfidenceBar value={g.confidence} />
          {g.reason && <p className="text-xs text-amber-700">{g.reason}</p>}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Category Suggestion Tab                                            */
/* ------------------------------------------------------------------ */

function CategorySuggestionTab({ streetId, token }: { streetId: number | null; token: string }) {
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const load = useCallback(async () => {
    if (!streetId || !token) return;
    setLoading(true);
    setError(null);
    setSuggestion(null);
    setApplied(false);
    try {
      const res = await api.aiSuggestCategories(streetId, token);
      setSuggestion(res.suggestion ?? res ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to get category suggestion.');
    } finally {
      setLoading(false);
    }
  }, [streetId, token]);

  useEffect(() => { load(); }, [load]);

  async function handleApply() {
    if (!streetId || !token || !suggestion) return;
    try {
      await api.quickEditStreet(streetId, 'category_id', String(suggestion.category_id), token);
      setApplied(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to apply category.');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-theme-text-muted">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Analyzing category...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
      </div>
    );
  }

  if (!streetId) {
    return <div className="text-sm text-theme-text-muted py-8 text-center">No street selected.</div>;
  }

  if (!suggestion) {
    return <div className="text-sm text-theme-text-muted py-8 text-center">No category suggestion available.</div>;
  }

  return (
    <div className={`rounded-lg border p-4 space-y-3 ${
      applied ? 'border-green-300 bg-green-50' : 'border-theme-card-border bg-white'
    }`}>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-lg font-semibold text-theme-text-primary">{suggestion.category_name}</div>
          <div className="text-sm text-theme-text-muted">Code: {suggestion.category_code}</div>
        </div>
        {applied ? (
          <span className="flex items-center gap-1 text-sm text-green-700 font-medium">
            <CheckCircle className="w-4 h-4" /> Applied
          </span>
        ) : (
          <button
            onClick={handleApply}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            <Copy className="w-4 h-4" /> Apply
          </button>
        )}
      </div>
      <ConfidenceBar value={suggestion.confidence} />
      {suggestion.reason && <p className="text-sm text-theme-text-muted">{suggestion.reason}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Dialog                                                        */
/* ------------------------------------------------------------------ */

export function AiSuggestDialog({ open, onClose, streetId, municipalityId }: AiSuggestDialogProps) {
  const { session } = useApp();
  const token = session?.access_token ?? '';
  const [activeTab, setActiveTab] = useState<TabId>('names');

  useEffect(() => {
    if (open) setActiveTab('names');
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-theme-content rounded-2xl shadow-2xl w-full max-w-2xl mx-4 flex flex-col max-h-[80vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-theme-card-border flex items-center justify-between shrink-0">
          <h2 className="text-lg font-semibold text-theme-text-primary flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-500" />
            AI Suggestions
          </h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5 text-theme-text-muted" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-theme-card-border shrink-0">
          <div className="flex gap-1">
            {TABS.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white border border-b-0 border-theme-card-border text-theme-text-primary -mb-px'
                    : 'text-theme-text-muted hover:text-theme-text-primary hover:bg-gray-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 min-h-0 overflow-auto p-6">
          {activeTab === 'names' && (
            <NameSuggestionsTab streetId={streetId} token={token} />
          )}
          {activeTab === 'duplicates' && (
            <DuplicateDetectionTab municipalityId={municipalityId} token={token} />
          )}
          {activeTab === 'categories' && (
            <CategorySuggestionTab streetId={streetId} token={token} />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-theme-card-border shrink-0 flex justify-end">
          <button onClick={onClose} className="btn btn-cancel btn-md">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
