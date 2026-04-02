import { useState, useEffect, useCallback, useMemo } from 'react';
import { Loader2, Scissors, X, Eye, CheckCircle } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';

interface SplitPreviewDialogProps {
  open: boolean;
  onClose: () => void;
  streetId: number;
  onSplit: () => void;
}

interface Segment {
  id: number;
  osm_id?: number;
  name?: string;
  length_m?: number;
  properties?: Record<string, any>;
}

interface SplitNames {
  name_he: string;
  name_ar: string;
  name_en: string;
}

export function SplitPreviewDialog({ open, onClose, streetId, onSplit }: SplitPreviewDialogProps) {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [segments, setSegments] = useState<Segment[]>([]);
  const [groupB, setGroupB] = useState<Set<number>>(new Set());
  const [namesA, setNamesA] = useState<SplitNames>({ name_he: '', name_ar: '', name_en: '' });
  const [namesB, setNamesB] = useState<SplitNames>({ name_he: '', name_ar: '', name_en: '' });
  const [loading, setLoading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Load segments on open
  useEffect(() => {
    if (!open || !streetId || !token) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setPreviewData(null);
    setGroupB(new Set());
    setNamesA({ name_he: '', name_ar: '', name_en: '' });
    setNamesB({ name_he: '', name_ar: '', name_en: '' });

    // Load segments linked to this street via map-linking candidates or segments endpoint
    api.mapCandidates(streetId, token)
      .then(data => {
        const segs: Segment[] = (data ?? []).map((s: any) => ({
          id: s.id,
          osm_id: s.osm_id,
          name: s.properties?.name ?? s.name ?? `Segment ${s.id}`,
          length_m: s.properties?.length_m ?? s.length_m,
          properties: s.properties,
        }));
        setSegments(segs);
      })
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load segments.'))
      .finally(() => setLoading(false));
  }, [open, streetId, token]);

  // Compute segment groups
  const groupAIds = useMemo(
    () => segments.filter(s => !groupB.has(s.id)).map(s => s.id),
    [segments, groupB],
  );
  const groupBIds = useMemo(
    () => segments.filter(s => groupB.has(s.id)).map(s => s.id),
    [segments, groupB],
  );

  const toggleSegment = useCallback((segId: number) => {
    setGroupB(prev => {
      const next = new Set(prev);
      if (next.has(segId)) next.delete(segId);
      else next.add(segId);
      return next;
    });
    // Reset preview when groups change
    setPreviewData(null);
  }, []);

  const handlePreview = useCallback(async () => {
    if (groupAIds.length === 0 || groupBIds.length === 0) return;
    setPreviewing(true);
    setError(null);
    setPreviewData(null);
    try {
      const res = await api.splitPreview(streetId, [groupAIds, groupBIds], token);
      setPreviewData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed.');
    } finally {
      setPreviewing(false);
    }
  }, [streetId, groupAIds, groupBIds, token]);

  const handleExecute = useCallback(async () => {
    if (groupAIds.length === 0 || groupBIds.length === 0) return;
    setExecuting(true);
    setError(null);
    try {
      const names = [namesA, namesB];
      const res = await api.splitExecute(streetId, [groupAIds, groupBIds], names, token);
      setResult(res);
      onSplit();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Split failed.');
    } finally {
      setExecuting(false);
    }
  }, [streetId, groupAIds, groupBIds, namesA, namesB, token, onSplit]);

  const canPreview = groupAIds.length > 0 && groupBIds.length > 0;
  const canExecute = canPreview && namesA.name_he.trim() !== '' && namesB.name_he.trim() !== '';

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl mx-4 p-6 space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-theme-text-primary flex items-center gap-2">
            <Scissors className="w-5 h-5" /> Split Street
          </h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-8 text-theme-text-muted">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading segments...
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
        )}

        {/* Segment assignment */}
        {!loading && segments.length > 0 && !result && (
          <>
            <p className="text-sm text-theme-text-muted">
              Check the segments to move to <strong>Group B</strong>. Unchecked segments stay in <strong>Group A</strong>.
            </p>

            <div className="grid grid-cols-2 gap-4">
              {/* Group A */}
              <div>
                <h3 className="text-sm font-medium text-theme-text-primary mb-2 flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-full bg-blue-500" />
                  Group A ({groupAIds.length} segments)
                </h3>
                <div className="border border-theme-card-border rounded-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                  {segments.filter(s => !groupB.has(s.id)).map(seg => (
                    <label key={seg.id} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => toggleSegment(seg.id)}
                      />
                      <span className="flex-1 truncate">{seg.name}</span>
                      {seg.length_m != null && (
                        <span className="text-xs text-theme-text-muted">{Math.round(seg.length_m)}m</span>
                      )}
                    </label>
                  ))}
                  {groupAIds.length === 0 && (
                    <div className="px-3 py-2 text-xs text-theme-text-muted italic">No segments</div>
                  )}
                </div>
              </div>

              {/* Group B */}
              <div>
                <h3 className="text-sm font-medium text-theme-text-primary mb-2 flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-full bg-orange-500" />
                  Group B ({groupBIds.length} segments)
                </h3>
                <div className="border border-theme-card-border rounded-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                  {segments.filter(s => groupB.has(s.id)).map(seg => (
                    <label key={seg.id} className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={true}
                        onChange={() => toggleSegment(seg.id)}
                      />
                      <span className="flex-1 truncate">{seg.name}</span>
                      {seg.length_m != null && (
                        <span className="text-xs text-theme-text-muted">{Math.round(seg.length_m)}m</span>
                      )}
                    </label>
                  ))}
                  {groupBIds.length === 0 && (
                    <div className="px-3 py-2 text-xs text-theme-text-muted italic">No segments assigned yet</div>
                  )}
                </div>
              </div>
            </div>

            {/* Name inputs */}
            <div className="grid grid-cols-2 gap-4 pt-2">
              {/* Group A names */}
              <div className="space-y-2">
                <h4 className="text-sm font-medium text-theme-text-primary">Group A Names</h4>
                <div>
                  <label className="label-base">Hebrew Name *</label>
                  <input
                    className="input-base"
                    value={namesA.name_he}
                    onChange={e => setNamesA(prev => ({ ...prev, name_he: e.target.value }))}
                    placeholder="Name in Hebrew"
                    dir="rtl"
                  />
                </div>
                <div>
                  <label className="label-base">Arabic Name</label>
                  <input
                    className="input-base"
                    value={namesA.name_ar}
                    onChange={e => setNamesA(prev => ({ ...prev, name_ar: e.target.value }))}
                    placeholder="Name in Arabic"
                    dir="rtl"
                  />
                </div>
                <div>
                  <label className="label-base">English Name</label>
                  <input
                    className="input-base"
                    value={namesA.name_en}
                    onChange={e => setNamesA(prev => ({ ...prev, name_en: e.target.value }))}
                    placeholder="Name in English"
                  />
                </div>
              </div>

              {/* Group B names */}
              <div className="space-y-2">
                <h4 className="text-sm font-medium text-theme-text-primary">Group B Names</h4>
                <div>
                  <label className="label-base">Hebrew Name *</label>
                  <input
                    className="input-base"
                    value={namesB.name_he}
                    onChange={e => setNamesB(prev => ({ ...prev, name_he: e.target.value }))}
                    placeholder="Name in Hebrew"
                    dir="rtl"
                  />
                </div>
                <div>
                  <label className="label-base">Arabic Name</label>
                  <input
                    className="input-base"
                    value={namesB.name_ar}
                    onChange={e => setNamesB(prev => ({ ...prev, name_ar: e.target.value }))}
                    placeholder="Name in Arabic"
                    dir="rtl"
                  />
                </div>
                <div>
                  <label className="label-base">English Name</label>
                  <input
                    className="input-base"
                    value={namesB.name_en}
                    onChange={e => setNamesB(prev => ({ ...prev, name_en: e.target.value }))}
                    placeholder="Name in English"
                  />
                </div>
              </div>
            </div>

            {/* Preview result */}
            {previewData && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-800 text-sm">
                <p className="font-medium">Split Preview</p>
                {previewData.groups && previewData.groups.map((g: any, i: number) => (
                  <p key={i} className="text-xs mt-1">
                    Group {String.fromCharCode(65 + i)}: {g.segment_count ?? g.segments?.length ?? 0} segments
                    {g.total_length_m != null && <> ({Math.round(g.total_length_m)}m total)</>}
                  </p>
                ))}
                {previewData.warnings && previewData.warnings.length > 0 && (
                  <ul className="mt-2 text-xs text-amber-700 list-disc list-inside">
                    {previewData.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}
                  </ul>
                )}
              </div>
            )}
          </>
        )}

        {/* No segments */}
        {!loading && segments.length === 0 && !error && !result && (
          <div className="py-8 text-center text-theme-text-muted text-sm">
            No segments found for this street. Link segments before splitting.
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800 text-sm space-y-1">
            <div className="flex items-center gap-1.5 font-medium">
              <CheckCircle className="w-4 h-4" /> Split completed successfully.
            </div>
            {result.new_streets && result.new_streets.length > 0 && (
              <div className="text-xs mt-1 space-y-0.5">
                {result.new_streets.map((s: any, i: number) => (
                  <p key={i}>
                    New street: <strong>{s.name_he || `Street #${s.id}`}</strong> (ID: {s.id}, {s.segment_count ?? 0} segments)
                  </p>
                ))}
              </div>
            )}
            {result.created_count != null && (
              <p className="text-xs">{result.created_count} new streets created.</p>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn btn-cancel btn-md">
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && segments.length > 0 && (
            <>
              <button
                onClick={handlePreview}
                disabled={!canPreview || previewing}
                className="btn btn-secondary btn-md flex items-center gap-1.5"
              >
                {previewing
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Previewing...</>
                  : <><Eye className="w-4 h-4" /> Preview Split</>
                }
              </button>
              <button
                onClick={handleExecute}
                disabled={!canExecute || executing}
                className="btn btn-primary btn-md flex items-center gap-1.5"
              >
                {executing
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Splitting...</>
                  : <><Scissors className="w-4 h-4" /> Execute Split</>
                }
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
