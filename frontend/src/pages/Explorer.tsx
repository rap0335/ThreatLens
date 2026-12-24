import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Loader2, Search, X } from 'lucide-react';
import { api } from '../api';
import type { EntityItem, EntityResponse } from '../api';
import { explorerUrl, findEntityTab, formatDate, groupForTab, navigate, useLocation } from '../router';

interface Props {
  slug: string;
}

const META_LABELS: Record<string, string> = {
  published: 'Published',
  report_types: 'Report types',
  pattern_type: 'Pattern type',
  pattern: 'Pattern',
  score: 'Score',
  valid_from: 'Valid from',
  x_mitre_id: 'MITRE ID',
};

function currentSearch(): string {
  return new URLSearchParams(window.location.search).get('search') || '';
}

function currentSource(): string {
  return new URLSearchParams(window.location.search).get('source') || '';
}

export default function Explorer({ slug }: Props) {
  const location = useLocation();
  const [search, setSearch] = useState(currentSearch());
  const [sourceKey, setSourceKey] = useState(currentSource());
  const [data, setData] = useState<EntityResponse | null>(null);
  const [items, setItems] = useState<EntityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<EntityItem | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    setSearch(currentSearch());
    setSourceKey(currentSource());
    setData(null);
    setItems([]);
    setSelected(null);
  }, [slug, location]);

  const load = async (query: string, source: string) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const res = await api.entities(slug, { search: query, limit: 40, source: source || undefined });
      if (seq !== requestSeq.current) return;
      setData(res);
      setItems(res.items);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load entities');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = search.trim();
      const url = explorerUrl(slug, sourceKey, q);
      if (window.location.pathname + window.location.search !== url) {
        window.history.replaceState({}, '', url);
      }
      void load(q, sourceKey);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [slug, search, sourceKey]);

  const loadMore = async () => {
    if (!data?.next_cursor || loadingMore) return;
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const res = await api.entities(slug, {
        search: search.trim(), limit: 40, after: data.next_cursor, source: sourceKey || undefined,
      });
      if (seq !== requestSeq.current) return;
      setItems((prev) => [...prev, ...res.items]);
      setData((prev) => ({ ...res, items: [...(prev?.items || []), ...res.items] }));
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load more');
    } finally {
      setLoadingMore(false);
    }
  };

  const activeTab = findEntityTab(slug);
  const activeGroup = groupForTab(slug);
  const label = activeTab?.label || data?.label || data?.type || slug;
  const sourceName = data?.source?.name || '';
  const clearSource = () => {
    setSourceKey('');
    setData(null);
    setItems([]);
  };

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">{activeGroup?.name || 'Explorer'}</span>
          <h1>{label}</h1>
          <p>
            {sourceName
              ? `Live ${label.toLowerCase()} records associated with ${sourceName}`
              : activeTab
                ? `Live ${activeTab.type} records combined across all connected sources`
                : 'Searchable, combined entity view across all connected sources'}
          </p>
        </div>
        {data && <div className="result-total"><strong>{data.total.toLocaleString()}</strong> {label.toLowerCase()}</div>}
      </div>

      {activeGroup ? (
        <div className="tabs-row" role="tablist" aria-label={`${activeGroup.name} tabs`}>
          {activeGroup.items.map((tab) => (
            <button
              key={tab.slug}
              type="button"
              role="tab"
              aria-selected={tab.slug === slug}
              className={`tab-btn${tab.slug === slug ? ' active' : ''}`}
              onClick={() => navigate(explorerUrl(tab.slug, sourceKey || undefined))}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="tabs-row" role="tablist" aria-label="Entity type">
          {['reports', 'indicators', 'observables', 'malware', 'intrusion-sets', 'attack-patterns'].map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={s === slug}
              className={`tab-btn${s === slug ? ' active' : ''}`}
              onClick={() => navigate(explorerUrl(s, sourceKey || undefined))}
            >
              {findEntityTab(s)?.label || s}
            </button>
          ))}
        </div>
      )}

      {sourceKey && sourceName && (
        <div className="source-filter-bar" role="status">
          <span>Source filter: <strong>{sourceName}</strong> · showing {label.toLowerCase()} associated with this integration only</span>
          <button type="button" className="btn" onClick={clearSource}>
            <X size={13} /> Show all sources
          </button>
        </div>
      )}

      <div className="explorer-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={sourceName ? `Search ${label.toLowerCase()} from ${sourceName}…` : `Search ${label.toLowerCase()}…`}
            aria-label={`Search ${label}`}
          />
          {search && (
            <button className="icon-btn" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>
        <div className="toolbar-note">
          {loading ? <><Loader2 size={14} className="spin" /> Loading…</> : <>Showing {items.length.toLocaleString()} of {data?.total.toLocaleString() ?? 0}</>}
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <div><strong>Unable to load {label}</strong><p>{error}</p></div>
          <button className="btn" onClick={() => void load(search.trim(), sourceKey)}>Retry</button>
        </div>
      )}

      {data?.supported === false && (
        <div className="error-banner"><div><strong>Not available in this deployment</strong><p>This tab is listed for navigation parity but has no backend query yet. Zero does not mean there are no upstream records.</p></div></div>
      )}
      <div className="panel table-panel">
        <div className="panel-body no-pad">
          <table className="data-table">
            <thead>
              <tr>
                <th>{label}</th>
                <th>Source</th>
                <th>Original date</th>
                <th>Ingested</th>
                <th>Marking</th>
                <th>Labels</th>
                <th aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="clickable-row" onClick={() => setSelected(item)}>
                  <td>
                    <div className="cell-title">{item.title}</div>
                    {item.subtitle && <div className="cell-sub">{item.subtitle.slice(0, 150)}</div>}
                    <div className="cell-meta-row">
                      {item.meta.pattern_type ? <span className="meta-chip">{String(item.meta.pattern_type)}</span> : null}
                      {item.meta.score !== undefined && (
                        <span className="meta-chip">Score {String(item.meta.score)}</span>
                      )}
                      {item.meta.x_mitre_id ? <span className="meta-chip">{String(item.meta.x_mitre_id)}</span> : null}
                      {Array.isArray(item.meta.report_types) && (item.meta.report_types as string[]).slice(0, 2).map((rt) => (
                        <span className="meta-chip" key={rt}>{rt}</span>
                      ))}
                    </div>
                  </td>
                  <td><span className="source-tag">{item.source}</span></td>
                  <td className="nowrap">{formatDate(item.created)}</td>
                  <td className="nowrap muted">{formatDate(item.ingested_at)}</td>
                  <td>
                    <div className="chip-wrap">
                      {item.marking.slice(0, 2).map((m) => <span className={`tlp-chip tlp-${m.replace('TLP:', '').toLowerCase()}`} key={m}>{m}</span>)}
                    </div>
                  </td>
                  <td>
                    <div className="chip-wrap">
                      {item.labels.slice(0, 2).map((l) => <span className="label-chip" key={l}>{l}</span>)}
                      {item.labels.length > 2 && <span className="more-chip">+{item.labels.length - 2}</span>}
                      {!item.labels.length && <span className="muted">—</span>}
                    </div>
                  </td>
                  <td><ChevronRight size={16} className="row-chevron" /></td>
                </tr>
              ))}
              {!items.length && !loading && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      <Search size={22} />
                      <strong>No {label.toLowerCase()} found</strong>
                      <span>
                        {search
                          ? `No results match “${search}”${sourceName ? ` in ${sourceName}` : ''}. Try a different search.`
                           : data?.supported === false
                             ? 'This entity type is not currently queried by ThreatLens.'
                             : sourceName
                               ? `No ${label.toLowerCase()} are associated with ${sourceName} for this category.`
                               : `No ${label.toLowerCase()} are present in the current query results.`}
                      </span>
                    </div>
                  </td>
                </tr>
              )}
              {loading && !items.length && (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state"><Loader2 size={20} className="spin" /><span>Loading {label.toLowerCase()}…</span></div>
                  </td>
                </tr>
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

      {selected && (
        <div className="drawer-backdrop" onClick={() => setSelected(null)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Entity details">
            <header className="drawer-head">
              <div>
                <span className="eyebrow">{selected.entity_type}</span>
                <h2>{selected.title}</h2>
              </div>
              <button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close details"><X size={18} /></button>
            </header>
            <div className="drawer-body">
              {selected.subtitle && <p className="drawer-desc">{selected.subtitle}</p>}
              <dl className="detail-grid">
                <dt>Source</dt><dd><span className="source-tag">{selected.source}</span></dd>
                <dt>Original date</dt><dd>{formatDate(selected.created, true)}</dd>
                <dt>Ingested</dt><dd>{formatDate(selected.ingested_at, true)}</dd>
                <dt>Entity ID</dt><dd className="mono">{selected.id}</dd>
                <dt>Marking</dt><dd>{selected.marking.length ? selected.marking.join(', ') : '—'}</dd>
                <dt>Labels</dt><dd>{selected.labels.length ? selected.labels.join(', ') : '—'}</dd>
                {Object.entries(selected.meta).map(([k, v]) => {
                  const metaLabel = META_LABELS[k] || k.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
                  const isDate = k === 'published' || k === 'valid_from';
                  const text = Array.isArray(v) ? v.join(', ') : String(v);
                  return (
                    <div key={k} style={{ display: 'contents' }}>
                      <dt>{metaLabel}</dt>
                      <dd className={isDate ? '' : 'mono'}>{isDate ? formatDate(text, true) : text}</dd>
                    </div>
                  );
                })}
              </dl>
              {selected.subtitle && ['Report', 'Intrusion-Set', 'Malware', 'Attack-Pattern', 'Campaign', 'Tool'].includes(selected.entity_type) && (
                <div className="report-preview">
                  <h4>Description preview</h4>
                  <p>{selected.subtitle}</p>
                </div>
              )}
              {selected.entity_type === 'Report' && (
                <p className="muted" style={{ marginTop: 16 }}>
                  Relationship-based indicator and observable evidence is not yet available in this detail view.
                </p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
