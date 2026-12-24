import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Database, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { AiBrief, EntityResponse, OverviewData } from '../api';
import EChart from '../components/EChart';
import KpiCard from '../components/KpiCard';
import ChartCard from '../components/ChartCard';
import ThreatMap from '../components/ThreatMap';
import XPosts from '../components/XPosts';
import XMoreSources from '../components/XMoreSources';
import { areaOption, barOption, donutOption, heatmapOption, mapColor, roseOption } from '../charts';
import { formatDate, formatNumber, goExplorer, navigate } from '../router';

export default function Overview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [latest, setLatest] = useState<EntityResponse | null>(null);
  const [brief, setBrief] = useState<AiBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  const chartOptions = useMemo(() => {
    if (!data) return null;
    return {
      threats: barOption(data.threats, '#f59e0b', 'target relationships'),
      victims: barOption(data.victims, '#8b5cf6', 'targeted victims'),
      sectors: donutOption(data.sectors, 'targeted victims', 7),
      sources: donutOption(data.sources, 'reports', 6),
      malware: roseOption(data.malware, 'relationships'),
      timeline: areaOption(data.timeline),
      heatmap: heatmapOption(data.heatmap),
    };
  }, [data]);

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

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <h1>Command Center</h1>
          <p>Combined multi-source threat intelligence overview · every figure is clickable</p>
        </div>
        <div className="title-actions">
          <span className="updated-at">Updated {formatDate(data.generated_at, true)}</span>
          <button className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        {data.kpis.map((kpi) => (
          <KpiCard key={kpi.key} kpi={kpi} onClick={() => goExplorer(kpi.slug)} />
        ))}
      </div>

      <div className="source-strip panel">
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
      </div>

      <section className="coverage-panel panel" aria-label="Source object statistics">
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
      </section>

      <section className="coverage-panel panel" aria-label="Upstream public feeds">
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
      </section>

      <XPosts compact />
      <XMoreSources />

      <div className="chart-grid">
        <ChartCard title="Most Active Threats" subtitle="Threat actors, intrusion sets and campaigns by target relationships · click a bar to drill down" className="span-6">
          <EChart option={chartOptions.threats} height={330} onClick={clickBar('threats')} />
        </ChartCard>
        <ChartCard title="Most Targeted Victims" subtitle="Sectors, countries and victim identities by target relationships" className="span-6">
          <EChart option={chartOptions.victims} height={330} />
        </ChartCard>

        <ChartCard title="World Threat Map · Targeted Countries" subtitle={`${data.countries.length} countries across the unified data layer · graduated intensity map · click a country to open its location record`} className="span-12 map-card">
          <div className="map-layout">
            <div className="map-canvas">
              <ThreatMap countries={data.countries} height={440} onCountryClick={(name) => goExplorer('countries', name)} />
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
        </ChartCard>
        <ChartCard title="Most Targeted Sectors" subtitle="Share of targeted victims by sector · click a slice to drill down" className="span-3">
          <EChart option={chartOptions.sectors} height={390} onClick={(p) => {
            const name = (p as { name?: string })?.name;
            if (name && name !== 'Other') goExplorer('sectors', name);
          }} />
        </ChartCard>
        <ChartCard title="Reports by Author" subtitle="Report records by author; open Integrations for connector-wide coverage" className="span-3">
          <EChart option={chartOptions.sources} height={390} onClick={() => navigate('/sources')} />
        </ChartCard>

        <ChartCard title="Most Active Malware" subtitle="Malware families used by threat actors · click a slice" className="span-4">
          <EChart option={chartOptions.malware} height={340} onClick={clickBar('malware')} />
        </ChartCard>
        <ChartCard title="Report Activity Timeline" subtitle="Reports by original publication month · 12 most active months · click to open reports" className="span-4">
          <EChart option={chartOptions.timeline} height={340} onClick={() => goExplorer('reports')} />
        </ChartCard>
        <ChartCard title="Report Activity Heatmap" subtitle="Report publication volume by weekday and hour (UTC) · click a cell to open reports" className="span-4">
          <EChart option={chartOptions.heatmap} height={340} onClick={() => goExplorer('reports')} />
        </ChartCard>
      </div>

      <div className="two-col">
        <section className="panel">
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
        </section>

        <section className="panel ai-brief-panel">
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
        </section>
      </div>
    </div>
  );
}
