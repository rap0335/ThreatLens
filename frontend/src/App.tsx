import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  LayoutGrid,
  CircleUserRound,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  SearchCheck,
  Settings2,
  ShieldAlert,
  Target,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, type AccountProfile } from './api';
import Overview from './pages/Overview';
import Explorer from './pages/Explorer';
import Dashboards from './pages/Dashboards';
import Sources from './pages/Sources';
import Assistant from './pages/Assistant';
import DataPage from './pages/DataPage';
import SettingsPage from './pages/SettingsPage';
import Profile from './pages/Profile';
import XPosts from './components/XPosts';
import { InvestigationsPage, PirPage } from './pages/WorkspacePages';
import { ENTITY_GROUPS, findEntityTab, navigate, useLocation } from './router';
import { useTheme } from './theme';

const GROUP_ICONS: Record<string, typeof FolderKanban> = {
  Analyses: BarChart3,
  Cases: FolderKanban,
  Events: ShieldAlert,
  Observations: Target,
  Threats: Target,
  Arsenal: Boxes,
  Techniques: Target,
  Entities: Boxes,
  Locations: Target,
  Data: Boxes,
  Settings: Settings2,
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

const DATA_LINKS = [
  { slug: 'entities', label: 'Entities', path: '/explorer/all-entities' },
  { slug: 'relationships', label: 'Relationships', path: '/data/relationships' },
  { slug: 'import', label: 'Import', path: '/data/import' },
  { slug: 'processing', label: 'Processing', path: '/data/processing' },
  { slug: 'sharing', label: 'Data sharing', path: '/data/sharing' },
  { slug: 'restriction', label: 'Restriction', path: '/data/restriction' },
  { slug: 'trash', label: 'Trash', path: '/data/trash' },
];

const SETTINGS_LINKS = [
  { slug: 'parameters', label: 'Parameters', path: '/settings/parameters' },
  { slug: 'security', label: 'Security', path: '/settings/security' },
  { slug: 'customization', label: 'Customization', path: '/settings/customization' },
  { slug: 'taxonomies', label: 'Taxonomies', path: '/settings/taxonomies' },
  { slug: 'activity', label: 'Activity', path: '/settings/activity' },
  { slug: 'file-indexing', label: 'File indexing', path: '/settings/file-indexing' },
];

export default function App({ username, onLogout, onPasswordChanged }: {
  username: string;
  onLogout: () => Promise<void>;
  onPasswordChanged: () => void;
}) {
  const { setPreference } = useTheme();
  const loc = useLocation();
  const path = loc.split('?')[0] || '/';
  const [online, setOnline] = useState<boolean | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let active = true;
    api.profile().then(value => {
      if (!active) return;
      setProfile(value);
      if (value.theme) setPreference(value.theme);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [setPreference]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('threatlens-sidebar-collapsed') === 'true'; }
    catch { return false; }
  });

  useEffect(() => {
    try { localStorage.setItem('threatlens-sidebar-collapsed', String(sidebarCollapsed)); }
    catch { /* Storage is optional. */ }
  }, [sidebarCollapsed]);

  useEffect(() => { setProfileOpen(false); }, [loc]);
  useEffect(() => {
    if (!profileOpen) return;
    const outside = (event: Event) => {
      if (!account.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setProfileOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', close);
    };
  }, [profileOpen]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setProfileError('');
    try { await onLogout(); }
    catch { setSigningOut(false); setProfileError('Could not log out. Check your connection and retry.'); }
  }

  useEffect(() => {
    let mounted = true;
    api.health()
      .then((h) => { if (mounted) setOnline(h.status === 'ok'); })
      .catch(() => { if (mounted) setOnline(false); });
    return () => { mounted = false; };
  }, [path]);

  const isActive = (prefix: string) => (prefix === '/' ? path === '/' || path === '' : path === prefix || path.startsWith(`${prefix}/`));
  const isDash = isActive('/dashboards');
  const isSources = isActive('/sources') || isActive('/integrations');
  const isAssistant = isActive('/assistant');
  const isPir = isActive('/pir');
  const isInvestigations = isActive('/investigations');
  const explorerSlug = path.startsWith('/explorer/') ? decodeURIComponent(path.slice('/explorer/'.length).split('/')[0]) : null;

  // Auto-open the analytical group that owns the current explorer tab.
  useEffect(() => {
    if (!explorerSlug) return;
    const group = ENTITY_GROUPS.find((g) => g.items.some((t) => t.slug === explorerSlug));
    if (group) setOpenGroups((prev) => (prev[group.key] ? prev : { ...prev, [group.key]: true }));
  }, [explorerSlug]);

  // Keep the Data / Settings groups open while browsing their sub-routes.
  useEffect(() => {
    if (path.startsWith('/data/')) setOpenGroups((prev) => ({ ...prev, data: true }));
    if (path.startsWith('/settings/')) setOpenGroups((prev) => ({ ...prev, settings: true }));
  }, [path]);

  const toggleGroup = (key: string) => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  let page;
  if (path === '/' || path === '') page = <Overview />;
  else if (path.startsWith('/explorer')) page = <Explorer key={explorerSlug || 'reports'} slug={explorerSlug || 'reports'} />;
  else if (path.startsWith('/dashboards')) page = <Dashboards />;
  else if (path.startsWith('/investigations')) page = <InvestigationsPage />;
  else if (path.startsWith('/pir')) page = <PirPage />;
  else if (path.startsWith('/sources/x/')) page = <div className="page"><XPosts account={path.split('/')[3] || 'DarkWebInformer'} /></div>;
  else if (path.startsWith('/sources') || path.startsWith('/integrations')) page = <Sources />;
  else if (path.startsWith('/data/')) page = <DataPage path={path} />;
  else if (path.startsWith('/settings/')) page = <SettingsPage path={path} />;
  else if (path.startsWith('/assistant')) page = <Assistant />;
  else if (path === '/profile') page = profile
    ? <Profile username={username} profile={profile} onUpdate={changes =>
        setProfile(current => current && ({ ...current, ...changes }))} onPasswordChanged={onPasswordChanged} />
    : loadError ? <div role="alert">Unable to load profile. <button className="btn" onClick={() => location.reload()}>Retry</button></div>
    : <p>Loading profile…</p>;
  else page = <Overview />;

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-top">
          <a className="brand" href="/" aria-label="ThreatLens Command Center"
            onClick={(e) => { e.preventDefault(); navigate('/'); }}>
            <BrandMark />
            <span className="brand-text">
              <strong>ThreatLens</strong>
              <small>CTI Command</small>
            </span>
          </a>
          <button type="button" className="sidebar-toggle"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed((current) => !current)}>
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section">Workspace</div>
          <button className={`nav-item${isActive('/') ? ' active' : ''}`} onClick={() => navigate('/')}>
            <LayoutDashboard size={17} /> <span>Command Center</span>
          </button>
          <button className={`nav-item${isDash ? ' active' : ''}`} onClick={() => navigate('/dashboards')}>
            <LayoutGrid size={17} /> <span>Dashboards</span>
          </button>
          <button className={`nav-item${isInvestigations ? ' active' : ''}`} onClick={() => navigate('/investigations')}>
            <ClipboardList size={17} /> <span>Investigations</span>
          </button>
          <button className={`nav-item${isPir ? ' active' : ''}`} onClick={() => navigate('/pir')}>
            <SearchCheck size={17} /> <span>PIR</span>
          </button>

          {ENTITY_GROUPS.filter((g) => ['Analyses', 'Cases', 'Events', 'Observations', 'Threats', 'Arsenal', 'Techniques', 'Entities', 'Locations'].includes(g.name)).map((group) => {
            const Icon = GROUP_ICONS[group.name] || FolderKanban;
            const open = !!openGroups[group.key];
            return (
              <div className="nav-group" key={group.key}>
                <button
                  className={`nav-item nav-group-head${open ? ' open' : ''}`}
                  aria-expanded={open}
                  onClick={() => toggleGroup(group.key)}
                >
                  <Icon size={17} /> <span>{group.name}</span>
                  <span className="nav-group-count">{group.items.length}</span>
                  {open ? <ChevronDown size={14} className="nav-caret" /> : <ChevronRight size={14} className="nav-caret" />}
                </button>
                {open && (
                  <div className="nav-group-items" role="group" aria-label={group.name}>
                    {group.items.map((tab) => (
                      <button
                        key={tab.slug}
                        className={`nav-item sub${explorerSlug === tab.slug ? ' active' : ''}`}
                        onClick={() => navigate(`/explorer/${tab.slug}`)}
                      >
                        <span className="nav-dot" /> <span>{tab.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <div className="nav-section">Platform</div>
          <button className={`nav-item${isSources ? ' active' : ''}`} onClick={() => navigate('/integrations')}>
            <Plug size={17} /> <span>Integrations</span>
          </button>

          <div className="nav-group">
            <button
              className={`nav-item nav-group-head${openGroups.data ? ' open' : ''}`}
              aria-expanded={!!openGroups.data}
              onClick={() => toggleGroup('data')}
            >
              <Boxes size={17} /> <span>Data</span>
              <span className="nav-group-count">{DATA_LINKS.length}</span>
              {openGroups.data ? <ChevronDown size={14} className="nav-caret" /> : <ChevronRight size={14} className="nav-caret" />}
            </button>
            {openGroups.data && (
              <div className="nav-group-items" role="group" aria-label="Data">
                {DATA_LINKS.map((item) => (
                  <button
                    key={item.slug}
                    className={`nav-item sub${path === item.path ? ' active' : ''}`}
                    onClick={() => navigate(item.path)}
                  >
                    <span className="nav-dot" /> <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="nav-group">
            <button
              className={`nav-item nav-group-head${openGroups.settings ? ' open' : ''}`}
              aria-expanded={!!openGroups.settings}
              onClick={() => toggleGroup('settings')}
            >
              <Settings2 size={17} /> <span>Settings</span>
              <span className="nav-group-count">{SETTINGS_LINKS.length}</span>
              {openGroups.settings ? <ChevronDown size={14} className="nav-caret" /> : <ChevronRight size={14} className="nav-caret" />}
            </button>
            {openGroups.settings && (
              <div className="nav-group-items" role="group" aria-label="Settings">
                {SETTINGS_LINKS.map((item) => (
                  <button
                    key={item.slug}
                    className={`nav-item sub${path === item.path ? ' active' : ''}`}
                    onClick={() => navigate(item.path)}
                  >
                    <span className="nav-dot" /> <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button className={`nav-item${isAssistant ? ' active' : ''}`} onClick={() => navigate('/assistant')}>
            <Bot size={17} /> <span>Assistant</span>
            <span className="nav-badge">local</span>
          </button>
        </nav>

      </aside>
      <div className="workspace">
        <header className="account-bar">
          <div className={`connection ${online === false ? 'offline' : ''}`}>
            {online === false ? <WifiOff size={14} /> : <Wifi size={14} />}
            {online === null ? 'Connecting…' : online ? 'Data core connected' : 'Data core unreachable'}
          </div>
          <div className="profile-control" ref={account}>
            <button ref={trigger} className="profile-trigger" type="button" aria-expanded={profileOpen}
              title={username} aria-label="Open profile menu" onClick={() => setProfileOpen(!profileOpen)}>
              <CircleUserRound size={21} />
            </button>
            {profileOpen && <div className="profile-menu">
              <button type="button" onClick={() => { setProfileOpen(false); navigate('/profile'); }}>Profile</button>
              <button type="button" disabled={signingOut} onClick={() => void signOut()}>
                {signingOut ? 'Signing out…' : 'Logout'}</button>
              {profileError && <p role="alert">{profileError}</p>}
            </div>}
          </div>
        </header>
        <main className="main-content">{page}</main>
      </div>
    </div>
  );
}
