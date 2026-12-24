export type ThreatSeverity = 'high' | 'medium' | 'low' | 'neutral';

export interface ThreatSeverityStyle {
  fill: string;
  border: string;
  glow: string;
  borderOpacity: number;
  glowOpacity: number;
}

/** SOC-style World Threat Map palette: deep navy water, muted grey country
 * fills with severity tints, and thin illuminated borders. */
export const THREAT_MAP_THEME = {
  ocean: '#0D1621',
  land: '#172431',
  road: '#1D4557',
  boundary: '#2A6A82',
  boundaryOpacity: 0.5,
  label: '#E7EEF6',
  labelOpacity: 0.76,
  labelHalo: '#0D1621',
  fillOpacity: 0.86,
  severity: {
    high: {
      fill: '#3B2A2F', border: '#F25C54', glow: '#FF3B30',
      borderOpacity: 0.92, glowOpacity: 0.36,
    },
    medium: {
      fill: '#3A3026', border: '#E69A45', glow: '#E7892D',
      borderOpacity: 0.84, glowOpacity: 0.22,
    },
    low: {
      fill: '#333526', border: '#D8BF55', glow: '#CDB347',
      borderOpacity: 0.8, glowOpacity: 0.18,
    },
    neutral: {
      fill: '#203140', border: '#398BA6', glow: '#2E7F98',
      borderOpacity: 0.56, glowOpacity: 0.08,
    },
  } satisfies Record<ThreatSeverity, ThreatSeverityStyle>,
} as const;

/** Classify a country's reported activity relative to the current peak. */
export function threatSeverity(value: number, max: number): ThreatSeverity {
  const ratio = Math.max(0, value) / Math.max(1, max);
  if (ratio >= 0.24) return 'high';
  if (ratio >= 0.12) return 'medium';
  if (ratio >= 0.04) return 'low';
  return 'neutral';
}
