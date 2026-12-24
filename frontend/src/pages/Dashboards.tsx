import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CirclePlus,
  LayoutDashboard,
  List,
  Loader2,
  Map as MapIcon,
  PieChart,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  AiBrief,
  Dashboard,
  DashboardSummary,
  DashboardWidget,
  EntityResponse,
  OverviewData,
  Provider,
} from '../api';
import EChart from '../components/EChart';
import KpiCard from '../components/KpiCard';
import ThreatMap from '../components/ThreatMap';
import { areaOption, barOption, donutOption, heatmapOption, roseOption } from '../charts';
import { formatDate, formatNumber, goExplorer } from '../router';
import { useTheme } from '../theme';

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function MiniEntityList({ entityType }: { entityType: string }) {
  const [data, setData] = useState<EntityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    api.entities(entityType, { limit: 7 })
      .then((res) => { if (mounted) setData(res); })
      .catch((err) => { if (mounted) setError(err instanceof Error ? err.message : 'Load failed'); });
    return () => { mounted = false; };
  }, [entityType]);
  if (error) return <div className="empty-cell">Unable to load list: {error}</div>;
  if (!data) return <div className="widget-loading"><Loader2 size={15} className="spin" /> Loading records…</div>;
  if (!data.items.length) return <div className="empty-cell">No records for {entityType} yet.</div>;
  return (
    <div className="mini-list-wrap">
      <table className="data-table compact">
        <tbody>
          {data.items.map((item) => (
            <tr key={item.id} className="clickable-row" onClick={() => goExplorer(data.slug, item.title)}>
              <td>
                <div className="cell-title">{item.title}</div>
                <div className="cell-sub">{item.source} · {formatDate(item.created)}</div>
              </td>
              <td className="right muted nowrap">{item.marking[0] || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mini-list-foot">
        <span>{data.total.toLocaleString()} total</span>
        <button className="link-btn" onClick={() => goExplorer(data.slug)}>Open explorer →</button>
      </div>
    </div>
  );
}

function BriefWidget() {
  const [brief, setBrief] = useState<AiBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.aiBrief().then(setBrief).catch((e) => setError(e instanceof Error ? e.message : 'Failed'));
  }, []);
  if (error) return <div className="empty-cell">Unable to build brief: {error}</div>;
  if (!brief) return <div className="widget-loading"><Loader2 size={15} className="spin" /> Building local brief…</div>;
  return (
    <div className="brief-widget">
      {brief.paragraphs.map((p, i) => <p key={i} className={i === 0 ? 'brief-lead' : 'brief-secondary'}>{p}</p>)}
      <ul className="brief-list">{brief.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
    </div>
  );
}

interface WidgetProps {
  provider: Provider;
  overview: OverviewData;
}

function ProviderWidget({ provider, overview }: WidgetProps) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  if (provider.kind === 'kpi') {
    const kpi = overview.kpis.find((k) => k.entity_type === provider.entity_type);
    if (!kpi) return <div className="empty-cell">KPI not available for {provider.entity_type}</div>;
    return <KpiCard kpi={kpi} compact onClick={() => goExplorer(kpi.slug)} />;
  }
  if (provider.kind === 'chart' || provider.kind === 'map') {
    const key = provider.key.replace('chart:', '');
    const height = provider.height || 340;
    if (key === 'threats') return <EChart option={barOption(overview.threats, '#f59e0b', 'target relationships', dark)} height={height} onClick={(p) => { const n = (p as { name?: string }).name; if (n) goExplorer('intrusion-sets', n); }} />;
    if (key === 'victims') return <EChart option={barOption(overview.victims, '#8b5cf6', 'targeted victims', dark)} height={height} onClick={(p) => { const n = (p as { name?: string }).name; if (n) goExplorer('reports', n); }} />;
    if (key === 'countries') return <ThreatMap countries={overview.countries} height={height} onCountryClick={(name) => goExplorer('countries', name)} />;
    if (key === 'sectors') return <EChart option={donutOption(overview.sectors, 'targeted victims', 7, dark)} height={height} />;
    if (key === 'sources') return <EChart option={donutOption(overview.sources, 'reports', 6, dark)} height={height} />;
    if (key === 'malware') return <EChart option={roseOption(overview.malware, 'relationships', dark)} height={height} onClick={(p) => { const n = (p as { name?: string }).name; if (n) goExplorer('malware', n); }} />;
    if (key === 'timeline') return <EChart option={areaOption(overview.timeline, dark)} height={height} />;
    if (key === 'heatmap') return <EChart option={heatmapOption(overview.heatmap, dark)} height={height} />;
    return <div className="empty-cell">Unknown chart provider</div>;
  }
  if (provider.kind === 'list') {
    return <MiniEntityList entityType={provider.entity_type || 'Report'} />;
  }
  if (provider.kind === 'brief') return <BriefWidget />;
  return null;
}

const KIND_ICONS: Record<string, typeof BarChart3> = {
  kpi: BarChart3,
  chart: PieChart,
  map: MapIcon,
  list: List,
  brief: Sparkles,
};

export default function Dashboards() {
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const savedTimer = useRef<number | null>(null);

  const refreshList = useCallback(async (preferId?: string | null) => {
    const list = await api.dashboards();
    setDashboards(list);
    const queryId = new URLSearchParams(window.location.search).get('id');
    const wanted = preferId ?? selectedId ?? queryId ?? list[0]?.id ?? null;
    const next = list.find((d) => d.id === wanted)?.id || list[0]?.id || null;
    setSelectedId(next);
  }, [selectedId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [list, provs, ov] = await Promise.all([api.dashboards(), api.providers(), api.overview()]);
        setDashboards(list);
        setProviders(provs);
        setOverview(ov);
        const queryId = new URLSearchParams(window.location.search).get('id');
        const first = list.find((d) => d.id === queryId)?.id || list[0]?.id || null;
        setSelectedId(first);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboards');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedId) { setDashboard(null); return; }
    let mounted = true;
    api.dashboard(selectedId)
      .then((d) => { if (mounted) setDashboard(d); })
      .catch((err) => { if (mounted) setError(err instanceof Error ? err.message : 'Failed to load dashboard'); });
    return () => { mounted = false; };
  }, [selectedId]);

  const selectDashboard = (id: string) => {
    setSelectedId(id);
    setSavedAt(null);
    window.history.replaceState({}, '', `/dashboards?id=${id}`);
  };

  const persist = async (widgets: DashboardWidget[]) => {
    if (!dashboard) return;
    setSaving(true);
    try {
      const updated = await api.updateDashboard(dashboard.id, { widgets });
      setDashboard(updated);
      setSavedAt(new Date().toLocaleTimeString());
      setDashboards((prev) => prev.map((d) => d.id === updated.id ? { ...d, widget_count: updated.widgets.length, updated_at: updated.updated_at } : d));
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSavedAt(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save dashboard');
    } finally {
      setSaving(false);
    }
  };

  const addWidget = (provider: Provider) => {
    if (!dashboard) return;
    const cleanTitle = provider.label.includes('·') ? provider.label.split('·')[1].trim() : provider.label;
    const widget: DashboardWidget = {
      id: newId(),
      provider: provider.key,
      title: cleanTitle,
      span: provider.default_span || 4,
    };
    setShowAdd(false);
    void persist([...dashboard.widgets, widget]);
  };

  const removeWidget = (id: string) => {
    if (!dashboard) return;
    void persist(dashboard.widgets.filter((w) => w.id !== id));
  };

  const addStarterWidgets = () => {
    if (!dashboard) return;
    const keys = ['kpi:Report', 'kpi:Indicator', 'kpi:Malware', 'kpi:Intrusion-Set', 'chart:threats', 'chart:countries', 'chart:sources', 'chart:malware', 'list:Report', 'brief'];
    const widgets: DashboardWidget[] = [];
    for (const key of keys) {
      const p = providers.find((x) => x.key === key);
      if (!p) continue;
      widgets.push({ id: newId(), provider: p.key, title: p.label.split('·')[1]?.trim() || p.label, span: p.default_span || 4 });
    }
    void persist(widgets);
  };

  const createDashboard = async () => {
    if (!newName.trim()) return;
    try {
      const created = await api.createDashboard(newName.trim(), newDesc.trim());
      setShowNew(false);
      setNewName('');
      setNewDesc('');
      await refreshList(created.id);
      selectDashboard(created.id);
      setDashboard(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create dashboard');
    }
  };

  const deleteDashboard = async () => {
    if (!dashboard) return;
    if (!window.confirm(`Delete dashboard “${dashboard.name}”? This cannot be undone.`)) return;
    try {
      await api.deleteDashboard(dashboard.id);
      const remaining = dashboards.filter((d) => d.id !== dashboard.id);
      setDashboard(null);
      setSelectedId(remaining[0]?.id || null);
      await refreshList(remaining[0]?.id || null);
      if (!remaining.length) window.history.replaceState({}, '', '/dashboards');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete dashboard');
    }
  };

  const providerByKey = useMemo(() => new Map(providers.map((p) => [p.key, p])), [providers]);
  const grouped = useMemo(() => {
    const groups: Record<string, Provider[]> = {};
    for (const p of providers) (groups[p.kind] ||= []).push(p);
    return groups;
  }, [providers]);

  if (loading && !overview) {
    return <div className="page"><div className="skeleton panel-skeleton" style={{ height: 240 }} /></div>;
  }
  if (error && !overview) {
    return <div className="page"><div className="error-banner"><div><strong>Unable to load dashboards</strong><p>{error}</p></div></div></div>;
  }

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <h1>Dashboards</h1>
          <p>Build your own boards from live data providers — no empty or inert widgets</p>
        </div>
        <div className="title-actions">
          {saving && <span className="save-state"><Loader2 size={13} className="spin" /> Saving…</span>}
          {savedAt && !saving && <span className="save-state saved"><Check size={13} /> Saved {savedAt}</span>}
          <button className="btn primary" onClick={() => setShowNew(true)}><Plus size={15} /> New Dashboard</button>
        </div>
      </div>

      {error && <div className="error-banner"><div><p>{error}</p></div><button className="btn" onClick={() => setError(null)}>Dismiss</button></div>}

      <div className="dash-switcher panel">
        <label className="dash-switcher-label" htmlFor="dashboard-select"><LayoutDashboard size={15} /> Dashboard</label>
        <select
          id="dashboard-select"
          className="dash-select"
          value={selectedId ?? ''}
          onChange={(event) => selectDashboard(event.target.value)}
          disabled={!dashboards.length}
          aria-label="Select dashboard"
        >
          {dashboards.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.widget_count} widget{d.widget_count === 1 ? '' : 's'}
            </option>
          ))}
          {!dashboards.length && <option value="">No dashboards yet</option>}
        </select>
        {dashboard && (
          <span className="dash-switcher-meta">
            Updated {formatDate(dashboard.updated_at, true)}
          </span>
        )}
      </div>

      <div className="dash-main">
          {!dashboard && (
            <div className="panel empty-dash">
              <LayoutDashboard size={28} />
              <h3>Create your first dashboard</h3>
              <p>Pick a name, then add any live provider (KPI card, chart, map, list or local brief).</p>
              <button className="btn primary" onClick={() => setShowNew(true)}><Plus size={15} /> New Dashboard</button>
            </div>
          )}

          {dashboard && (
            <>
              <div className="dash-header panel">
                <div>
                  <h2>{dashboard.name}</h2>
                  {dashboard.description && <p>{dashboard.description}</p>}
                  <span className="dash-meta">{dashboard.widgets.length} widget{dashboard.widgets.length === 1 ? '' : 's'} · updated {formatDate(dashboard.updated_at, true)}</span>
                </div>
                <div className="dash-actions">
                  <button className="btn primary" onClick={() => setShowAdd(true)}><CirclePlus size={15} /> Add widget</button>
                  <button className="icon-btn danger" onClick={() => void deleteDashboard()} aria-label="Delete dashboard" title="Delete dashboard"><Trash2 size={16} /></button>
                </div>
              </div>

              {!dashboard.widgets.length ? (
                <div className="panel empty-dash">
                  <CirclePlus size={28} />
                  <h3>This dashboard is ready — add widgets to connect it to data</h3>
                  <p>
                    Dashboards store only widget bindings; the backend resolves each widget to a live data provider.
                    Add individual widgets from the catalog or start with a full set of combined figures and charts.
                  </p>
                  <div className="empty-dash-actions">
                    <button className="btn primary" onClick={addStarterWidgets}>Add starter widgets</button>
                    <button className="btn" onClick={() => setShowAdd(true)}>Choose from catalog</button>
                  </div>
                </div>
              ) : (
                <div className="widget-grid">
                  {dashboard.widgets.map((widget) => {
                    const provider = providerByKey.get(widget.provider);
                    if (!provider) return null;
                    const isKpi = provider.kind === 'kpi';
                    return (
                      <div key={widget.id} className={`dash-widget span-${widget.span}${isKpi ? ' is-kpi' : ''}`}>
                        {isKpi ? (
                          <ProviderWidget provider={provider} overview={overview!} />
                        ) : (
                          <section className="panel chart-card">
                            <header className="panel-head">
                              <div>
                                <h3>{widget.title || provider.label}</h3>
                                <p>{provider.label}</p>
                              </div>
                              <button className="icon-btn subtle" onClick={() => removeWidget(widget.id)} aria-label={`Remove ${widget.title}`} title="Remove widget">
                                <X size={15} />
                              </button>
                            </header>
                            <div className="panel-body">
                              <ProviderWidget provider={provider} overview={overview!} />
                            </div>
                          </section>
                        )}
                        {isKpi && (
                          <button className="kpi-remove" onClick={() => removeWidget(widget.id)} aria-label="Remove widget" title="Remove widget"><X size={13} /></button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal large" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <div><h3>Add widget</h3><p>Every provider is live and clickable.</p></div>
              <button className="icon-btn" onClick={() => setShowAdd(false)} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="modal-body provider-catalog">
              {Object.entries(grouped).map(([kind, list]) => {
                const Icon = KIND_ICONS[kind] || BarChart3;
                return (
                  <div className="provider-group" key={kind}>
                    <div className="provider-group-title"><Icon size={14} /> {kind === 'kpi' ? 'Combined figure cards' : kind === 'list' ? 'Entity lists' : kind === 'brief' ? 'Local AI' : kind === 'map' ? 'Maps' : 'Charts'}</div>
                    <div className="provider-grid">
                      {list.map((p) => (
                        <button key={p.key} type="button" className="provider-btn" onClick={() => addWidget(p)}>
                          <span className="provider-btn-label">{p.label.split('·').slice(1).join('·').trim() || p.label}</span>
                          <span className="provider-btn-kind">{p.key}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showNew && (
        <div className="modal-backdrop" onClick={() => setShowNew(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <div><h3>New dashboard</h3><p>You can add live widgets right after creation.</p></div>
              <button className="icon-btn" onClick={() => setShowNew(false)} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="modal-body form-stack">
              <label>Name<input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Executive Threat Overview" maxLength={120} /></label>
              <label>Description<textarea value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Optional description" rows={3} maxLength={500} /></label>
              <div className="modal-actions">
                <button className="btn" onClick={() => setShowNew(false)}>Cancel</button>
                <button className="btn primary" onClick={() => void createDashboard()} disabled={!newName.trim()}>Create dashboard</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
