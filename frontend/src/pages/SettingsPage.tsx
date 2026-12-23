import { useEffect, useState } from 'react';
import { Activity, Cog, FileSearch, Palette, RefreshCw, ShieldCheck, Tags } from 'lucide-react';
import { api } from '../api';
import type { SettingsResponse } from '../api';
import { SETTINGS_TABS, formatDate, formatNumber, goExplorer, navigate } from '../router';

interface Props {
  path: string;
}

const TAB_ICONS: Record<string, typeof Cog> = {
  parameters: Cog,
  security: ShieldCheck,
  customization: Palette,
  taxonomies: Tags,
  activity: Activity,
  'file-indexing': FileSearch,
};

const FIELD_LABELS: Record<string, string> = {
  version: 'Platform version',
  generated_at: 'Generated at',
  timezone: 'Timezone',
  data_engine: 'Data engine',
  cache_ttl_seconds: 'Cache TTL (seconds)',
  entity_tabs: 'Live entity tabs',
  navigation_groups: 'Entity tab groups',
  entity_tab_groups: 'Groups',
  assistant_mode: 'Assistant mode',
  assistant_configured: 'Local AI configured',
  secrets_server_side: 'Secrets kept server-side',
  token_exposed_to_browser: 'Token exposed to browser',
  auth_mode: 'Access mode',
  active_connectors: 'Active connectors',
  total_connectors: 'Total connectors',
  marking_definitions: 'Marking definitions',
  browser_secret_storage: 'Browser secret storage',
  firewall_note: 'Deployment note',
  brand: 'Brand',
  tagline: 'Tagline',
  theme: 'Theme',
  map_palette: 'Map palette',
  navigation: 'Navigation',
  enabled: 'Enabled',
  note: 'Note',
  observables: 'Observables',
};

function renderValue(key: string, value: unknown) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  if (key === 'generated_at') return formatDate(String(value), true);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function SettingsPage({ path }: Props) {
  const active = path.replace('/settings/', '') || 'parameters';
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.settings()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load settings'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const activeTab = SETTINGS_TABS.find((t) => t.slug === active);

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Settings</span>
          <h1>{activeTab?.label || 'Settings'}</h1>
          <p>Platform control plane — live configuration, security posture, branding and taxonomy data</p>
        </div>
        <button className="btn" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh</button>
      </div>

      <div className="tabs-row" role="tablist" aria-label="Settings tabs">
        {SETTINGS_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.slug] || Cog;
          return (
            <button
              key={tab.slug}
              type="button"
              role="tab"
              aria-selected={tab.slug === active}
              className={`tab-btn tab-btn-icon${tab.slug === active ? ' active' : ''}`}
              onClick={() => navigate(tab.path)}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </div>

      {error && <div className="error-banner"><div><strong>Unable to load settings</strong><p>{error}</p></div><button className="btn" onClick={() => void load()}>Retry</button></div>}

      {!data && loading && <div className="skeleton panel-skeleton" style={{ height: 280 }} />}

      {data && active === 'parameters' && (
        <section className="panel">
          <header className="panel-head"><div><h3><Cog size={16} /> Platform parameters</h3><p>Runtime configuration of the ThreatLens Control API</p></div></header>
          <div className="panel-body">
            <dl className="detail-grid settings-grid">
              {Object.entries(data.parameters).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{FIELD_LABELS[k] || k.replace(/_/g, ' ')}</dt>
                  <dd>{renderValue(k, v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {data && active === 'security' && (
        <section className="panel">
          <header className="panel-head"><div><h3><ShieldCheck size={16} /> Security posture</h3><p>How credentials and access are handled by the platform</p></div></header>
          <div className="panel-body">
            <dl className="detail-grid settings-grid">
              {Object.entries(data.security).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{FIELD_LABELS[k] || k.replace(/_/g, ' ')}</dt>
                  <dd>{renderValue(k, v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {data && active === 'customization' && (
        <section className="panel">
          <header className="panel-head"><div><h3><Palette size={16} /> Customization</h3><p>Clean-room branding and presentation settings</p></div></header>
          <div className="panel-body">
            <dl className="detail-grid settings-grid">
              {Object.entries(data.customization).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{FIELD_LABELS[k] || k.replace(/_/g, ' ')}</dt>
                  <dd>{renderValue(k, v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {data && active === 'taxonomies' && (
        <div className="two-col sources-cols">
          <section className="panel">
            <header className="panel-head"><div><h3><Tags size={16} /> Marking definitions</h3><p>{data.taxonomies.markings.length} definitions</p></div></header>
            <div className="panel-body chip-wrap">
              {data.taxonomies.markings.map((m) => (
                <span key={m.id} className={`tlp-chip tlp-${m.definition.replace(/^TLP:/i, '').trim().toLowerCase()}`}>{m.definition}</span>
              ))}
              {!data.taxonomies.markings.length && <span className="muted">No markings found.</span>}
            </div>
          </section>
          <section className="panel">
            <header className="panel-head"><div><h3><Tags size={16} /> Labels</h3><p>{formatNumber(data.taxonomies.labels_total)} labels total</p></div></header>
            <div className="panel-body chip-wrap label-cloud">
              {data.taxonomies.labels.map((l) => (
                <button key={l.id} type="button" className="label-chip clickable" onClick={() => goExplorer('all-entities', l.value)}>{l.value}</button>
              ))}
            </div>
          </section>
        </div>
      )}

      {data && active === 'activity' && (
        <>
          <div className="kpi-grid compact-kpi-grid">
            {data.activity.kpis.map((k) => (
              <button className="kpi-card compact" key={k.key} onClick={() => goExplorer(k.slug)} style={{ ['--accent' as string]: k.accent }}>
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-value">{k.value.toLocaleString()}</span>
                <span className="kpi-open">Open {k.label.toLowerCase()} →</span>
              </button>
            ))}
          </div>
          <div className="two-col sources-cols">
            <section className="panel table-panel">
              <header className="panel-head"><div><h3>Connector activity</h3><p>Last heartbeat and health of every connector</p></div></header>
              <div className="panel-body no-pad">
                <table className="data-table">
                  <thead><tr><th>Connector</th><th>Status</th><th>Active</th><th>Last seen</th></tr></thead>
                  <tbody>
                    {data.activity.connectors.map((c) => (
                      <tr key={c.name}>
                        <td><div className="cell-title">{c.name}</div><div className="cell-sub">{c.type.replace(/_/g, ' ').toLowerCase()}</div></td>
                        <td><span className={`status-badge ${c.status}`}>{c.status}</span></td>
                        <td>{c.active ? 'Yes' : 'No'}</td>
                        <td className="nowrap muted">{formatDate(c.last_seen_at, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel table-panel">
              <header className="panel-head"><div><h3>Report authors</h3><p>Ingested report volume by source author</p></div></header>
              <div className="panel-body no-pad">
                <table className="data-table">
                  <thead><tr><th>Author</th><th className="right">Reports</th></tr></thead>
                  <tbody>
                    {data.activity.authors.map((a) => (
                      <tr key={a.name} className="clickable-row" onClick={() => goExplorer('reports', a.name)}>
                        <td><div className="cell-title">{a.name}</div></td>
                        <td className="right">{a.value.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      )}

      {data && active === 'file-indexing' && (
        <section className="panel">
          <header className="panel-head"><div><h3><FileSearch size={16} /> File indexing</h3><p>Artifact and sample search coverage</p></div></header>
          <div className="panel-body">
            <dl className="detail-grid settings-grid">
              {Object.entries(data.file_indexing).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{FIELD_LABELS[k] || k.replace(/_/g, ' ')}</dt>
                  <dd>{renderValue(k, v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {data && !activeTab && (
        <section className="panel"><div className="empty-state"><Cog size={24} /><strong>Unknown settings tab</strong><span>Choose a tab above.</span></div></section>
      )}
    </div>
  );
}
