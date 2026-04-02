import { useState, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { Users, Plus, Pencil, Trash2, Key, Shield, RefreshCw, X, Loader2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { api } from '../lib/api';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface MemberUser {
  id: number;
  username: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

interface UserFormData {
  username: string;
  full_name: string;
  password: string;
  role: string;
  is_active: boolean;
}

const EMPTY_FORM: UserFormData = {
  username: '',
  full_name: '',
  password: '',
  role: 'viewer',
  is_active: true,
};

function RoleBadgeCell({ value }: { value: string }) {
  const cls = ROLE_BADGE_COLORS[value] ?? 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {value.charAt(0).toUpperCase() + value.slice(1)}
    </span>
  );
}

function ActiveStatusCell({ value }: { value: boolean }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
      value ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
    }`}>
      {value ? 'Active' : 'Inactive'}
    </span>
  );
}

const ROLE_BADGE_COLORS: Record<string, string> = {
  admin:    'bg-purple-100 text-purple-700',
  editor:   'bg-blue-100 text-blue-700',
  reviewer: 'bg-amber-100 text-amber-700',
  viewer:   'bg-gray-100 text-gray-600',
};

/* ------------------------------------------------------------------ */
/*  User Modal Form                                                    */
/* ------------------------------------------------------------------ */

function UserFormModal({
  open,
  form,
  onChange,
  onSave,
  onClose,
  saving,
  isEdit,
  roles,
  isResetPassword,
}: {
  open: boolean;
  form: UserFormData;
  onChange: (f: UserFormData) => void;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  isEdit: boolean;
  roles: string[];
  isResetPassword: boolean;
}) {
  if (!open) return null;

  const title = isResetPassword
    ? 'Reset Password'
    : isEdit
    ? 'Edit User'
    : 'Add User';

  const icon = isResetPassword
    ? <Key className="w-5 h-5 text-amber-500" />
    : <Shield className="w-5 h-5 text-blue-500" />;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-theme-text-primary flex items-center gap-2">
            {icon} {title}
          </h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {isResetPassword ? (
          <div>
            <label className="label-base">New Password *</label>
            <input
              type="password"
              className="input-base"
              value={form.password}
              onChange={e => onChange({ ...form, password: e.target.value })}
              placeholder="Enter new password"
              autoFocus
            />
          </div>
        ) : (
          <>
            <div>
              <label className="label-base">Username *</label>
              <input
                type="text"
                className="input-base"
                value={form.username}
                onChange={e => onChange({ ...form, username: e.target.value })}
                placeholder="e.g. john.doe"
                disabled={isEdit}
              />
            </div>

            <div>
              <label className="label-base">Full Name *</label>
              <input
                type="text"
                className="input-base"
                value={form.full_name}
                onChange={e => onChange({ ...form, full_name: e.target.value })}
                placeholder="e.g. John Doe"
              />
            </div>

            {!isEdit && (
              <div>
                <label className="label-base">Password *</label>
                <input
                  type="password"
                  className="input-base"
                  value={form.password}
                  onChange={e => onChange({ ...form, password: e.target.value })}
                  placeholder="Enter password"
                />
              </div>
            )}

            <div>
              <label className="label-base">Role *</label>
              <select
                className="input-base"
                value={form.role}
                onChange={e => onChange({ ...form, role: e.target.value })}
              >
                {roles.map(r => (
                  <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="user-active"
                checked={form.is_active}
                onChange={e => onChange({ ...form, is_active: e.target.checked })}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="user-active" className="text-sm text-theme-text-primary">Active</label>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn btn-cancel btn-md">Cancel</button>
          <button
            onClick={onSave}
            disabled={saving}
            className="btn btn-primary btn-md flex items-center gap-1.5"
          >
            {saving ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
            ) : (
              <>{isResetPassword ? <Key className="w-4 h-4" /> : isEdit ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {isResetPassword ? 'Reset' : isEdit ? 'Update' : 'Create'}</>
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

export function MembershipPage() {
  const { session } = useApp();
  const token = session?.access_token ?? '';

  const [users, setUsers] = useState<MemberUser[]>([]);
  const [roles, setRoles] = useState<string[]>(['admin', 'editor', 'reviewer', 'viewer']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<MemberUser | null>(null);
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [form, setForm] = useState<UserFormData>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [userData, roleData] = await Promise.all([
        api.membershipUsers(token),
        api.membershipRoles(token).catch(() => null),
      ]);
      setUsers(userData);
      if (roleData && roleData.length > 0) setRoles(roleData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  function handleAddUser() {
    setEditingUser(null);
    setIsResetPassword(false);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function handleEditUser(user: MemberUser) {
    setEditingUser(user);
    setIsResetPassword(false);
    setForm({
      username: user.username,
      full_name: user.full_name,
      password: '',
      role: user.role,
      is_active: user.is_active,
    });
    setModalOpen(true);
  }

  function handleResetPassword(user: MemberUser) {
    setEditingUser(user);
    setIsResetPassword(true);
    setForm({ ...EMPTY_FORM, username: user.username });
    setModalOpen(true);
  }

  async function handleDeactivate(user: MemberUser) {
    if (!token) return;
    try {
      await api.membershipUpdateUser(user.id, { is_active: false }, token);
      loadUsers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to deactivate user.');
    }
  }

  function MemberActionsCell({ data }: { data: MemberUser }) {
    return (
      <div className="flex items-center gap-1 h-full">
        <button
          onClick={() => handleEditUser(data)}
          className="p-1 rounded hover:bg-blue-50 text-blue-600"
          title="Edit"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => handleResetPassword(data)}
          className="p-1 rounded hover:bg-amber-50 text-amber-600"
          title="Reset Password"
        >
          <Key className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => handleDeactivate(data)}
          className="p-1 rounded hover:bg-red-50 text-red-600"
          title="Deactivate"
          disabled={!data.is_active}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Column definitions
  const columnDefs = useMemo<ColDef<MemberUser>[]>(() => [
    { field: 'username', headerName: 'Username', flex: 1, minWidth: 140, sortable: true, filter: true },
    { field: 'full_name', headerName: 'Full Name', flex: 1, minWidth: 160, sortable: true, filter: true },
    {
      field: 'role',
      headerName: 'Role',
      width: 120,
      sortable: true,
      filter: true,
      cellRenderer: RoleBadgeCell,
    },
    {
      field: 'is_active',
      headerName: 'Status',
      width: 100,
      sortable: true,
      cellRenderer: ActiveStatusCell,
    },
    {
      field: 'created_at',
      headerName: 'Created',
      width: 140,
      sortable: true,
      valueFormatter: (p) => {
        if (!p.value) return '';
        try { return new Date(p.value).toLocaleDateString(); } catch { return p.value; }
      },
    },
    {
      headerName: 'Actions',
      width: 140,
      sortable: false,
      filter: false,
      cellRenderer: MemberActionsCell,
    },
  ], []);

  const defaultColDef = useMemo(() => ({ resizable: true, sortable: true }), []);

  async function handleSave() {
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      if (isResetPassword && editingUser) {
        await api.membershipUpdateUser(editingUser.id, { password: form.password }, token);
      } else if (editingUser) {
        const payload: Record<string, any> = {
          full_name: form.full_name.trim(),
          role: form.role,
          is_active: form.is_active,
        };
        await api.membershipUpdateUser(editingUser.id, payload, token);
      } else {
        const payload = {
          username: form.username.trim(),
          full_name: form.full_name.trim(),
          password: form.password,
          role: form.role,
          is_active: form.is_active,
        };
        await api.membershipCreateUser(payload, token);
      }
      setModalOpen(false);
      setEditingUser(null);
      loadUsers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save user.');
    } finally {
      setSaving(false);
    }
  }

  function handleModalClose() {
    setModalOpen(false);
    setEditingUser(null);
    setIsResetPassword(false);
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Page header */}
      <div className="page-header px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="page-header-icon"><Users className="w-4 h-4 text-white" /></div>
        <h2 className="page-header-title">User Management</h2>
        <span className="page-header-badge page-header-badge-default">{users.length} users</span>
      </div>

      {/* Action bar */}
      <div className="action-bar mx-4 mt-3 mb-2 flex items-center gap-2 shrink-0">
        <button
          onClick={handleAddUser}
          className="btn btn-primary btn-md flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add User
        </button>
        <button
          onClick={loadUsers}
          disabled={loading}
          className="btn btn-secondary btn-md flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 text-sm">{error}</div>
      )}

      {/* AG Grid */}
      <div className="flex-1 min-h-0 px-4 pb-4">
        <div className="ag-theme-alpine h-full w-full rounded-lg overflow-hidden border border-gray-200 shadow-sm">
          <AgGridReact
            rowData={users}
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

      {/* User form modal */}
      <UserFormModal
        open={modalOpen}
        form={form}
        onChange={setForm}
        onSave={handleSave}
        onClose={handleModalClose}
        saving={saving}
        isEdit={!!editingUser}
        roles={roles}
        isResetPassword={isResetPassword}
      />
    </div>
  );
}
