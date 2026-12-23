import EChart from './EChart';
import { mapOption } from '../charts';
import type { DistItem } from '../api';

interface Props {
  countries: DistItem[];
  onCountryClick: (name: string) => void;
  height?: number;
}

/** Bundled, offline-capable world map; only countries with real observations drill down. */
export default function ThreatMap({ countries, onCountryClick, height = 420 }: Props) {
  const total = countries.reduce((sum, country) => sum + country.value, 0);
  return <div className="threat-map" style={{ height }}>
    <EChart option={mapOption(countries)} height={height} onClick={(point) => {
      const name = (point as { data?: { displayName?: string } })?.data?.displayName;
      if (name) onCountryClick(name);
    }} />
    <div className="threat-map-stats" aria-label="Map summary">
      <strong>{countries.length.toLocaleString()}</strong><span>reported countries</span>
      <i />
      <strong>{total.toLocaleString()}</strong><span>country occurrences</span>
    </div>
    <div className="threat-map-instruction">Drag to pan · scroll to zoom · select a highlighted country</div>
  </div>;
}
