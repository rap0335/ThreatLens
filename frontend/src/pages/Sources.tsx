import { useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Clock, Database, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { SourcesResponse, XFeedResponse } from '../api';
import EChart from '../components/EChart';
import ChartCard from '../components/ChartCard';
import { donutOption } from '../charts';
import { useTheme } from '../theme';
import { entitySlugForLabel, formatDate, formatNumber, goExplorer } from '../router';

import { navigate } from '../router';
import XPosts from '../components/XPosts';

const STATUS_LABEL: Record<string, string> = {
  healthy: 'healthy',
  degraded: 'degraded',
  critical: 'critical',
  inactive: 'inactive',
  not_configured: 'not configured',
  pending_configuration: 'pending configuration',
  pending_credentials: 'pending credentials',
  unknown: 'unknown',
  external: 'browser-collected',
  stale: 'refresh overdue',
};

export default function Sources() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [data, setData] = useState<SourcesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [xAccounts, setXAccounts] = useState<Omit<XFeedResponse, 'posts' | 'last_new_count'>[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.sources());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sources');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => { api.xSources().then(setXAccounts).catch(() => setXAccounts([])); }, []);

  if (loading && !data) return <div className="page"><div className="skeleton panel-skeleton" style={{ height: 260 }} /></div>;
  if (error || !data) return <div className="page"><div className="error-banner"><div><strong>Unable to load integrations</strong><p>{error}</p></div><button className="btn" onClick={() => void load()}>Retry</button></div></div>;

  const healthy = data.connectors.filter((c) => c.status === 'healthy').length;
  const active = data.connectors.filter((c) => c.active).length;
  const totalReports = data.authors.reduce((sum, a) => sum + a.value, 0);
  const integrations = data.integrations || [];
  const totalRecords = integrations.reduce((sum, item) => sum + (item.total_records || 0), 0);
  const objectLabel = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <h1>Integrations</h1>
          <p>Integration hub health, coverage and every core tab fed by each connected source</p>
        </div>
        <button className="btn" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh</button>
      </div>

      <div className="stat-grid">
        <div className="stat-card panel"><span className="stat-icon blue"><Database size={18} /></span><div><span className="stat-label">Active connectors</span><strong>{active}</strong><span className="stat-note">{healthy} healthy</span></div></div>
         <div className="stat-card panel"><span className="stat-icon violet"><Activity size={18} /></span><div><span className="stat-label">Unified records</span><strong>{formatNumber(totalRecords || totalReports)}</strong><span className="stat-note">reports, indicators, observables, malware and feed entries</span></div></div>
        <div className="stat-card panel"><span className="stat-icon amber"><Clock size={18} /></span><div><span className="stat-label">Pending integrations</span><strong>{data.pending.length}</strong><span className="stat-note">{data.pending.length ? 'awaiting configuration or activation' : 'all planned integrations active'}</span></div></div>
      </div>

      <section className="panel">
        <header className="panel-head">
          <div>
            <h3><Layers size={16} /> Integrated sources &amp; core tabs</h3>
             <p>Open a tab to view only records associated with that source and category. Upstream feed counts are not imported objects.</p>
          </div>
        </header>
        <div className="panel-body integration-grid">
          {integrations.map((item) => (
            <article className={`integration-card${item.active ? '' : ' inactive'}`} key={item.key}>
              <div className="integration-card-top">
                <div>
                  <span className="integration-kind">{item.kind}</span>
                  <h4>{item.name}</h4>
                </div>
                <span className={`status-badge ${item.status}`}>
                  {item.status === 'healthy' ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />} {STATUS_LABEL[item.status] || item.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="integration-desc">{item.description}</p>
               <div className="integration-meta">
                  <span className="integration-total">{item.key === 'x-darkwebinformer'
                    ? `${formatNumber(item.external_posts || 0)} collected posts · not CTI objects`
                    : `${formatNumber(item.total_records)} total record(s)`}</span>
                 {Object.entries(item.object_totals || {}).filter(([, value]) => value > 0).slice(0, 5).map(([key, value]) => (
                   <span key={key}>{formatNumber(value)} {objectLabel(key)}</span>
                 ))}
                 {!Object.values(item.object_totals || {}).some((value) => value > 0) && item.author_reports > 0 && <span>{formatNumber(item.author_reports)} Reports</span>}
                 {item.last_seen_at && <span>last seen {formatDate(item.last_seen_at, true)}</span>}
                {item.connector_name && <span className="type-chip">{item.connector_name}</span>}
              </div>
              <div className="integration-tabs" aria-label={`${item.name} tabs`}>
                {item.tabs.map((tab) => {
                  if (tab === 'X feed') return <button key={tab} type="button" className="integration-tab"
                    onClick={() => navigate('/sources/x/darkwebinformer')}>X feed</button>;
                  const slug = entitySlugForLabel(tab);
                  return slug ? (
                    <button key={tab} type="button" className="integration-tab"
                      aria-label={`View ${tab} from ${item.name}`}
                      onClick={() => goExplorer(slug, undefined, item.key)}>
                      {tab}
                    </button>
                  ) : (
                    <span key={tab} className="integration-tab static">{tab}</span>
                  );
                })}
              </div>
            </article>
          ))}
          {!integrations.length && <div className="empty-cell">No integrations registered yet.</div>}
        </div>
      </section>

      <XPosts compact />
      {xAccounts.some((source) => source.count > 0) && <section className="panel">
        <header className="panel-head"><div><h3>More X intelligence sources</h3>
          <p>Browser-collected posts, attributed by account; never included in CTI object totals.</p></div></header>
        <div className="panel-body integration-grid">
          {xAccounts.filter((source) => source.count > 0).map((source) =>
            <article className="integration-card" key={source.account}>
              <h4>@{source.account}</h4><p className="integration-desc">{source.focus}</p>
              <p>{formatNumber(source.count)} saved posts · {source.status === 'stale' ? 'refresh overdue' : 'collected'}</p>
              <button type="button" className="integration-tab" onClick={() => navigate(`/sources/x/${source.account}`)}>
                View collected posts
              </button>
            </article>)}
        </div>
      </section>}

      <div className="two-col sources-cols">
        <section className="panel">
          <header className="panel-head">
            <div><h3>Connected sources</h3><p>Running as external import connectors and feeding the unified data layer</p></div>
          </header>
          <div className="panel-body source-cards">
            {data.connectors.map((c) => (
              <div className="source-card" key={c.name}>
                <div className="source-card-top">
                  <span className="source-card-name">{c.name}</span>
                  <span className={`status-badge ${c.status}`}>
                    {c.status === 'healthy' ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />} {c.status}
                  </span>
                </div>
                <div className="source-card-meta">
                  <span className="type-chip">{c.type.replace(/_/g, ' ').toLowerCase()}</span>
                  <span>last seen {formatDate(c.last_seen_at, true)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div><h3>Pending integrations</h3><p>Connector definitions that are configured but not yet active</p></div>
          </header>
          <div className="panel-body source-cards">
            {data.pending.map((p) => (
              <div className="source-card pending" key={p.name}>
                <div className="source-card-top">
                  <span className="source-card-name">{p.name}</span>
                  <span className={`status-badge ${p.status}`}><Clock size={12} /> {STATUS_LABEL[p.status] || p.status.replace(/_/g, ' ')}</span>
                </div>
                <p className="source-card-note">{p.note}</p>
              </div>
            ))}
            {!data.pending.length && <div className="empty-cell">All planned integrations are active.</div>}
          </div>
        </section>
      </div>

      <div className="two-col sources-cols">
        <ChartCard title="Report Contribution by Source" subtitle="Reports attributed to each author; chart does not filter records by author">
          <EChart option={donutOption(data.authors, 'reports', 7, dark)} height={330} />
        </ChartCard>

        <section className="panel flow-panel">
          <header className="panel-head">
            <div><h3><ShieldCheck size={16} /> How the backend connection works</h3><p>Why custom dashboards in the legacy UI could be empty — and how ThreatLens solves it</p></div>
          </header>
          <div className="panel-body">
            <ol className="flow-list">
              <li>
                <span className="flow-num">1</span>
                <div><strong>Ingestion layer</strong><p>Connectors (Ransomware.live, MISP, MalwareBazaar, MITRE ATT&amp;CK, threat-intel.xyz) write objects into the internal CTI data engine.</p></div>
              </li>
              <li>
                <span className="flow-num">2</span>
                <div><strong>Server-side adapter</strong><p>Our Control API signs GraphQL requests with the admin token on the server. The browser never sees a token or connector key.</p></div>
              </li>
              <li>
                <span className="flow-num">3</span>
                <div><strong>Unified providers</strong><p>KPI, chart, map, list and brief providers normalize results from every source into one response. Custom dashboard widgets store a provider key and always resolve to live data.</p></div>
              </li>
              <li>
                <span className="flow-num">4</span>
                <div><strong>Interactive UI</strong><p>Every figure is clickable and opens the Explorer filtered to the matching entities. The same API powers Command Center, Explorer and custom dashboards.</p></div>
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
