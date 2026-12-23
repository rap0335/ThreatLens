export interface Kpi {
  key: string;
  label: string;
  value: number;
  delta: number;
  entity_type: string;
  slug: string;
  accent: string;
}

export interface DistItem {
  name: string;
  value: number;
  type?: string;
  aliases?: string[];
  lat?: number;
  lon?: number;
}

export interface TimelinePoint {
  month: string;
  label: string;
  value: number;
}

export interface HeatPoint {
  dow: number;
  hour: number;
  value: number;
}

export interface OverviewData {
  generated_at: string;
  kpis: Kpi[];
  threats: DistItem[];
  victims: DistItem[];
  countries: DistItem[];
  sectors: DistItem[];
  malware: DistItem[];
  sources: DistItem[];
  timeline: TimelinePoint[];
  heatmap: HeatPoint[];
  heatmap_start: string;
  heatmap_end: string;
  report_total: number;
}

export interface EntityItem {
  id: string;
  entity_type: string;
  title: string;
  subtitle: string;
  source: string;
  created: string | null;
  ingested_at: string | null;
  marking: string[];
  labels: string[];
  meta: Record<string, unknown>;
}

export interface EntityResponse {
  type: string;
  slug: string;
  total: number;
  items: EntityItem[];
  next_cursor: string | null;
  has_next: boolean;
}

export interface Provider {
  key: string;
  label: string;
  kind: 'kpi' | 'chart' | 'map' | 'list' | 'brief';
  entity_type?: string;
  default_span?: number;
  height?: number;
}

export interface DashboardSummary {
  id: string;
  name: string;
  description: string;
  widget_count: number;
  created_at: string;
  updated_at: string;
}

export interface DashboardWidget {
  id: string;
  provider: string;
  title: string;
  span: number;
}

export interface Dashboard {
  id: string;
  name: string;
  description: string;
  widgets: DashboardWidget[];
  created_at: string;
  updated_at: string;
}

export interface ConnectorInfo {
  name: string;
  type: string;
  active: boolean;
  status: string;
  last_seen_at: string;
  updated_at?: string;
}

export interface PendingSource {
  name: string;
  type: string;
  active: boolean;
  status: string;
  note: string;
}

export interface SourcesResponse {
  connectors: ConnectorInfo[];
  pending: PendingSource[];
  authors: DistItem[];
  generated_at: string;
}

export interface AiStatus {
  provider: string;
  configured: boolean;
  endpoint: string | null;
  model: string;
  note: string;
}

export interface AiBrief {
  title: string;
  generated_at: string;
  mode: string;
  paragraphs: string[];
  bullets: string[];
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) message = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  overview: () => request<OverviewData>('/api/overview'),
  entities: (slug: string, params: { search?: string; limit?: number; after?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.limit) q.set('limit', String(params.limit));
    if (params.after) q.set('after', params.after);
    const qs = q.toString();
    return request<EntityResponse>(`/api/entities/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`);
  },
  sources: () => request<SourcesResponse>('/api/sources'),
  providers: () => request<Provider[]>('/api/providers'),
  dashboards: () => request<DashboardSummary[]>('/api/dashboards'),
  dashboard: (id: string) => request<Dashboard>(`/api/dashboards/${id}`),
  createDashboard: (name: string, description = '') =>
    request<Dashboard>('/api/dashboards', { method: 'POST', body: JSON.stringify({ name, description }) }),
  updateDashboard: (id: string, payload: Partial<Pick<Dashboard, 'name' | 'description' | 'widgets'>>) =>
    request<Dashboard>(`/api/dashboards/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDashboard: (id: string) => request<void>(`/api/dashboards/${id}`, { method: 'DELETE' }),
  aiStatus: () => request<AiStatus>('/api/ai/status'),
  aiBrief: () => request<AiBrief>('/api/ai/brief'),
  aiChat: (message: string) => request<{ reply: string; model: string; mode: string }>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ message }),
  }),
  health: () => request<{ status: string; detail: string; version: string; time: string }>('/api/health'),
};
