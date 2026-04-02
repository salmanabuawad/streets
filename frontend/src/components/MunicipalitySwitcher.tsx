import { useState, useEffect, useRef } from 'react';
import { ChevronDown, Building2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';
import type { Municipality } from '../types';

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */

interface MunicipalitySwitcherProps {
  value: number | null;
  onChange: (id: number) => void;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function MunicipalitySwitcher({ value, onChange }: MunicipalitySwitcherProps) {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Load municipalities
  useEffect(() => {
    if (!token) return;
    api.municipalities(token)
      .then(setMunicipalities)
      .catch(() => setMunicipalities([]));
  }, [token]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const selected = municipalities.find(m => m.id === value);

  const filtered = search.trim()
    ? municipalities.filter(m => {
        const q = search.toLowerCase();
        return (
          m.name_he.toLowerCase().includes(q) ||
          (m.name_ar ?? '').toLowerCase().includes(q) ||
          (m.name_en ?? '').toLowerCase().includes(q) ||
          (m.code ?? '').toLowerCase().includes(q)
        );
      })
    : municipalities;

  function handleSelect(id: number) {
    onChange(id);
    setOpen(false);
    setSearch('');
  }

  const displayName = selected
    ? (selected.name_en || selected.name_he)
    : 'All Municipalities';

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger button */}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
      >
        <Building2 className="w-3.5 h-3.5" />
        <span className="max-w-[140px] truncate">{displayName}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute top-full left-0 mt-1.5 w-64 bg-white rounded-xl border border-theme-card-border shadow-xl z-50 overflow-hidden">
          {/* Search input */}
          <div className="p-2 border-b border-gray-100">
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search municipalities..."
              className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400/30 text-gray-800"
              autoFocus
            />
          </div>

          {/* Options list */}
          <div className="max-h-60 overflow-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-sm text-gray-400 text-center">No municipalities found</div>
            ) : (
              filtered.map(m => (
                <button
                  key={m.id}
                  onClick={() => handleSelect(m.id)}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 transition-colors flex items-center gap-2 ${
                    m.id === value ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700'
                  }`}
                >
                  <Building2 className={`w-3.5 h-3.5 shrink-0 ${m.id === value ? 'text-blue-500' : 'text-gray-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{m.name_he}</div>
                    {m.name_en && (
                      <div className="text-xs text-gray-400 truncate">{m.name_en}</div>
                    )}
                  </div>
                  {m.code && (
                    <span className="text-xs text-gray-400 shrink-0">{m.code}</span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
