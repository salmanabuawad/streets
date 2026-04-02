import type { DashboardStats, Municipality, PublicPlace, Session, Street } from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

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

export async function login(username: string, password: string): Promise<Session> {
  return request<Session>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export const api = {
  me: (token: string) => request<Session['user']>('/auth/me', {}, token),
  dashboard: (token: string) => request<DashboardStats>('/dashboard/stats', {}, token),
  municipalities: (token: string) => request<Municipality[]>('/municipalities', {}, token),
  streets: (token: string) => request<Street[]>('/streets', {}, token),
  places: (token: string) => request<PublicPlace[]>('/places', {}, token),
};
