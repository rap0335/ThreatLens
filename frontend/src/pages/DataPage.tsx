import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Database,
  FileInput,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  DataImportResponse,
  DataProcessingResponse,
  DataRestrictionResponse,
  DataSharingResponse,
  DataTrashResponse,
  RelationshipItem,
  RelationshipsResponse,
} from '../api';
import EChart from '../components/EChart';
import ChartCard from '../components/ChartCard';
import { donutOption } from '../charts';
import { useTheme } from '../theme';
import { formatDate, formatNumber, goExplorer } from '../router';

interface Props {
  path: string;
}

const DATA_META: Record<string, { title: string; subtitle: string }> = {
  '/data/relationships': { title: 'Relationships', subtitle: 'Every link between entities in the unified data layer' },
  '/data/import': { title: 'Import', subtitle: 'Ingestion channels and the newest records they delivered' },
  '/data/processing': { title: 'Processing', subtitle: 'How data flows from connectors through the Control API to the UI' },
  '/data/sharing': { title: 'Data sharing', subtitle: 'Source authors, connectors and sharing coverage' },
  '/data/restriction': { title: 'Restriction', subtitle: 'Marking definitions and labels available for access control' },
  '/data/trash': { title: 'Trash', subtitle: 'Soft-deleted objects waiting for permanent removal' },
};

function PageHead({ title, subtitle, onRefresh, loading }: { title: string; subtitle: string; onRefresh?: () => void; loading?: boolean }) {
  return (
    <div className="page-title-row">
      <div>
        <span className="eyebrow">Data</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {onRefresh && (
        <button className="btn" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      )}
    </div>
  );
}

function LoadingBlock() {
  return <div className="page"><div className="skeleton panel-skeleton" style={{ height: 300 }} /></div>;
}

function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="error-banner">
      <div><strong>Unable to load this data view</strong><p>{message}</p></div>
      <button className="btn" onClick={onRetry}>Retry</button>
    </div>
  );
}

function RelationshipsView() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<RelationshipsResponse | null>(null);
  const [items, setItems] = useState<RelationshipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = async (q: string) => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api.relationships({ search: q, limit: 40 });
      if (id !== seq.current) return;
      setData(res);
      setItems(res.items);
    } catch (err) {
      if (id !== seq.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load relationships');
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => void load(search.trim()), 280);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadMore = async () => {
    if (!data?.next_cursor || loadingMore) return;
    const id = seq.current;
    setLoadingMore(true);
    try {
      const res = await api.relationships({ search: search.trim(), limit: 40, after: data.next_cursor });
      if (id !== seq.current) return;
      setItems((prev) => [...prev, ...res.items]);
      setData((prev) => ({ ...res, items: [...(prev?.items || []), ...res.items] }));
    } catch (err) {
      if (id !== seq.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load more');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <div className="explorer-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search relationships…" aria-label="Search relationships" />
          {search && <button className="icon-btn" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
        </div>
        <div className="toolbar-note">
          {loading ? <><Loader2 size={14} className="spin" /> Loading…</> : <>Showing {items.length.toLocaleString()} of {(data?.total ?? 0).toLocaleString()}</>}
        </div>
      </div>
      {error && <ErrorBlock message={error} onRetry={() => void load(search.trim())} />}
      <div className="panel table-panel">
        <div className="panel-body no-pad">
          <table className="data-table">
            <thead>
              <tr><th>From</th><th>Relationship</th><th>To</th><th>Created</th></tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td><div className="cell-title">{r.from.title}</div><div className="cell-sub">{r.from.entity_type}</div></td>
                  <td><span className="meta-chip"><GitBranch size={10} style={{ verticalAlign: -1 }} /> {r.relationship_type || r.entity_type}</span></td>
                  <td><div className="cell-title">{r.to.title}</div><div className="cell-sub">{r.to.entity_type}</div></td>
                  <td className="nowrap muted">{formatDate(r.created_at)}</td>
                </tr>
              ))}
              {!items.length && !loading && (
                <tr><td colSpan={4}><div className="empty-state"><GitBranch size={22} /><strong>No relationships found</strong><span>Try a different search term.</span></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
        {data?.has_next && (
          <div className="load-more-row">
            <button className="btn" onClick={() => void loadMore()} disabled={loadingMore}>
              {loadingMore ? <Loader2 size={14} className="spin" /> : null} Load more
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function ImportView() {
  const [data, setData] = useState<DataImportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.dataImport()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load import data'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <>
      {error && <ErrorBlock message={error} onRetry={() => void load()} />}
      <section className="panel">
        <header className="panel-head">
          <div><h3><FileInput size={16} /> Ingestion channels</h3><p>Active and planned channels feeding the unified data layer</p></div>
        </header>
        <div className="panel-body source-cards">
          {(data?.channels || []).map((c) => (
            <div className="source-card" key={c.name}>
              <div className="source-card-top">
                <span className="source-card-name">{c.name}</span>
                <span className={`status-badge ${c.status}`}>{c.status.replace(/_/g, ' ')}</span>
              </div>
              <div className="source-card-meta"><span className="type-chip">{c.kind}</span><span>{c.active ? 'active' : 'not active'}</span></div>
              <p className="source-card-note" style={{ color: '#64748b' }}>{c.note}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="two-col sources-cols">
        <section className="panel">
          <header className="panel-head">
            <div><h3>Latest imported reports</h3><p>Newest report objects in the data layer</p></div>
            <button className="link-btn" onClick={() => goExplorer('reports')}>View all <ArrowRight size={13} /></button>
          </header>
          <div className="panel-body no-pad">
            <table className="data-table compact">
              <thead><tr><th>Report</th><th>Source</th><th>Ingested</th></tr></thead>
              <tbody>
                {(data?.latest_reports.items || []).map((item) => (
                  <tr key={item.id} className="clickable-row" onClick={() => goExplorer('reports', item.title)}>
                    <td><div className="cell-title">{item.title}</div></td>
                    <td><span className="source-tag">{item.source}</span></td>
                    <td className="nowrap muted">{formatDate(item.ingested_at)}</td>
                  </tr>
                ))}
                {!data?.latest_reports.items.length && <tr><td colSpan={3} className="empty-cell">No reports yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <header className="panel-head">
            <div><h3>Latest imported observables</h3><p>Newest observables from all sources</p></div>
            <button className="link-btn" onClick={() => goExplorer('observables')}>View all <ArrowRight size={13} /></button>
          </header>
          <div className="panel-body no-pad">
            <table className="data-table compact">
              <thead><tr><th>Observable</th><th>Type</th><th>Ingested</th></tr></thead>
              <tbody>
                {(data?.latest_observables.items || []).map((item) => (
                  <tr key={item.id} className="clickable-row" onClick={() => goExplorer('observables', item.title)}>
                    <td><div className="cell-title mono">{item.title}</div></td>
                    <td><span className="type-chip">{item.entity_type}</span></td>
                    <td className="nowrap muted">{formatDate(item.ingested_at)}</td>
                  </tr>
                ))}
                {!data?.latest_observables.items.length && <tr><td colSpan={3} className="empty-cell">No observables yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function ProcessingView() {
  const [data, setData] = useState<DataProcessingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.dataProcessing()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load processing data'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <>
      {error && <ErrorBlock message={error} onRetry={() => void load()} />}
      <section className="panel">
        <header className="panel-head">
          <div><h3><Database size={16} /> Processing pipeline</h3><p>Server-side aggregation keeps every surface consistent and secrets private</p></div>
        </header>
        <div className="panel-body">
          <ol className="flow-list">
            {(data?.pipeline || []).map((s) => (
              <li key={s.step}>
                <span className="flow-num">{s.step}</span>
                <div><strong>{s.name}</strong><p>{s.detail}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <div className="kpi-grid compact-kpi-grid">
        {(data?.kpis || []).map((k) => (
          <button className="kpi-card compact" key={k.key} onClick={() => goExplorer(k.slug)} style={{ ['--accent' as string]: k.accent }}>
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value.toLocaleString()}</span>
            <span className="kpi-open">Open {k.label.toLowerCase()} →</span>
          </button>
        ))}
      </div>
      <section className="panel table-panel">
        <header className="panel-head">
          <div><h3>Workers</h3><p>Live ingestion connectors and their health state</p></div>
        </header>
        <div className="panel-body no-pad">
          <table className="data-table">
            <thead><tr><th>Worker</th><th>Kind</th><th>Status</th><th>Active</th><th>Last seen</th></tr></thead>
            <tbody>
              {(data?.workers || []).map((w) => (
                <tr key={w.name}>
                  <td><div className="cell-title">{w.name}</div></td>
                  <td><span className="type-chip">{w.kind}</span></td>
                  <td><span className={`status-badge ${w.status}`}>{w.status}</span></td>
                  <td>{w.active ? 'Yes' : 'No'}</td>
                  <td className="nowrap muted">{formatDate(w.last_seen_at, true)}</td>
                </tr>
              ))}
              {!data?.workers.length && <tr><td colSpan={5} className="empty-cell">No workers registered.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function SharingView() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [data, setData] = useState<DataSharingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.dataSharing()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load sharing data'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <>
      {error && <ErrorBlock message={error} onRetry={() => void load()} />}
      <div className="two-col sources-cols">
        <ChartCard title="Shared Reports by Author" subtitle="Report-author breakdown; source-filtered drilldown is not available yet">
          <EChart option={donutOption(data?.authors || [], 'reports', 8, dark)} height={330} />
        </ChartCard>
        <section className="panel table-panel">
          <header className="panel-head">
            <div><h3>Sharing coverage by integration</h3><p>Integrations contributing to the shared data layer</p></div>
          </header>
          <div className="panel-body no-pad">
            <table className="data-table">
              <thead><tr><th>Integration</th><th>Status</th><th>Records</th><th>Type breakdown</th><th>Last seen</th></tr></thead>
              <tbody>
                {(data?.integrations || []).map((row) => (
                  <tr key={row.key}>
                    <td><div className="cell-title">{row.name}</div><div className="cell-sub">{row.kind}</div></td>
                    <td><span className={`status-badge ${row.status}`}>{row.status.replace(/_/g, ' ')}</span></td>
                    <td>{formatNumber(row.total_records)}</td>
                    <td className="muted">{Object.entries(row.object_totals || {}).filter(([, n]) => n > 0).map(([kind, n]) => `${formatNumber(n)} ${kind.replace(/_/g, ' ')}`).join(' · ') || 'No imported objects'}</td>
                    <td className="nowrap muted">{row.last_seen_at ? formatDate(row.last_seen_at, true) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function RestrictionView() {
  const [data, setData] = useState<DataRestrictionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.dataRestriction()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load restriction data'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <>
      {error && <ErrorBlock message={error} onRetry={() => void load()} />}
      <div className="two-col sources-cols">
        <section className="panel">
          <header className="panel-head">
            <div><h3><ShieldCheck size={16} /> Marking definitions</h3><p>Traffic Light Protocol and data-marking definitions available on objects</p></div>
          </header>
          <div className="panel-body chip-wrap">
            {(data?.markings || []).map((m) => (
              <span className={`tlp-chip tlp-${m.definition.replace(/^TLP:/i, '').trim().toLowerCase()}`} key={m.id} title={m.definition_type || ''}>
                {m.definition}
              </span>
            ))}
            {!data?.markings.length && !loading && <span className="muted">No marking definitions found.</span>}
          </div>
        </section>
        <section className="panel">
          <header className="panel-head">
            <div><h3><Tags size={16} /> Labels</h3><p>{formatNumber(data?.labels.total || 0)} labels available for classification</p></div>
          </header>
          <div className="panel-body chip-wrap label-cloud">
            {(data?.labels.items || []).map((l) => (
               <span key={l.id} className="label-chip">{l.value}</span>
            ))}
            {!data?.labels.items.length && !loading && <span className="muted">No labels found.</span>}
          </div>
        </section>
      </div>
    </>
  );
}

function TrashView() {
  const [data, setData] = useState<DataTrashResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try { setData(await api.dataTrash()); }
    catch (err) { setError(err instanceof Error ? err.message : 'Failed to load trash'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <>
      {error && <ErrorBlock message={error} onRetry={() => void load()} />}
      <section className="panel">
        <div className="empty-state" style={{ padding: '56px 24px' }}>
          <Trash2 size={26} />
           <strong>Trash listing unavailable</strong>
          <span>{data?.note || 'No soft-deleted objects are present in this deployment.'}</span>
        </div>
      </section>
    </>
  );
}

export default function DataPage({ path }: Props) {
  const meta = DATA_META[path] || { title: 'Data', subtitle: 'Unified data layer' };

  return (
    <div className="page" key={path}>
      <PageHead title={meta.title} subtitle={meta.subtitle} />
      {path === '/data/relationships' && <RelationshipsView />}
      {path === '/data/import' && <ImportView />}
      {path === '/data/processing' && <ProcessingView />}
      {path === '/data/sharing' && <SharingView />}
      {path === '/data/restriction' && <RestrictionView />}
      {path === '/data/trash' && <TrashView />}
      {!['/data/relationships', '/data/import', '/data/processing', '/data/sharing', '/data/restriction', '/data/trash'].includes(path) && (
        <section className="panel"><div className="empty-state"><Database size={24} /><strong>Select a Data tab</strong><span>Use the Data section in the sidebar.</span></div></section>
      )}
    </div>
  );
}

export { LoadingBlock };
