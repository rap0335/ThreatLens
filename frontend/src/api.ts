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
  source_coverage: SourceCoverage[];
  feed_metrics?: SourceCoverage[];
  timeline: TimelinePoint[];
  heatmap: HeatPoint[];
  heatmap_start: string;
  heatmap_end: string;
  report_total: number;
}

export interface SourceCoverage {
  name: string;
  value: number;
  unit: string;
  active: boolean;
  status: string;
  last_seen_at: string | null;
  total_records?: number;
  object_totals?: Record<string, number>;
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
  label?: string;
  total: number;
  items: EntityItem[];
  next_cursor: string | null;
  has_next: boolean;
  supported?: boolean;
  source?: { key: string; name: string } | null;
}

export interface CatalogTab {
  group: string;
  slug: string;
  label: string;
  type: string;
  count: number;
  offset: number;
}

export interface CatalogGroup {
  name: string;
  tabs: CatalogTab[];
}

export interface CatalogResponse {
  groups: CatalogGroup[];
  tabs: CatalogTab[];
  generated_at: string;
}

export interface RelationshipItem {
  id: string;
  relationship_type: string;
  entity_type: string;
  created_at: string | null;
  from: { id: string; entity_type: string; title: string };
  to: { id: string; entity_type: string; title: string };
}

export interface RelationshipsResponse {
  total: number;
  items: RelationshipItem[];
  next_cursor: string | null;
  has_next: boolean;
}

export interface IntegrationRow {
  key: string;
  name: string;
  kind: string;
  description: string;
  tabs: string[];
  active: boolean;
  status: string;
  connected: boolean;
  connector_name: string | null;
  last_seen_at: string | null;
  author_reports: number;
  total_records: number;
  object_totals: Record<string, number>;
  external_posts?: number;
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

export interface GridLayoutItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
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
  integrations?: IntegrationRow[];
  feed_metrics?: SourceCoverage[];
  generated_at: string;
}

export interface XFeedResponse {
  account: string;
  name?: string;
  focus?: string;
  profile_url: string;
  status: 'collected' | 'stale' | 'awaiting_browser_session';
  count: number;
  last_checked_at: number | null;
  last_new_count: number;
  offset: number;
  posts: {
    id: string;
    text: string;
    created_at: string | null;
    url: string;
    media: { type: string; local_url: string | null; alt: string }[];
  }[];
}

export interface DataImportResponse {
  channels: { name: string; kind: string; active: boolean; status: string; note: string }[];
  latest_reports: EntityResponse;
  latest_observables: EntityResponse;
  generated_at: string;
}

export interface DataProcessingResponse {
  pipeline: { step: string; name: string; detail: string }[];
  workers: { name: string; kind: string; active: boolean; status: string; last_seen_at: string | null }[];
  kpis: Kpi[];
  generated_at: string;
}

export interface DataSharingResponse {
  authors: DistItem[];
  connectors: ConnectorInfo[];
  integrations: IntegrationRow[];
  generated_at: string;
}

export interface DataRestrictionResponse {
  markings: { id: string; definition: string; definition_type: string | null }[];
  labels: { total: number; items: { id: string; value: string }[] };
  generated_at: string;
}

export interface DataTrashResponse {
  total: number;
  items: unknown[];
  note: string;
  generated_at: string;
}

export interface SettingsResponse {
  parameters: Record<string, unknown>;
  security: Record<string, unknown>;
  customization: Record<string, unknown>;
  taxonomies: {
    markings: { id: string; definition: string; definition_type: string | null }[];
    labels_total: number;
    labels: { id: string; value: string }[];
  };
  activity: {
    kpis: Kpi[];
    authors: DistItem[];
    connectors: ConnectorInfo[];
  };
  file_indexing: Record<string, unknown>;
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
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('threatlens-session-expired'));
    }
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

export type ProfileDetails = { first_name: string; last_name: string; email: string; description: string };
export type AccountProfile = ProfileDetails & { theme: 'light' | 'dark' | 'system' | null };

export const api = {
  profile: () => request<AccountProfile>('/api/profile'),
  saveProfile: (details: ProfileDetails) => request('/api/profile', { method: 'PUT', body: JSON.stringify(details) }),
  saveTheme: (theme: NonNullable<AccountProfile['theme']>) =>
    request('/api/profile/theme', { method: 'PUT', body: JSON.stringify({ theme }) }),
  xFeed: (limit = 50, offset = 0) =>
    request<XFeedResponse>(`/api/x/darkwebinformer?limit=${limit}&offset=${offset}`),
  xSources: () => request<Omit<XFeedResponse, 'posts' | 'last_new_count'>[]>('/api/x/sources'),
  xSource: (account: string, limit = 50, offset = 0) =>
    request<XFeedResponse>(`/api/x/sources/${encodeURIComponent(account)}?limit=${limit}&offset=${offset}`),
  session: () => request<{ authenticated: boolean; username: string | null }>('/api/auth/session'),
  login: (username: string, password: string) =>
    request<{ authenticated: boolean; username: string }>('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ username, password }),
    }),
  logout: () => request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ changed: boolean; reauthenticate: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),
  overview: () => request<OverviewData>('/api/overview'),
  entities: (slug: string, params: { search?: string; limit?: number; after?: string; source?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.limit) q.set('limit', String(params.limit));
    if (params.after) q.set('after', params.after);
    if (params.source) q.set('source', params.source);
    const qs = q.toString();
    return request<EntityResponse>(`/api/entities/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`);
  },
  catalog: () => request<CatalogResponse>('/api/catalog'),
  relationships: (params: { search?: string; limit?: number; after?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.limit) q.set('limit', String(params.limit));
    if (params.after) q.set('after', params.after);
    const qs = q.toString();
    return request<RelationshipsResponse>(`/api/relationships${qs ? `?${qs}` : ''}`);
  },
  sources: () => request<SourcesResponse>('/api/sources'),
  dataImport: () => request<DataImportResponse>('/api/data/import'),
  dataProcessing: () => request<DataProcessingResponse>('/api/data/processing'),
  dataSharing: () => request<DataSharingResponse>('/api/data/sharing'),
  dataRestriction: () => request<DataRestrictionResponse>('/api/data/restriction'),
  dataTrash: () => request<DataTrashResponse>('/api/data/trash'),
  settings: () => request<SettingsResponse>('/api/settings'),
  providers: () => request<Provider[]>('/api/providers'),
  overviewLayout: () => request<{ layout: GridLayoutItem[]; updated_at: string | null }>('/api/overview/layout'),
  saveOverviewLayout: (layout: GridLayoutItem[]) =>
    request<{ layout: GridLayoutItem[]; updated_at: string }>('/api/overview/layout', {
      method: 'PUT', body: JSON.stringify({ layout }),
    }),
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
