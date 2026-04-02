import { useEffect, useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { ImportResult, Municipality } from '../types';

interface ImportStreetsModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function ImportStreetsModal({ open, onClose, onImported }: ImportStreetsModalProps) {
  const { session } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [selectedMuniId, setSelectedMuniId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && session) {
      api.municipalities(session.access_token).then(setMunicipalities).catch(() => {});
      setFile(null);
      setResult(null);
      setError(null);
      setSelectedMuniId(null);
    }
  }, [open, session]);

  if (!open) return null;

  async function handleImport() {
    if (!file || !selectedMuniId || !session) return;
    setImporting(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.importStreets(file, selectedMuniId, session.access_token);
      setResult(res);
      if (res.imported > 0) onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-theme-text-primary">Import Streets</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>

        <div>
          <label className="label-base">Municipality</label>
          <select
            value={selectedMuniId ?? ''}
            onChange={e => setSelectedMuniId(Number(e.target.value) || null)}
            className="input-base"
          >
            <option value="">Select municipality...</option>
            {municipalities.map(m => (
              <option key={m.id} value={m.id}>{m.name_he} {m.name_en ? `(${m.name_en})` : ''}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="label-base">File (CSV or Excel)</label>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={e => setFile(e.target.files?.[0] ?? null)}
            className="input-base text-sm file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-theme-tab-active file:text-white file:font-medium file:cursor-pointer"
          />
          {file && <p className="mt-1 text-xs text-theme-text-muted">{file.name} ({(file.size / 1024).toFixed(1)} KB)</p>}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
        )}

        {result && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800 text-sm space-y-1">
            <p><strong>{result.imported}</strong> streets imported, <strong>{result.skipped}</strong> rows skipped (no names).</p>
            {result.errors.length > 0 && (
              <div className="mt-2 max-h-24 overflow-y-auto text-xs text-red-600">
                {result.errors.map((err, i) => <p key={i}>{err}</p>)}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn btn-cancel btn-md">
            {result ? 'Close' : 'Cancel'}
          </button>
          {!result && (
            <button
              onClick={handleImport}
              disabled={!file || !selectedMuniId || importing}
              className="btn btn-primary btn-md flex items-center gap-1.5"
            >
              {importing ? <><Loader2 className="w-4 h-4 animate-spin" /> Importing...</> : <><Upload className="w-4 h-4" /> Import</>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
