import {
  ArrowUpRight,
  Bug,
  Crosshair,
  Eye,
  FileText,
  Fingerprint,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Kpi } from '../api';

const ICONS: Record<string, typeof FileText> = {
  reports: FileText,
  indicators: Fingerprint,
  malware: Bug,
  intrusion_sets: Users,
  observables: Eye,
  attack_patterns: Crosshair,
};

interface Props {
  kpi: Kpi;
  onClick?: () => void;
  compact?: boolean;
}

export default function KpiCard({ kpi, onClick, compact = false }: Props) {
  const Icon = ICONS[kpi.key] || FileText;
  return (
    <button
      type="button"
      className={`kpi-card${compact ? ' compact' : ''}`}
      style={{ ['--accent' as string]: kpi.accent }}
      onClick={onClick}
      aria-label={`${kpi.label}: ${kpi.value.toLocaleString()}, open list`}
    >
      <span className="kpi-accent" />
      <span className="kpi-head">
        <span className="kpi-icon"><Icon size={17} strokeWidth={2.2} /></span>
        <span className="kpi-label">{kpi.label}</span>
        <ArrowUpRight size={16} className="kpi-arrow" />
      </span>
      <span className="kpi-value">{kpi.value.toLocaleString()}</span>
      <span className="kpi-foot">
        <span className="kpi-delta"><TrendingUp size={12} /> +{kpi.delta.toLocaleString()} in last 24h</span>
        <span className="kpi-open">Open list →</span>
      </span>
    </button>
  );
}
