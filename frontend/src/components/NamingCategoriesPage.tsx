import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { Tag, Plus, Pencil, Trash2, RefreshCw, X, Loader2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface NamingCategory {
  id: number;
  code: string;
  name_he: string;
  name_ar?: string | null;
  name_en?: string | null;
  description?: string | null;
  parent_id?: number | null;
  parent_name?: string | null;
  sort_order: number;
  is_active: boolean;
}

interface CategoryFormData {
  code: string;
  name_he: string;
  name_ar: string;
  name_en: string;
  description: string;
  parent_id: number | null;
  sort_order: number;
}

function CategoryActiveCell({ value }: { value: boolean }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
      value ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
    }`}>
      {value ? 'Active' : 'Inactive'}
    </span>
  );
}

const EMPTY_FORM: CategoryFormData = {
  code: '',
  name_he: '',
  name_ar: '',
  name_en: '',
  description: '',
  parent_id: null,
  sort_order: 0,
};

/* ------------------------------------------------------------------ */
/*  Side Panel Form                                                    */
/* ------------------------------------------------------------------ */

function CategoryForm({
  form,
  onChange,
  onSave,
  onCancel,
  saving,
  isEdit,
  categories,
  editingId,
}: {
  form: CategoryFormData;
  onChange: (f: CategoryFormData) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  isEdit: boolean;
  categories: NamingCategory[];
  editingId: number | null;
}) {
  const parentOptions = categories.filter(c => c.id !== editingId && c.is_active);

  return (
    <div className="bg-white/95 backdrop-blur-sm rounded-xl border border-theme-card-border shadow-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-theme-text-primary flex items-center gap-1.5">
          <Tag className="w-4 h-4" />
          {isEdit ? 'Edit Category' : 'New Category'}
        </h3>
        <button onClick={onCancel} className="text-theme-text-muted hover:text-theme-text-primary">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <label className="label-base">Code *</label>
          <input
            type="text"
            className="input-base"
            value={form.code}
            onChange={e => onChange({ ...form, code: e.target.value })}
            placeholder="e.g. HIST"
          />
        </div>

        <div>
          <label className="label-base">Name (Hebrew) *</label>
          <input
            type="text"
            className="input-base"
            value={form.name_he}
            onChange={e => onChange({ ...form, name_he: e.target.value })}
            dir="rtl"
          />
        </div>

        <div>
          <label className="label-base">Name (Arabic)</label>
          <input
            type="text"
            className="input-base"
            value={form.name_ar}
            onChange={e => onChange({ ...form, name_ar: e.target.value })}
            dir="rtl"
          />
        </div>

        <div>
          <label className="label-base">Name (English)</label>
          <input
            type="text"
            className="input-base"
            value={form.name_en}
            onChange={e => onChange({ ...form, name_en: e.target.value })}
          />
        </div>

        <div>
          <label className="label-base">Description</label>
          <textarea
            className="input-base min-h-[60px]"
            value={form.description}
            onChange={e => onChange({ ...form, description: e.target.value })}
            rows={2}
          />
        </div>

        <div>
          <label className="label-base">Parent Category</label>
          <select
            className="input-base"
            value={form.parent_id ?? ''}
            onChange={e => onChange({ ...form, parent_id: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">-- None (root) --</option>
            {parentOptions.map(c => (
              <option key={c.id} value={c.id}>
                {c.name_he} {c.name_en ? `(${c.name_en})` : ''} [{c.code}]
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label-base">Sort Order</label>
          <input
            type="number"
            className="input-base"
            value={form.sort_order}
            onChange={e => onChange({ ...form, sort_order: Number(e.target.value) || 0 })}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="btn btn-cancel btn-md">
            Cancel
          </button>
          <button
            onClick={onSave}
            disabled={saving || !form.code.trim() || !form.name_he.trim()}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {saving ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
            ) : (
              <>{isEdit ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {isEdit ? 'Update' : 'Create'}</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Page                                                          */
/* ------------------------------------------------------------------ */

export function NamingCategoriesPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [categories, setCategories] = useState<NamingCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState<NamingCategory | null>(null);
  const [form, setForm] = useState<CategoryFormData>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.namingCategories(token);
      setCategories(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  function handleEdit(cat: NamingCategory) {
    setEditingCategory(cat);
    setForm({
      code: cat.code,
      name_he: cat.name_he,
      name_ar: cat.name_ar ?? '',
      name_en: cat.name_en ?? '',
      description: cat.description ?? '',
      parent_id: cat.parent_id ?? null,
      sort_order: cat.sort_order,
    });
    setShowForm(true);
  }

  async function handleDelete(cat: NamingCategory) {
    if (!token) return;
    try {
      await api.updateNamingCategory(cat.id, { is_active: false }, token);
      loadCategories();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to deactivate category.');
    }
  }

  function CategoryActionsCell({ data }: { data: NamingCategory }) {
    return (
      <div className="flex items-center gap-1 h-full">
        <button
          onClick={() => handleEdit(data)}
          className="p-1 rounded hover:bg-blue-50 text-blue-600"
          title="Edit"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => handleDelete(data)}
          className="p-1 rounded hover:bg-red-50 text-red-600"
          title="Deactivate"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Column definitions
  const columnDefs = useMemo<ColDef<NamingCategory>[]>(() => [
    { field: 'code', headerName: 'Code', width: 100, sortable: true, filter: true },
    { field: 'name_he', headerName: 'Name (HE)', flex: 1, minWidth: 150, sortable: true, filter: true },
    { field: 'name_ar', headerName: 'Name (AR)', flex: 1, minWidth: 150, sortable: true, filter: true },
    { field: 'name_en', headerName: 'Name (EN)', flex: 1, minWidth: 150, sortable: true, filter: true },
    {
      headerName: 'Parent',
      width: 150,
      sortable: true,
      filter: true,
      valueGetter: p => {
        if (!p.data?.parent_id) return '';
        const parent = categories.find(c => c.id === p.data!.parent_id);
        return parent?.name_he ?? p.data!.parent_name ?? '';
      },
    },
    { field: 'sort_order', headerName: 'Sort', width: 80, sortable: true },
    {
      field: 'is_active',
      headerName: 'Active',
      width: 90,
      sortable: true,
      cellRenderer: CategoryActiveCell,
    },
    {
      headerName: 'Actions',
      width: 110,
      sortable: false,
      filter: false,
      cellRenderer: CategoryActionsCell,
    },
  ], [categories]);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  function handleAdd() {
    setEditingCategory(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  async function handleSave() {
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        code: form.code.trim(),
        name_he: form.name_he.trim(),
        name_ar: form.name_ar.trim() || null,
        name_en: form.name_en.trim() || null,
        description: form.description.trim() || null,
        parent_id: form.parent_id,
        sort_order: form.sort_order,
      };

      if (editingCategory) {
        await api.updateNamingCategory(editingCategory.id, payload, token);
      } else {
        await api.createNamingCategory(payload, token);
      }

      setShowForm(false);
      setEditingCategory(null);
      loadCategories();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    setShowForm(false);
    setEditingCategory(null);
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Page header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Tag className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">Naming Categories</h2>
        <span className="page-header-badge page-header-badge-default">{categories.length} categories</span>
      </div>

      {/* Action bar */}
      <div className="action-bar mx-4 mt-3 mb-2 flex items-center gap-2 shrink-0">
        <button
          onClick={handleAdd}
          className="btn btn-primary btn-md flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add Category
        </button>
        <button
          onClick={loadCategories}
          disabled={loading}
          className="btn btn-secondary btn-md flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
      )}

      {/* Content: grid + optional side panel */}
      <div className="flex flex-1 min-h-0 px-4 pb-4 gap-4">
        {/* AG Grid */}
        <div className="flex-1 min-h-0 min-w-0">
          <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
            <AgGridReact
              rowData={categories}
              columnDefs={columnDefs}
              defaultColDef={defaultColDef}
              rowSelection={{ mode: 'singleRow' }}
              pagination
              paginationPageSize={25}
              paginationPageSizeSelector={[25, 50, 100]}
              getRowId={p => String(p.data.id)}
            />
          </div>
        </div>

        {/* Side panel form */}
        {showForm && (
          <div className="w-80 shrink-0">
            <CategoryForm
              form={form}
              onChange={setForm}
              onSave={handleSave}
              onCancel={handleCancel}
              saving={saving}
              isEdit={!!editingCategory}
              categories={categories}
              editingId={editingCategory?.id ?? null}
            />
          </div>
        )}
      </div>
    </div>
  );
}
