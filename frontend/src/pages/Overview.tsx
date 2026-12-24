import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Database, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { AiBrief, EntityResponse, GridLayoutItem, OverviewData } from '../api';
import EChart from '../components/EChart';
import KpiCard from '../components/KpiCard';
import ChartCard from '../components/ChartCard';
import ThreatMap from '../components/ThreatMap';
import WidgetGrid from '../components/WidgetGrid';
import XPosts from '../components/XPosts';
import XMoreSources from '../components/XMoreSources';
import { areaOption, barOption, donutOption, heatmapOption, mapColor, roseOption } from '../charts';
import { formatDate, formatNumber, goExplorer, navigate } from '../router';
import { useTheme } from '../theme';

const DEFAULT_LAYOUT: GridLayoutItem[] = [
  { id: 'kpi-0', x: 0, y: 0, w: 2, h: 3 },
  { id: 'kpi-1', x: 2, y: 0, w: 2, h: 3 },
  { id: 'kpi-2', x: 4, y: 0, w: 2, h: 3 },
  { id: 'kpi-3', x: 6, y: 0, w: 2, h: 3 },
  { id: 'kpi-4', x: 8, y: 0, w: 2, h: 3 },
  { id: 'kpi-5', x: 10, y: 0, w: 2, h: 3 },
  { id: 'source-strip', x: 0, y: 3, w: 12, h: 2 },
  { id: 'source-objects', x: 0, y: 5, w: 12, h: 6 },
  { id: 'feed-snapshots', x: 0, y: 11, w: 12, h: 4 },
  { id: 'x-feed', x: 0, y: 15, w: 7, h: 10 },
  { id: 'x-more', x: 7, y: 15, w: 5, h: 10 },
  { id: 'chart-threats', x: 0, y: 25, w: 6, h: 9 },
  { id: 'chart-victims', x: 6, y: 25, w: 6, h: 9 },
  { id: 'chart-map', x: 0, y: 34, w: 12, h: 13 },
  { id: 'chart-sectors', x: 0, y: 47, w: 4, h: 11 },
  { id: 'chart-sources', x: 4, y: 47, w: 4, h: 11 },
  { id: 'chart-malware', x: 8, y: 47, w: 4, h: 11 },
  { id: 'chart-timeline', x: 0, y: 58, w: 6, h: 10 },
  { id: 'chart-heatmap', x: 6, y: 58, w: 6, h: 10 },
  { id: 'latest-reports', x: 0, y: 68, w: 8, h: 10 },
  { id: 'ai-brief', x: 8, y: 68, w: 4, h: 10 },
];

const LAYOUT_CONSTRAINTS: Record<string, { minW?: number; minH?: number }> = {
  'kpi-0': { minW: 2, minH: 3 }, 'kpi-1': { minW: 2, minH: 3 },
  'kpi-2': { minW: 2, minH: 3 }, 'kpi-3': { minW: 2, minH: 3 },
  'kpi-4': { minW: 2, minH: 3 }, 'kpi-5': { minW: 2, minH: 3 },
  'source-strip': { minW: 4, minH: 2 },
  'source-objects': { minW: 4, minH: 3 },
  'feed-snapshots': { minW: 4, minH: 3 },
  'x-feed': { minW: 4, minH: 6 },
  'x-more': { minW: 3, minH: 6 },
  'chart-threats': { minW: 4, minH: 7 },
  'chart-victims': { minW: 4, minH: 7 },
  'chart-map': { minW: 6, minH: 9 },
  'chart-sectors': { minW: 4, minH: 8 },
  'chart-sources': { minW: 4, minH: 8 },
  'chart-malware': { minW: 4, minH: 8 },
  'chart-timeline': { minW: 4, minH: 7 },
  'chart-heatmap': { minW: 4, minH: 7 },
  'latest-reports': { minW: 5, minH: 7 },
  'ai-brief': { minW: 3, minH: 6 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function overlaps(a: GridLayoutItem, b: GridLayoutItem): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function normalizeStoredLayout(stored: GridLayoutItem[]): GridLayoutItem[] {
  const byId = new Map(stored.map((item) => [item.id, item]));
  const placed: GridLayoutItem[] = [];
  for (const fallback of DEFAULT_LAYOUT) {
    const raw = byId.get(fallback.id);
    const limits = LAYOUT_CONSTRAINTS[fallback.id] || {};
    let candidate: GridLayoutItem = { ...fallback };
    if (raw) {
      const w = clamp(Math.round(raw.w ?? fallback.w), limits.minW ?? 1, 12);
      const h = clamp(Math.round(raw.h ?? fallback.h), limits.minH ?? 1, 80);
      const x = clamp(Math.round(raw.x ?? fallback.x), 0, 12 - w);
      const y = Math.max(0, Math.round(raw.y ?? fallback.y));
      candidate = { id: fallback.id, x, y, w, h };
    }
    let guard = 0;
    while (placed.some((item) => overlaps(item, candidate)) && guard < 2000) {
      candidate = { ...candidate, y: candidate.y + 1 };
      guard += 1;
    }
    placed.push(candidate);
  }
  return placed;
}

export default function Overview() {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const [data, setData] = useState<OverviewData | null>(null);
  const [latest, setLatest] = useState<EntityResponse | null>(null);
  const [brief, setBrief] = useState<AiBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState<GridLayoutItem[]>(DEFAULT_LAYOUT);
  const [layoutState, setLayoutState] = useState<'saving' | 'saved' | 'error' | null>(null);
  const layoutTimer = useRef<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overview, reports] = await Promise.all([
        api.overview(),
        api.entities('reports', { limit: 8 }),
      ]);
      setData(overview);
      setLatest(reports);
      api.aiBrief().then(setBrief).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    let active = true;
    api.overviewLayout()
      .then((result) => {
        if (active && result.layout?.length) setLayout(normalizeStoredLayout(result.layout));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const saveLayout = useCallback((next: GridLayoutItem[]) => {
    setLayout(next);
    setLayoutState('saving');
    api.saveOverviewLayout(next)
      .then(() => {
        setLayoutState('saved');
        if (layoutTimer.current) window.clearTimeout(layoutTimer.current);
        layoutTimer.current = window.setTimeout(() => setLayoutState(null), 2400);
      })
      .catch(() => setLayoutState('error'));
  }, []);

  const chartOptions = useMemo(() => {
    if (!data) return null;
    return {
      threats: barOption(data.threats, '#f59e0b', 'target relationships', dark),
      victims: barOption(data.victims, '#8b5cf6', 'targeted victims', dark),
      sectors: donutOption(data.sectors, 'targeted victims', 7, dark),
      sources: donutOption(data.sources, 'reports', 6, dark),
      malware: roseOption(data.malware, 'relationships', dark),
      timeline: areaOption(data.timeline, dark),
      heatmap: heatmapOption(data.heatmap, dark),
    };
  }, [data, dark]);

  if (loading && !data) {
    return (
      <div className="page">
        <div className="page-title-row">
          <div>
            <h1>Command Center</h1>
            <p>Combined multi-source threat intelligence overview</p>
          </div>
        </div>
        <div className="loading-grid">
          {Array.from({ length: 6 }).map((_, i) => <div className="skeleton kpi-skeleton" key={i} />)}
        </div>
        <div className="loading-panels">
          <div className="skeleton panel-skeleton" />
          <div className="skeleton panel-skeleton" />
        </div>
      </div>
    );
  }

  if (error || !data || !chartOptions) {
    return (
      <div className="page">
        <div className="error-banner">
          <div>
            <strong>Unable to load combined data</strong>
            <p>{error || 'Unknown error'}</p>
          </div>
          <button className="btn" onClick={() => void load()}>Retry</button>
        </div>
      </div>
    );
  }

  const clickBar = (kind: 'threats' | 'victims' | 'malware') => (params: unknown) => {
    const p = params as { name?: string };
    if (!p?.name) return;
    if (kind === 'threats') goExplorer('intrusion-sets', p.name);
    else if (kind === 'malware') goExplorer('malware', p.name);
    else goExplorer('reports', p.name);
  };

  const sourceCoverage = data.source_coverage || [];
  const feedMetrics = data.feed_metrics || [];
  const maxSource = Math.max(1, ...sourceCoverage.map((s) => s.value));
  const maxCountry = Math.max(1, ...data.countries.map((c) => c.value));
  const topCountries = data.countries.slice(0, 10);
  const formatObjectType = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const renderWidget = (id: string) => {
    if (id.startsWith('kpi-')) {
      const kpi = data.kpis[Number(id.slice(4))];
      if (!kpi) return <div className="empty-cell">KPI unavailable</div>;
      return <KpiCard kpi={kpi} onClick={() => goExplorer(kpi.slug)} />;
    }
    if (id === 'source-strip') {
      return <div className="source-strip panel">
        <div className="source-strip-head">
          <span className="source-strip-title"><Database size={15} /> Unified source coverage</span>
          <button className="link-btn" onClick={() => navigate('/sources')}>Manage sources <ChevronRight size={13} /></button>
        </div>
        <div className="source-strip-body">
          {sourceCoverage.map((s) => (
            <div className="source-chip" key={s.name} title={`${s.name}: ${formatNumber(s.value)} ${s.unit}`}>
              <span className={`source-dot ${s.active ? 'live' : 'idle'}`} />
              <span className="source-name">{s.name}</span>
              <span className="source-count">{formatNumber(s.value)}</span>
            </div>
          ))}
          <div className="source-strip-bars">
            {sourceCoverage.slice(0, 6).map((s, i) => (
              <span
                key={s.name}
                className={`mini-source-bar c${i}`}
                style={{ width: `${Math.max(6, (s.value / maxSource) * 100)}%` }}
                title={`${s.name}: ${s.value.toLocaleString()} ${s.unit}`}
              />
            ))}
          </div>
        </div>
      </div>;
    }
    if (id === 'source-objects') {
      return <section className="coverage-panel panel" aria-label="Source object statistics">
        <div className="coverage-panel-head">
          <div>
            <span className="source-strip-title"><Database size={15} /> Source object statistics</span>
            <p>Available imported records and reference objects by source; categories can overlap</p>
          </div>
        </div>
        <div className="coverage-grid">
          {sourceCoverage.map((source) => (
            <button
              key={source.name}
              type="button"
              className="coverage-card"
              onClick={() => navigate('/sources')}
              title={`Open ${source.name} integration details`}
            >
              <span className={`source-dot ${source.active ? 'live' : 'idle'}`} />
              <span className="coverage-card-name">{source.name}</span>
              <strong>{formatNumber(source.total_records ?? source.value)}</strong>
              <span className="coverage-card-unit">{source.unit}</span>
              <span className="coverage-object-list">
                {Object.entries(source.object_totals || {}).filter(([, value]) => value > 0).slice(0, 4).map(([key, value]) => (
                  <span key={key}>{formatNumber(value)} {formatObjectType(key)}</span>
                ))}
                {!Object.values(source.object_totals || {}).some((value) => value > 0) && <span>No imported objects</span>}
              </span>
            </button>
          ))}
        </div>
      </section>;
    }
    if (id === 'feed-snapshots') {
      return <section className="coverage-panel panel" aria-label="Upstream public feeds">
        <div className="coverage-panel-head">
          <div>
            <span className="source-strip-title"><Database size={15} /> Upstream feed snapshots · not imported</span>
            <p>Public source-file counts only. These are not included in the CTI KPI totals or source object totals.</p>
          </div>
        </div>
        <div className="coverage-grid">
          {feedMetrics.map((feed) => (
            <button key={feed.name} className="coverage-card" type="button" onClick={() => navigate('/sources')}>
              <span className="source-dot idle" />
              <span className="coverage-card-name">{feed.name}</span>
              <strong>{formatNumber(feed.value)}</strong>
              <span className="coverage-card-unit">{feed.unit} · {feed.status.replace(/_/g, ' ')}</span>
            </button>
          ))}
        </div>
      </section>;
    }
    if (id === 'x-feed') return <XPosts compact />;
    if (id === 'x-more') return <XMoreSources />;
    if (id === 'chart-threats') {
      return <ChartCard title="Most Active Threats" subtitle="Threat actors, intrusion sets and campaigns by target relationships · click a bar to drill down" className="span-12">
        <EChart option={chartOptions.threats} height="100%" onClick={clickBar('threats')} />
      </ChartCard>;
    }
    if (id === 'chart-victims') {
      return <ChartCard title="Most Targeted Victims" subtitle="Sectors, countries and victim identities by target relationships" className="span-12">
        <EChart option={chartOptions.victims} height="100%" />
      </ChartCard>;
    }
    if (id === 'chart-map') {
      return <ChartCard title="World Threat Map · Targeted Countries" subtitle={`${data.countries.length} countries across the unified data layer · graduated intensity map · click a country to open its location record`} className="span-12 map-card">
        <div className="map-layout">
          <div className="map-canvas">
            <ThreatMap countries={data.countries} height="100%" onCountryClick={(name) => goExplorer('countries', name)} />
          </div>
          <div className="map-rank-wrap" aria-label="Top targeted countries">
            <div className="map-rank-head">
              <span>Top targeted countries</span>
              <span className="map-rank-key"><em style={{ background: '#fff59d' }} /> low <em style={{ background: '#fb8c00' }} /> med <em style={{ background: '#b71c1c' }} /> high</span>
            </div>
            <ol className="map-rank">
              {topCountries.map((c, i) => (
                <li key={c.name}>
                  <button
                    type="button"
                    className="map-rank-row"
                    title={`${c.name}: ${c.value.toLocaleString()} targeted victims — open country record`}
                    onClick={() => goExplorer('countries', c.name)}
                  >
                    <span className="map-rank-num">{i + 1}</span>
                    <span className="map-rank-name">{c.name}</span>
                    <span className="map-rank-bar">
                      <span style={{ width: `${Math.max(5, (c.value / maxCountry) * 100)}%`, background: mapColor(c.value, maxCountry) }} />
                    </span>
                    <span className="map-rank-val">{c.value.toLocaleString()}</span>
                  </button>
                </li>
              ))}
              {!topCountries.length && <li className="map-rank-empty">No country targeting data yet.</li>}
            </ol>
            <button className="link-btn map-rank-more" onClick={() => goExplorer('countries')}>
              Browse all countries <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </ChartCard>;
    }
    if (id === 'chart-sectors') {
      return <ChartCard title="Most Targeted Sectors" subtitle="Share of targeted victims by sector · click a slice to drill down" className="span-12">
        <EChart option={chartOptions.sectors} height="100%" onClick={(p) => {
          const name = (p as { name?: string })?.name;
          if (name && name !== 'Other') goExplorer('sectors', name);
        }} />
      </ChartCard>;
    }
    if (id === 'chart-sources') {
      return <ChartCard title="Reports by Author" subtitle="Report records by author; open Integrations for connector-wide coverage" className="span-12">
        <EChart option={chartOptions.sources} height="100%" onClick={() => navigate('/sources')} />
      </ChartCard>;
    }
    if (id === 'chart-malware') {
      return <ChartCard title="Most Active Malware" subtitle="Malware families used by threat actors · click a slice" className="span-12">
        <EChart option={chartOptions.malware} height="100%" onClick={clickBar('malware')} />
      </ChartCard>;
    }
    if (id === 'chart-timeline') {
      return <ChartCard title="Report Activity Timeline" subtitle="Reports by original publication month · 12 most active months · click to open reports" className="span-12">
        <EChart option={chartOptions.timeline} height="100%" onClick={() => goExplorer('reports')} />
      </ChartCard>;
    }
    if (id === 'chart-heatmap') {
      return <ChartCard title="Report Activity Heatmap" subtitle="Report publication volume by weekday and hour (UTC) · click a cell to open reports" className="span-12">
        <EChart option={chartOptions.heatmap} height="100%" onClick={() => goExplorer('reports')} />
      </ChartCard>;
    }
    if (id === 'latest-reports') {
      return <section className="panel latest-reports-widget">
        <header className="panel-head">
          <div>
            <h3>Latest Multi-Source Reports</h3>
            <p>Newest reports ingested across all connected sources</p>
          </div>
          <button className="link-btn" onClick={() => goExplorer('reports')}>View all reports <ChevronRight size={13} /></button>
        </header>
        <div className="panel-body no-pad">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Report</th>
                <th>Source</th>
                <th>Original date</th>
                <th>Ingested</th>
              </tr>
            </thead>
            <tbody>
              {(latest?.items || []).map((item) => (
                <tr key={item.id} className="clickable-row" onClick={() => goExplorer('reports', item.title)}>
                  <td>
                    <div className="cell-title">{item.title}</div>
                    {item.subtitle && <div className="cell-sub">{item.subtitle.slice(0, 110)}</div>}
                  </td>
                  <td><span className="source-tag">{item.source}</span></td>
                  <td className="nowrap">{formatDate(item.created)}</td>
                  <td className="nowrap muted">{formatDate(item.ingested_at)}</td>
                </tr>
              ))}
              {!latest?.items.length && (
                <tr><td colSpan={4} className="empty-cell">No reports ingested yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>;
    }
    if (id === 'ai-brief') {
      return <section className="panel ai-brief-panel widget-fill-panel">
        <header className="panel-head">
          <div>
            <h3><Sparkles size={16} /> Local Data Brief</h3>
            <p>Offline, deterministic summary · no external AI calls</p>
          </div>
          <button className="link-btn" onClick={() => navigate('/assistant')}>Open Assistant <ChevronRight size={13} /></button>
        </header>
        <div className="panel-body">
          {brief ? (
            <>
              <p className="brief-lead">{brief.paragraphs[0]}</p>
              <p className="brief-secondary">{brief.paragraphs[1]}</p>
              <ul className="brief-list">
                {brief.bullets.slice(0, 4).map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            </>
          ) : (
            <div className="muted">Generating local brief…</div>
          )}
        </div>
      </section>;
    }
    return null;
  };

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <h1>Command Center</h1>
          <p>Combined multi-source threat intelligence overview · drag a widget header or grip to reposition, resize from any edge or corner</p>
        </div>
        <div className="title-actions">
          {layoutState === 'saving' && <span className="layout-save-state"><Loader2 size={13} className="spin" /> Saving layout…</span>}
          {layoutState === 'saved' && <span className="layout-save-state saved"><Check size={13} /> Layout saved</span>}
          {layoutState === 'error' && <span className="layout-save-state error">Layout not saved</span>}
          <span className="updated-at">Updated {formatDate(data.generated_at, true)}</span>
          <button className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <WidgetGrid
        items={layout}
        onChange={saveLayout}
        renderItem={renderWidget}
        constraints={LAYOUT_CONSTRAINTS}
        className="overview-grid"
      />
    </div>
  );
}
