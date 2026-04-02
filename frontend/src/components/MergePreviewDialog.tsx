import { useState, useEffect, useCallback } from 'react';
import { Loader2, Merge, X, AlertTriangle } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';

interface MergePreviewDialogProps {
  open: boolean;
  onClose: () => void;
  streetIds: number[];
  onMerged: () => void;
}

interface MergePreviewData {
  streets: Array<{
    id: number;
    name_he?: string;
    name_ar?: string;
    name_en?: string;
    segment_count?: number;
    status?: string;
  }>;
  conflicts?: string[];
  total_segments?: number;
}

export function MergePreviewDialog({ open, onClose, streetIds, onMerged }: MergePreviewDialogProps) {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [preview, setPreview] = useState<MergePreviewData | null>(null);
  const [primaryId, setPrimaryId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  // Load preview when dialog opens
  useEffect(() => {
    if (!open || streetIds.length < 2 || !token) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setPreview(null);
    setPrimaryId(null);

    api.mergePreview(streetIds, token)
      .then(data => {
        setPreview(data);
        // Default primary to first street
        if (data.streets?.length > 0) {
          setPrimaryId(data.streets[0].id);
        }
      })
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load merge preview.'))
      .finally(() => setLoading(false));
  }, [open, streetIds, token]);

  const handleExecute = useCallback(async () => {
    if (!primaryId || !token) return;
    const secondaryIds = streetIds.filter(id => id !== primaryId);
    if (secondaryIds.length === 0) return;

    setExecuting(true);
    setError(null);
    try {
      const res = await api.mergeExecute(primaryId, secondaryIds, token);
      setResult(res);
      onMerged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Merge failed.');
    } finally {
      setExecuting(false);
    }
  }, [primaryId, streetIds, token, onMerged]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 p-6 space-y-4 max-h-[80vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-theme-text-primary flex items-center gap-2">
            <Merge className="w-5 h-5" /> Merge Streets
          </h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-8 text-theme-text-muted">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading merge preview...
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
        )}

        {/* Preview content */}
        {preview && !result && (
          <>
            <p className="text-sm text-theme-text-muted">
              Select the primary street. All segments and data from the other streets will be merged into it.
            </p>

            {/* Street list with radio buttons */}
            <div className="space-y-2">
              {preview.streets.map(street => (
                <label
                  key={street.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    primaryId === street.id
                      ? 'border-blue-400 bg-blue-50'
                      : 'border-theme-card-border hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="primary-street"
                    checked={primaryId === street.id}
                    onChange={() => setPrimaryId(street.id)}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-theme-text-primary">
                      {street.name_he || '(unnamed)'}
                      {primaryId === street.id && (
                        <span className="ml-2 text-xs font-normal bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">
                          Primary
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-theme-text-muted space-x-3">
                      {street.name_ar && <span>AR: {street.name_ar}</span>}
                      {street.name_en && <span>EN: {street.name_en}</span>}
                    </div>
                    <div className="text-xs text-theme-text-muted mt-1">
                      ID: {street.id}
                      {street.segment_count != null && <> &middot; {street.segment_count} segments</>}
                      {street.status && <> &middot; Status: {street.status}</>}
                    </div>
                  </div>
                </label>
              ))}
            </div>

            {/* Summary */}
            {preview.total_segments != null && (
              <div className="text-sm text-theme-text-muted">
                Total segments after merge: <strong>{preview.total_segments}</strong>
              </div>
            )}

            {/* Conflicts */}
            {preview.conflicts && preview.conflicts.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 text-sm space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-4 h-4" /> Conflicts
                </div>
                <ul className="list-disc list-inside text-xs space-y-0.5">
                  {preview.conflicts.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </div>
            )}
          </>
        )}

        {/* Result */}
        {result && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800 text-sm">
            <p className="font-medium">Merge completed successfully.</p>
            {result.merged_street_id && (
              <p className="mt-1 text-xs">Merged street ID: {result.merged_street_id}</p>
            )}
            {result.segments_moved != null && (
              <p className="text-xs">{result.segments_moved} segments transferred to primary street.</p>
            )}
            {result.streets_removed != null && (
              <p className="text-xs">{result.streets_removed} duplicate streets removed.</p>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn btn-cancel btn-md">
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && preview && (
            <button
              onClick={handleExecute}
              disabled={!primaryId || executing}
              className="btn btn-primary btn-md flex items-center gap-1.5"
            >
              {executing
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Merging...</>
                : <><Merge className="w-4 h-4" /> Execute Merge</>
              }
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
