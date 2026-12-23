import { useEffect, useState } from 'react';
import { ArrowRight, ClipboardList, LayoutGrid, SearchCheck, Target, Users } from 'lucide-react';
import { api } from '../api';
import type { DashboardSummary, OverviewData } from '../api';
import { formatDate, formatNumber, goExplorer, navigate } from '../router';

export function InvestigationsPage() {
  const [dashboards, setDashboards] = useState<DashboardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api.dashboards().then(setDashboards).catch((err) => setError(err instanceof Error ? err.message : 'Failed to load investigations'));
  };
  useEffect(load, []);

  const totalWidgets = (dashboards || []).reduce((sum, d) => sum + d.widget_count, 0);

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Workspace</span>
          <h1>Investigations</h1>
          <p>Analyst workspaces built on live multi-source data · open a workspace to review its widgets</p>
        </div>
        <button className="btn primary" onClick={() => navigate('/dashboards')}><LayoutGrid size={14} /> Open dashboards</button>
      </div>

      <div className="stat-grid">
        <div className="stat-card panel"><span className="stat-icon blue"><ClipboardList size={18} /></span><div><span className="stat-label">Investigations</span><strong>{(dashboards || []).length}</strong><span className="stat-note">analyst workspaces &amp; dashboards</span></div></div>
        <div className="stat-card panel"><span className="stat-icon violet"><LayoutGrid size={18} /></span><div><span className="stat-label">Live widgets</span><strong>{totalWidgets}</strong><span className="stat-note">bound to server-side providers</span></div></div>
        <div className="stat-card panel"><span className="stat-icon amber"><Users size={18} /></span><div><span className="stat-label">Data mode</span><strong>Live</strong><span className="stat-note">every widget resolves to combined data</span></div></div>
      </div>

      {error && <div className="error-banner"><div><strong>Unable to load investigations</strong><p>{error}</p></div><button className="btn" onClick={load}>Retry</button></div>}

      <div className="integration-grid">
        {(dashboards || []).map((d) => (
          <article className="integration-card" key={d.id}>
            <div className="integration-card-top">
              <div>
                <span className="integration-kind">Investigation workspace</span>
                <h4>{d.name}</h4>
              </div>
              <span className="status-badge healthy">{d.widget_count} widget(s)</span>
            </div>
            <p className="integration-desc">{d.description || 'No description provided.'}</p>
            <div className="integration-meta"><span>Updated {formatDate(d.updated_at, true)}</span></div>
            <div className="integration-tabs">
              <button type="button" className="integration-tab" onClick={() => navigate(`/dashboards?id=${encodeURIComponent(d.id)}`)}>
                Open workspace <ArrowRight size={12} style={{ verticalAlign: -2 }} />
              </button>
            </div>
          </article>
        ))}
        {dashboards && !dashboards.length && (
          <section className="panel" style={{ gridColumn: '1 / -1' }}>
            <div className="empty-state"><ClipboardList size={24} /><strong>No investigations yet</strong><span>Create your first workspace from the Dashboards page.</span></div>
          </section>
        )}
      </div>
    </div>
  );
}

interface Requirement {
  rank: number;
  title: string;
  rationale: string;
  evidence: string;
  slug: string;
  search?: string;
}

export function PirPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api.overview().then(setData).catch((err) => setError(err instanceof Error ? err.message : 'Failed to load overview'));
  };
  useEffect(load, []);

  const requirements: Requirement[] = [];
  if (data) {
    const topThreat = data.threats[0];
    const topSector = data.sectors[0];
    const topCountry = data.countries[0];
    const topMalware = data.malware[0];
    const topVictim = data.victims[0];
    if (topThreat) {
      requirements.push({
        rank: requirements.length + 1,
        title: `Which activity is ${topThreat.name} conducting against monitored sectors?`,
        rationale: `${topThreat.name} leads current target relationships across connected reporting.`,
        evidence: `${formatNumber(topThreat.value)} target relationships`,
        slug: 'intrusion-sets', search: topThreat.name,
      });
    }
    if (topSector) {
      requirements.push({
        rank: requirements.length + 1,
        title: `What is the exposure of the ${topSector.name} sector to active ransomware?`,
        rationale: `${topSector.name} is the most targeted sector in the combined victim dataset.`,
        evidence: `${formatNumber(topSector.value)} targeted victims`,
        slug: 'sectors', search: topSector.name,
      });
    }
    if (topCountry) {
      requirements.push({
        rank: requirements.length + 1,
        title: `Which threat actors are targeting victims in ${topCountry.name}?`,
        rationale: `${topCountry.name} reports the highest number of targeted victims across all sources.`,
        evidence: `${formatNumber(topCountry.value)} targeted victims`,
        slug: 'reports', search: topCountry.name,
      });
    }
    if (topMalware) {
      requirements.push({
        rank: requirements.length + 1,
        title: `What infrastructure and observables are associated with ${topMalware.name}?`,
        rationale: `${topMalware.name} is the most referenced malware family in current reporting.`,
        evidence: `${formatNumber(topMalware.value)} relationships`,
        slug: 'malware', search: topMalware.name,
      });
    }
    if (topVictim) {
      requirements.push({
        rank: requirements.length + 1,
        title: `Are victims resembling ${topVictim.name} appearing in newly ingested reporting?`,
        rationale: `${topVictim.name} is the most frequently targeted victim identity in the current dataset.`,
        evidence: `${formatNumber(topVictim.value)} target references`,
        slug: 'reports', search: topVictim.name,
      });
    }
    const topSource = data.sources[0];
    if (topSource) {
      requirements.push({
        rank: requirements.length + 1,
        title: `What new intelligence is arriving from ${topSource.name}?`,
        rationale: `${topSource.name} is the largest report contributor in the unified data layer.`,
        evidence: `${formatNumber(topSource.value)} reports`,
        slug: 'reports', search: topSource.name,
      });
    }
  }

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Workspace</span>
          <h1>PIR</h1>
          <p>Priority Intelligence Requirements auto-derived from the live combined dataset · click any requirement to investigate</p>
        </div>
        <div className="title-actions">
          {data && <span className="updated-at">Updated {formatDate(data.generated_at, true)}</span>}
        </div>
      </div>

      {error && <div className="error-banner"><div><strong>Unable to load PIRs</strong><p>{error}</p></div><button className="btn" onClick={load}>Retry</button></div>}
      {!data && !error && <div className="skeleton panel-skeleton" style={{ height: 300 }} />}

      {data && (
        <>
          <div className="stat-grid">
            <div className="stat-card panel"><span className="stat-icon blue"><SearchCheck size={18} /></span><div><span className="stat-label">Active requirements</span><strong>{requirements.length}</strong><span className="stat-note">generated from live telemetry</span></div></div>
            <div className="stat-card panel"><span className="stat-icon violet"><Target size={18} /></span><div><span className="stat-label">Threats tracked</span><strong>{data.threats.length}</strong><span className="stat-note">actors, intrusion sets and campaigns</span></div></div>
            <div className="stat-card panel"><span className="stat-icon amber"><ClipboardList size={18} /></span><div><span className="stat-label">Reports in scope</span><strong>{formatNumber(data.report_total)}</strong><span className="stat-note">across {data.sources.length} report sources</span></div></div>
          </div>

          <div className="panel table-panel">
            <div className="panel-body no-pad">
              <table className="data-table">
                <thead><tr><th>#</th><th>Priority intelligence requirement</th><th>Rationale</th><th>Evidence</th><th aria-label="Investigate" /></tr></thead>
                <tbody>
                  {requirements.map((r) => (
                    <tr key={r.rank} className="clickable-row" onClick={() => goExplorer(r.slug, r.search)}>
                      <td><span className="meta-chip">PIR-{String(r.rank).padStart(2, '0')}</span></td>
                      <td><div className="cell-title" style={{ whiteSpace: 'normal' }}>{r.title}</div></td>
                      <td><div className="cell-sub" style={{ whiteSpace: 'normal' }}>{r.rationale}</div></td>
                      <td className="nowrap"><span className="source-tag">{r.evidence}</span></td>
                      <td><ArrowRight size={15} className="row-chevron" /></td>
                    </tr>
                  ))}
                  {!requirements.length && <tr><td colSpan={5} className="empty-cell">No live data yet to derive requirements.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <section className="panel">
            <header className="panel-head"><div><h3><Target size={16} /> How PIRs stay current</h3><p>Requirements are recalculated from the same server-side aggregation that powers Command Center, Explorer and custom dashboards</p></div></header>
            <div className="panel-body">
              <ol className="flow-list">
                <li><span className="flow-num">1</span><div><strong>Live ranking</strong><p>Top threats, sectors, countries, malware and sources are ranked from the combined multi-source dataset on every refresh.</p></div></li>
                <li><span className="flow-num">2</span><div><strong>Evidence links</strong><p>Each requirement opens the Explorer pre-filtered to the matching evidence so analysts can validate the priority immediately.</p></div></li>
              </ol>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
