import { GitMerge, Scissors, Sparkles, Pencil, RefreshCw } from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */

interface StreetsToolbarProps {
  selectedStreetIds: number[];
  onRefresh: () => void;
  onMerge: () => void;
  onSplit: () => void;
  onAiSuggest: () => void;
  onQuickEdit: () => void;
  municipalityId: number | null;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function StreetsToolbar({
  selectedStreetIds,
  onRefresh,
  onMerge,
  onSplit,
  onAiSuggest,
  onQuickEdit,
  municipalityId: _municipalityId,
}: StreetsToolbarProps) {
  const selCount = selectedStreetIds.length;

  return (
    <div className="action-bar flex items-center gap-2 flex-wrap">
      {/* Merge: requires 2+ selected */}
      <button
        onClick={onMerge}
        disabled={selCount < 2}
        className="btn btn-secondary btn-md flex items-center gap-1.5"
        title={selCount < 2 ? 'Select 2 or more streets to merge' : `Merge ${selCount} streets`}
      >
        <GitMerge className="w-4 h-4" />
        <span>Merge</span>
        {selCount >= 2 && (
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold">
            {selCount}
          </span>
        )}
      </button>

      {/* Split: requires exactly 1 selected */}
      <button
        onClick={onSplit}
        disabled={selCount !== 1}
        className="btn btn-secondary btn-md flex items-center gap-1.5"
        title={selCount !== 1 ? 'Select exactly 1 street to split' : 'Split street'}
      >
        <Scissors className="w-4 h-4" />
        <span>Split</span>
      </button>

      {/* Separator */}
      <div className="w-px h-6 bg-gray-200 mx-0.5" />

      {/* AI Suggest */}
      <button
        onClick={onAiSuggest}
        className="btn btn-secondary btn-md flex items-center gap-1.5"
        title="AI Suggestions"
      >
        <Sparkles className="w-4 h-4 text-purple-500" />
        <span>AI Suggest</span>
      </button>

      {/* Quick Edit */}
      <button
        onClick={onQuickEdit}
        disabled={selCount === 0}
        className="btn btn-secondary btn-md flex items-center gap-1.5"
        title={selCount === 0 ? 'Select streets to quick edit' : `Quick edit ${selCount} street(s)`}
      >
        <Pencil className="w-4 h-4" />
        <span>Quick Edit</span>
      </button>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Selection count indicator */}
      {selCount > 0 && (
        <span className="text-xs text-theme-text-muted">
          {selCount} selected
        </span>
      )}

      {/* Refresh */}
      <button
        onClick={onRefresh}
        className="btn btn-secondary btn-md flex items-center gap-1.5"
        title="Refresh"
      >
        <RefreshCw className="w-4 h-4" />
        <span>Refresh</span>
      </button>
    </div>
  );
}
