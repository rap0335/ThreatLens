import { useEffect, useState } from 'react';
import {
  Bot,
  Bug,
  Crosshair,
  Database,
  Eye,
  FileText,
  Fingerprint,
  LayoutDashboard,
  LayoutGrid,
  Radar,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import Overview from './pages/Overview';
import Explorer from './pages/Explorer';
import Dashboards from './pages/Dashboards';
import Sources from './pages/Sources';
import Assistant from './pages/Assistant';
import { EXPLORER_TABS, navigate, useLocation } from './router';

const EXPLORER_ICONS: Record<string, typeof FileText> = {
  reports: FileText,
  indicators: Fingerprint,
  observables: Eye,
  malware: Bug,
  'intrusion-sets': Users,
  'attack-patterns': Crosshair,
};

function BrandMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="tl-brand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#111c34" />
      <path d="M32 9l18 7v15c0 12-7.7 20.8-18 24-10.3-3.2-18-12-18-24V16z" fill="none" stroke="url(#tl-brand)" strokeWidth="3.5" />
      <circle cx="32" cy="31" r="4" fill="#22d3ee" />
      <path d="M22 31a10 10 0 0120 0M17 31a15 15 0 0130 0" fill="none" stroke="url(#tl-brand)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const loc = useLocation();
  const path = loc.split('?')[0] || '/';
  const [online, setOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    api.health()
      .then((h) => { if (mounted) setOnline(h.status === 'ok'); })
      .catch(() => { if (mounted) setOnline(false); });
    return () => { mounted = false; };
  }, [path]);

  const isActive = (prefix: string) => (prefix === '/' ? path === '/' || path === '' : path === prefix || path.startsWith(`${prefix}/`));
  const isDash = isActive('/dashboards');
  const isSources = isActive('/sources');
  const isAssistant = isActive('/assistant');
  const explorerSlug = path.startsWith('/explorer/') ? path.slice('/explorer/'.length).split('/')[0] : null;

  let page;
  if (path === '/' || path === '') page = <Overview />;
  else if (path.startsWith('/explorer')) page = <Explorer key={explorerSlug || 'reports'} slug={explorerSlug || 'reports'} />;
  else if (path.startsWith('/dashboards')) page = <Dashboards />;
  else if (path.startsWith('/sources')) page = <Sources />;
  else if (path.startsWith('/assistant')) page = <Assistant />;
  else page = <Overview />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
          <BrandMark />
          <span className="brand-text">
            <strong>ThreatLens</strong>
            <small>CTI Command</small>
          </span>
        </a>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section">Workspace</div>
          <button className={`nav-item${isActive('/') ? ' active' : ''}`} onClick={() => navigate('/')}>
            <LayoutDashboard size={17} /> <span>Command Center</span>
          </button>
          <button className={`nav-item${isDash ? ' active' : ''}`} onClick={() => navigate('/dashboards')}>
            <LayoutGrid size={17} /> <span>Dashboards</span>
          </button>
          <button className={`nav-item${isSources ? ' active' : ''}`} onClick={() => navigate('/sources')}>
            <Database size={17} /> <span>Sources</span>
          </button>
          <button className={`nav-item${isAssistant ? ' active' : ''}`} onClick={() => navigate('/assistant')}>
            <Bot size={17} /> <span>Assistant</span>
            <span className="nav-badge">local</span>
          </button>

          <div className="nav-section">Explorer</div>
          {EXPLORER_TABS.map((tab) => {
            const Icon = EXPLORER_ICONS[tab.slug] || FileText;
            return (
              <button
                key={tab.slug}
                className={`nav-item sub${explorerSlug === tab.slug ? ' active' : ''}`}
                onClick={() => navigate(`/explorer/${tab.slug}`)}
              >
                <Icon size={16} /> <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className={`core-status ${online === false ? 'offline' : ''}`}>
            {online === false ? <WifiOff size={14} /> : <Wifi size={14} />}
            <div>
              <strong>{online === false ? 'Data core unreachable' : 'Data core connected'}</strong>
              <span>ThreatLens Control API</span>
            </div>
          </div>
          <div className="sidebar-version">v0.1 · clean-room MVP</div>
        </div>
      </aside>

      <main className="main-content">{page}</main>
    </div>
  );
}
