import { useEffect, useState } from 'react';

export {
  ALL_ENTITY_TABS,
  DATA_TABS,
  ENTITY_GROUPS,
  EXPLORER_TABS,
  SETTINGS_TABS,
  entitySlugForLabel,
  findEntityTab,
  groupForTab,
} from './navigation';
export type { DataTab, EntityGroup, EntityTab, SettingsTab } from './navigation';

export function navigate(path: string): void {
  if (window.location.pathname + window.location.search === path) return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new Event('tl-nav'));
}

export function replaceNavigate(path: string): void {
  if (window.location.pathname + window.location.search === path) return;
  window.history.replaceState({}, '', path);
  window.dispatchEvent(new Event('tl-nav'));
}

export function useLocation(): string {
  const [loc, setLoc] = useState(window.location.pathname + window.location.search);
  useEffect(() => {
    const onChange = () => setLoc(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onChange);
    window.addEventListener('tl-nav', onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener('tl-nav', onChange);
    };
  }, []);
  return loc;
}

export function explorerUrl(slug: string, source?: string | null, search?: string): string {
  const params = new URLSearchParams();
  if (source) params.set('source', source);
  if (search) params.set('search', search);
  const qs = params.toString();
  return `/explorer/${slug}${qs ? `?${qs}` : ''}`;
}

export function goExplorer(slug: string, search?: string, source?: string | null): void {
  navigate(explorerUrl(slug, source, search));
}

export function formatNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString();
}

export function formatDate(value: string | null | undefined, withTime = false): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}
