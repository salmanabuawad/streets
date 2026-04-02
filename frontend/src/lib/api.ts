import type {
  ColumnMappingItem,
  DashboardStats,
  ExportJob,
  ExportReadinessResult,
  GovValidationSummary,
  ImportJob,
  ImportJobRow,
  ImportResult,
  Municipality,
  PublicPlace,
  SegmentOut,
  Session,
  Street,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

async function uploadFile<T>(path: string, formData: FormData, token: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Upload failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function login(username: string, password: string): Promise<Session> {
  return request<Session>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export const api = {
  // === Existing ===
  me: (token: string) => request<Session['user']>('/auth/me', {}, token),
  dashboard: (token: string) => request<DashboardStats>('/dashboard/stats', {}, token),
  municipalities: (token: string) => request<Municipality[]>('/municipalities', {}, token),
  streets: (token: string) => request<Street[]>('/streets', {}, token),
  places: (token: string) => request<PublicPlace[]>('/places', {}, token),
  importStreets: (file: File, municipalityId: number, token: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('municipality_id', String(municipalityId));
    return uploadFile<ImportResult>('/streets/import', fd, token);
  },

  // === Import Center ===
  importUpload: (file: File, municipalityId: number, sourceType: string, mode: string, token: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('municipality_id', String(municipalityId));
    fd.append('source_type', sourceType);
    fd.append('mode', mode);
    return uploadFile<ImportJob>('/imports/upload', fd, token);
  },
  importJobs: (token: string) => request<ImportJob[]>('/imports', {}, token),
  importJob: (jobId: number, token: string) => request<ImportJob>(`/imports/${jobId}`, {}, token),
  importJobRows: (jobId: number, token: string, status?: string) => {
    const qs = status ? `?status=${status}` : '';
    return request<ImportJobRow[]>(`/imports/${jobId}/rows${qs}`, {}, token);
  },
  importMapColumns: (jobId: number, mappings: ColumnMappingItem[], token: string) =>
    request<ImportJob>(`/imports/${jobId}/map-columns`, { method: 'POST', body: JSON.stringify({ mappings }) }, token),
  importNormalize: (jobId: number, token: string) =>
    request<ImportJob>(`/imports/${jobId}/normalize`, { method: 'POST' }, token),
  importValidate: (jobId: number, token: string) =>
    request<ImportJob>(`/imports/${jobId}/validate`, { method: 'POST' }, token),
  importCommit: (jobId: number, token: string) =>
    request<ImportJob>(`/imports/${jobId}/commit`, { method: 'POST' }, token),
  importCancel: (jobId: number, token: string) =>
    request<ImportJob>(`/imports/${jobId}/cancel`, { method: 'POST' }, token),

  // === Gov Validation ===
  govValidationRun: (jobId: number, token: string) =>
    request<GovValidationSummary>(`/gov-validation/import-jobs/${jobId}/run`, { method: 'POST' }, token),
  govValidationSummary: (jobId: number, token: string) =>
    request<GovValidationSummary>(`/gov-validation/import-jobs/${jobId}/summary`, {}, token),
  govValidationRows: (jobId: number, token: string, status?: string) => {
    const qs = status ? `?status=${status}` : '';
    return request<ImportJobRow[]>(`/gov-validation/import-jobs/${jobId}/rows${qs}`, {}, token);
  },
  govResolveRow: (rowId: number, resolution: any, token: string) =>
    request<any>(`/gov-validation/rows/${rowId}/resolve`, { method: 'POST', body: JSON.stringify(resolution) }, token),

  // === Map Linking ===
  mapCandidates: (streetId: number, token: string) =>
    request<any[]>(`/map-linking/streets/${streetId}/candidates`, {}, token),
  mapAssignSegments: (streetId: number, segmentIds: number[], token: string) =>
    request<any>(`/map-linking/streets/${streetId}/assign-segments`, { method: 'POST', body: JSON.stringify({ segment_ids: segmentIds }) }, token),
  mapUnassignSegments: (streetId: number, segmentIds: number[], token: string) =>
    request<any>(`/map-linking/streets/${streetId}/unassign-segments`, { method: 'POST', body: JSON.stringify({ segment_ids: segmentIds }) }, token),
  mapApproveLink: (streetId: number, token: string) =>
    request<any>(`/map-linking/streets/${streetId}/approve-link`, { method: 'POST' }, token),
  mapMarkNoGeometry: (streetId: number, token: string) =>
    request<any>(`/map-linking/streets/${streetId}/mark-no-geometry`, { method: 'POST' }, token),
  segments: (municipalityId: number, token: string) =>
    request<SegmentOut[]>(`/map-linking/segments?municipality_id=${municipalityId}`, {}, token),

  // === Exports ===
  exportRun: (params: { municipality_id: number; export_type: string; filters?: any }, token: string) =>
    request<ExportJob>('/exports/run', { method: 'POST', body: JSON.stringify(params) }, token),
  exportJobs: (token: string) => request<ExportJob[]>('/exports', {}, token),
  exportJob: (jobId: number, token: string) => request<ExportJob>(`/exports/${jobId}`, {}, token),
  exportDownload: (jobId: number, _token: string) => {
    return `${API_BASE}/exports/${jobId}/download`;
  },
  exportExceptions: (jobId: number, token: string) =>
    request<any[]>(`/exports/${jobId}/exceptions`, {}, token),
  exportReadiness: (municipalityId: number, exportType: string, token: string) =>
    request<ExportReadinessResult>(`/exports/readiness?municipality_id=${municipalityId}&export_type=${exportType}`, {}, token),

  // === OSM Import ===
  osmFetch: (municipalityName: string, bbox?: [number,number,number,number], token?: string) =>
    request<any>('/osm-import/fetch', { method: 'POST', body: JSON.stringify({ municipality_name: municipalityName, bbox }) }, token),
  osmImport: (municipalityId: number, ways: any[], token: string) =>
    request<any>('/osm-import/import', { method: 'POST', body: JSON.stringify({ municipality_id: municipalityId, ways }) }, token),
  osmPreview: (municipalityId: number, token: string) =>
    request<any[]>(`/osm-import/preview/${municipalityId}`, {}, token),

  // === Merge ===
  mergePreview: (streetIds: number[], token: string) =>
    request<any>('/merge/preview', { method: 'POST', body: JSON.stringify({ street_ids: streetIds }) }, token),
  mergeExecute: (primaryId: number, secondaryIds: number[], token: string) =>
    request<any>('/merge/execute', { method: 'POST', body: JSON.stringify({ primary_street_id: primaryId, secondary_street_ids: secondaryIds }) }, token),

  // === Split ===
  splitPreview: (streetId: number, segmentGroups: number[][], token: string) =>
    request<any>('/split/preview', { method: 'POST', body: JSON.stringify({ street_id: streetId, segment_groups: segmentGroups }) }, token),
  splitExecute: (streetId: number, segmentGroups: number[][], names: any[], token: string) =>
    request<any>('/split/execute', { method: 'POST', body: JSON.stringify({ street_id: streetId, segment_groups: segmentGroups, names }) }, token),

  // === Quick Edit ===
  quickEditStreet: (streetId: number, fieldName: string, value: string, token: string) =>
    request<any>(`/quick-edit/streets/${streetId}`, { method: 'PATCH', body: JSON.stringify({ field_name: fieldName, value }) }, token),
  quickEditBatch: (updates: Array<{street_id: number, field_name: string, value: string}>, token: string) =>
    request<any>('/quick-edit/streets/batch', { method: 'POST', body: JSON.stringify({ updates }) }, token),

  // === Naming Categories ===
  namingCategories: (token: string) => request<any[]>('/naming-categories', {}, token),
  namingCategoryTree: (token: string) => request<any[]>('/naming-categories/tree', {}, token),
  createNamingCategory: (data: any, token: string) =>
    request<any>('/naming-categories', { method: 'POST', body: JSON.stringify(data) }, token),
  updateNamingCategory: (id: number, data: any, token: string) =>
    request<any>(`/naming-categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }, token),

  // === AI Suggestions ===
  aiSuggestNames: (params: any, token: string) =>
    request<any>('/ai-suggestions/suggest-names', { method: 'POST', body: JSON.stringify(params) }, token),
  aiSuggestDuplicates: (municipalityId: number, token: string) =>
    request<any>('/ai-suggestions/suggest-duplicates', { method: 'POST', body: JSON.stringify({ municipality_id: municipalityId }) }, token),
  aiSuggestCategories: (streetId: number, token: string) =>
    request<any>('/ai-suggestions/suggest-categories', { method: 'POST', body: JSON.stringify({ street_id: streetId }) }, token),

  // === Membership ===
  membershipUsers: (token: string) => request<any[]>('/membership/users', {}, token),
  membershipCreateUser: (data: any, token: string) =>
    request<any>('/membership/users', { method: 'POST', body: JSON.stringify(data) }, token),
  membershipUpdateUser: (userId: number, data: any, token: string) =>
    request<any>(`/membership/users/${userId}`, { method: 'PUT', body: JSON.stringify(data) }, token),
  membershipDeleteUser: (userId: number, token: string) =>
    request<any>(`/membership/users/${userId}`, { method: 'DELETE' }, token),
  membershipRoles: (token: string) => request<string[]>('/membership/roles', {}, token),

  // === Public ===
  publicMunicipalities: () => request<any[]>('/public/municipalities', {}),
  publicStreets: (municipalityId: number) => request<any[]>(`/public/municipalities/${municipalityId}/streets`, {}),
  publicSearch: (q: string, lang?: string) => {
    const params = new URLSearchParams({ q });
    if (lang) params.set('lang', lang);
    return request<any[]>(`/public/search?${params}`, {});
  },
};
