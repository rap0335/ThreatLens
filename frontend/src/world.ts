import * as echarts from 'echarts';
import countries110m from 'world-atlas/countries-110m.json';
// @ts-expect-error no bundled types for topojson-client
import { feature } from 'topojson-client';

export interface WorldFeature {
  type: string;
  properties: { name: string };
  geometry: unknown;
  id?: string;
}

let cachedFeatures: WorldFeature[] | null = null;
let registered = false;

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const CODE_TO_FEATURE: Record<string, string> = {
  US: 'United States of America',
  GB: 'United Kingdom',
  RU: 'Russia',
  KR: 'South Korea',
  KP: 'North Korea',
  IR: 'Iran',
  SY: 'Syria',
  VN: 'Vietnam',
  LA: 'Laos',
  CD: 'Dem. Rep. Congo',
  CG: 'Congo',
  TZ: 'Tanzania',
  BO: 'Bolivia',
  VE: 'Venezuela',
  MD: 'Moldova',
  MK: 'North Macedonia',
  BA: 'Bosnia and Herz.',
  DO: 'Dominican Rep.',
  CZ: 'Czechia',
  TR: 'Turkey',
  CI: "Côte d'Ivoire",
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  ZA: 'South Africa',
  NZ: 'New Zealand',
};

export function getWorldFeatures(): WorldFeature[] {
  if (!cachedFeatures) {
    const topo = countries110m as unknown as { objects: { countries: unknown } };
    const collection = feature(topo as never, topo.objects.countries as never) as unknown as { features: WorldFeature[] };
    cachedFeatures = collection.features;
    if (!registered) {
      echarts.registerMap('threatlens-world', collection as never);
      registered = true;
    }
  }
  return cachedFeatures;
}

export function ensureWorldMapRegistered(): void {
  getWorldFeatures();
}

/** Return the GeoJSON feature name for an OpenCTI country record. */
export function matchCountryFeature(name: string, aliases: string[] = []): string | null {
  const features = getWorldFeatures();
  const byNorm = new Map<string, string>();
  for (const f of features) byNorm.set(normalized(f.properties.name), f.properties.name);
  const code = name.trim().toUpperCase();
  if (CODE_TO_FEATURE[code] && byNorm.has(normalized(CODE_TO_FEATURE[code]))) {
    return byNorm.get(normalized(CODE_TO_FEATURE[code])) || CODE_TO_FEATURE[code];
  }
  const candidates = [name, ...aliases].map((v) => normalized(v)).filter((v) => v.length >= 2);
  for (const c of candidates) {
    if (byNorm.has(c)) return byNorm.get(c)!;
  }
  for (const c of candidates) {
    if (c.length < 4) continue;
    for (const [key, original] of byNorm.entries()) {
      if (key.length >= 4 && (key.startsWith(c) || c.startsWith(key))) return original;
    }
  }
  return null;
}
