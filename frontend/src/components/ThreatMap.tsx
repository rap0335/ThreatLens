/** OpenCTI-style map backed by OpenCTI's bundled PMTiles basemap, presented as
 * a Check Point-style simulated live threat map. Basemap style and layer
 * structure adapted from OpenCTI Community Edition GeoMap.tsx (Apache-2.0);
 * targeting overlays, simulated flows and navigation remain ThreatLens-owned.
 */
import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DistItem } from '../api';
import { mapColor } from '../charts';
import { matchCountryFeature } from '../world';

maplibre.setWorkerUrl(workerUrl);
const protocol = new Protocol();
maplibre.addProtocol('pmtiles', protocol.tile);

const basemap = `pmtiles://${window.location.origin}/api/map/world.pmtiles`;

/** Fixed tactical dark basemap so simulated trajectories stay vivid in every
 * portal theme, matching the reference live-threat-map look. */
function mapStyle(): StyleSpecification {
  const bg = '#0d1f34';
  const water = '#050b15';
  const road = '#1a6a8c';
  const boundary = '#238ab3';
  const label = '#c3d7e9';
  return {
    version: 8,
    sources: { protomaps: { type: 'vector', url: basemap } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': water } },
      { id: 'earth', type: 'fill', source: 'protomaps', 'source-layer': 'earth',
        paint: { 'fill-color': bg } },
      { id: 'water', type: 'fill', source: 'protomaps', 'source-layer': 'water',
        paint: { 'fill-color': water } },
      { id: 'roads-casing', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 7,
        paint: { 'line-color': '#062033', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 14, 6] } },
      { id: 'roads', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 5,
        paint: { 'line-color': road, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 14, 4] } },
      { id: 'boundaries', type: 'line', source: 'protomaps', 'source-layer': 'boundaries',
        filter: ['==', ['get', 'kind'], 'country'],
        paint: { 'line-color': boundary,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.6] } },
      { id: 'places-country', type: 'symbol', source: 'protomaps', 'source-layer': 'places',
        filter: ['==', ['get', 'kind'], 'country'],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Roboto Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 14] },
        paint: { 'text-color': label, 'text-halo-color': '#0d1f34', 'text-halo-width': 0.8 } },
      { id: 'places-city', type: 'symbol', source: 'protomaps', 'source-layer': 'places',
        filter: ['==', ['get', 'kind'], 'locality'], minzoom: 5,
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Roboto Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 10, 13] },
        paint: { 'text-color': label, 'text-halo-color': bg, 'text-halo-width': 0.7 } },
    ],
  };
}

interface Props {
  countries: DistItem[];
  onCountryClick: (name: string) => void;
  height?: number | string;
  onBrowseAll?: () => void;
}

/* ------------------------------------------------------------------ */
/* Simulated activity data (random, decorative, independent of data)   */
/* ------------------------------------------------------------------ */

interface FlowHub {
  name: string;
  iso: string;
  coord: [number, number];
}

const hub = (name: string, iso: string, lng: number, lat: number): FlowHub => ({
  name, iso, coord: [lng, lat],
});

// Global pool of possible simulated attacker/victim locations. Every animated
// route picks new random endpoints from this list whenever it respawns.
const FLOW_HUBS: FlowHub[] = [
  hub('Russia', 'RU', 37.62, 55.75),
  hub('China', 'CN', 116.40, 39.90),
  hub('Iran', 'IR', 51.39, 35.69),
  hub('North Korea', 'KP', 125.75, 39.03),
  hub('Brazil', 'BR', -46.63, -23.55),
  hub('Vietnam', 'VN', 105.85, 21.03),
  hub('India', 'IN', 77.21, 28.61),
  hub('United States', 'US', -77.04, 38.90),
  hub('United States (West)', 'US', -118.24, 34.05),
  hub('United Kingdom', 'GB', -0.13, 51.51),
  hub('Germany', 'DE', 13.40, 52.52),
  hub('France', 'FR', 2.35, 48.86),
  hub('Japan', 'JP', 139.69, 35.68),
  hub('Australia', 'AU', 151.21, -33.87),
  hub('South Korea', 'KR', 126.98, 37.57),
  hub('Singapore', 'SG', 103.82, 1.35),
  hub('Canada', 'CA', -79.38, 43.65),
  hub('Netherlands', 'NL', 4.90, 52.37),
  hub('UAE', 'AE', 55.27, 25.20),
  hub('Italy', 'IT', 12.50, 41.90),
  hub('Taiwan', 'TW', 121.56, 25.03),
  hub('Saudi Arabia', 'SA', 46.72, 24.71),
  hub('South Africa', 'ZA', 28.05, -26.20),
  hub('Ukraine', 'UA', 30.52, 50.45),
  hub('Poland', 'PL', 21.01, 52.23),
  hub('Turkey', 'TR', 32.85, 39.93),
  hub('Israel', 'IL', 34.78, 32.08),
  hub('Egypt', 'EG', 31.24, 30.04),
  hub('Nigeria', 'NG', 3.38, 6.52),
  hub('Kenya', 'KE', 36.82, -1.29),
  hub('Argentina', 'AR', -58.38, -34.60),
  hub('Mexico', 'MX', -99.13, 19.43),
  hub('Colombia', 'CO', -74.07, 4.71),
  hub('Chile', 'CL', -70.67, -33.45),
  hub('Spain', 'ES', -3.70, 40.42),
  hub('Sweden', 'SE', 18.07, 59.33),
  hub('Norway', 'NO', 10.75, 59.91),
  hub('Finland', 'FI', 24.94, 60.17),
  hub('Switzerland', 'CH', 7.45, 46.95),
  hub('Austria', 'AT', 16.37, 48.21),
  hub('Belgium', 'BE', 4.35, 50.85),
  hub('Portugal', 'PT', -9.14, 38.72),
  hub('Greece', 'GR', 23.73, 37.98),
  hub('Romania', 'RO', 26.10, 44.43),
  hub('Czechia', 'CZ', 14.44, 50.08),
  hub('Indonesia', 'ID', 106.85, -6.21),
  hub('Philippines', 'PH', 120.98, 14.60),
  hub('Thailand', 'TH', 100.50, 13.76),
  hub('Malaysia', 'MY', 101.69, 3.14),
  hub('Pakistan', 'PK', 73.05, 33.68),
  hub('Bangladesh', 'BD', 90.41, 23.81),
  hub('Kazakhstan', 'KZ', 71.43, 51.13),
  hub('New Zealand', 'NZ', 174.78, -41.29),
  hub('Ireland', 'IE', -6.26, 53.35),
  hub('Denmark', 'DK', 12.57, 55.68),
  hub('Hungary', 'HU', 19.04, 47.50),
  hub('Morocco', 'MA', -6.84, 34.02),
  hub('Ethiopia', 'ET', 38.75, 9.03),
  hub('Ghana', 'GH', -0.19, 5.60),
  hub('Peru', 'PE', -77.04, -12.05),
  hub('Venezuela', 'VE', -66.90, 10.48),
];

const HUB_BY_ISO: Record<string, FlowHub> = Object.fromEntries(
  FLOW_HUBS.map((entry) => [entry.iso, entry]),
);

const RED = '#ff2d55';
const ORANGE = '#ff7a18';
const AMBER = '#ffa11a';
const GOLD = '#ffd23f';

const FLOW_COLORS = [RED, '#ff4d2e', ORANGE, AMBER, GOLD, '#ffe27a'];
const STAT_COLORS = [RED, ORANGE, AMBER, GOLD, '#ff5a36', '#ffc94d'];
const ATTACK_VECTOR_NAMES = [
  'Ransomware', 'Phishing', 'Exploitation', 'DDoS', 'Botnet',
  'Credential theft', 'Malware', 'Web exploit', 'Espionage',
];

const ACTIVE_FLOW_COUNT = 18;

interface ActiveFlow {
  id: number;
  from: FlowHub;
  to: FlowHub;
  color: string;
  curve: number;
  duration: number;
  start: number;
  phase: number;
  vector: string;
}

interface FlowEngine {
  flows: ActiveFlow[];
  nextId: number;
}

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function makeFlow(id: number, start: number): ActiveFlow {
  let from = pick(FLOW_HUBS);
  let to = pick(FLOW_HUBS);
  for (let guard = 0; guard < 20 && to.iso === from.iso; guard += 1) to = pick(FLOW_HUBS);
  return {
    id,
    from,
    to,
    color: pick(FLOW_COLORS),
    curve: 0.14 + Math.random() * 0.2,
    duration: 4500 + Math.random() * 5200,
    start,
    phase: Math.random(),
    vector: pick(ATTACK_VECTOR_NAMES),
  };
}

function createFlowEngine(now: number): FlowEngine {
  const flows: ActiveFlow[] = [];
  for (let i = 0; i < ACTIVE_FLOW_COUNT; i += 1) {
    const flow = makeFlow(i, now);
    // Stagger initial routes mid-flight so the map is busy immediately.
    flow.start = now - Math.random() * flow.duration * 0.9;
    flows.push(flow);
  }
  return { flows, nextId: ACTIVE_FLOW_COUNT };
}

interface StatRow {
  name: string;
  iso: string;
  value: number;
  color: string;
}

function seedCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of FLOW_HUBS) {
    counts[entry.iso] = (counts[entry.iso] || 0) + 900 + Math.floor(Math.random() * 5200);
  }
  return counts;
}

function topRows(counts: Record<string, number>, limit: number): StatRow[] {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([iso, value], index) => ({
      name: HUB_BY_ISO[iso]?.name || iso,
      iso,
      value,
      color: STAT_COLORS[index % STAT_COLORS.length],
    }));
}

const SIM_VECTORS = [
  { name: 'Ransomware', pct: 31, color: RED },
  { name: 'Phishing', pct: 24, color: ORANGE },
  { name: 'Exploitation', pct: 19, color: AMBER },
  { name: 'DDoS', pct: 14, color: GOLD },
  { name: 'Botnet', pct: 8, color: '#ffe27a' },
];

interface FeedEvent {
  id: number;
  from: string;
  to: string;
  vector: string;
  color: string;
}

const INITIAL_FEED: FeedEvent[] = [
  { id: -3, from: 'RU', to: 'US', vector: 'Ransomware', color: RED },
  { id: -2, from: 'CN', to: 'JP', vector: 'Exploitation', color: ORANGE },
  { id: -1, from: 'IR', to: 'DE', vector: 'Phishing', color: AMBER },
];

/* ------------------------------------------------------------------ */
/* Canvas animation                                                    */
/* ------------------------------------------------------------------ */

interface Point2D {
  x: number;
  y: number;
}

function rgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function quadraticPoint(p0: Point2D, control: Point2D, p1: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * control.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * control.y + t * t * p1.y,
  };
}

function traceCurve(ctx: CanvasRenderingContext2D, p0: Point2D, control: Point2D, p1: Point2D,
  from: number, to: number, steps = 20): void {
  const start = quadraticPoint(p0, control, p1, from);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (let i = 1; i <= steps; i += 1) {
    const point = quadraticPoint(p0, control, p1, from + ((to - from) * i) / steps);
    ctx.lineTo(point.x, point.y);
  }
}

function drawSimulatedFlows(ctx: CanvasRenderingContext2D, map: maplibre.Map,
  width: number, height: number, flows: ActiveFlow[], now: number): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 2 || height < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const flow of flows) {
    const rawT = (now - flow.start) / flow.duration;
    const t = Math.max(0, Math.min(1, rawT));
    const fade = Math.min(1, t / 0.08) * Math.min(1, Math.max(0, (1 - t) / 0.1));
    if (fade <= 0.01) continue;

    const a = map.project(flow.from.coord);
    const b = map.project(flow.to.coord);
    const p0 = { x: a.x, y: a.y };
    const p1 = { x: b.x, y: b.y };
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const chord = Math.hypot(dx, dy);
    if (!Number.isFinite(chord) || chord < 4) continue;
    if ((p0.x < -120 && p1.x < -120) || (p0.x > width + 120 && p1.x > width + 120)) continue;

    // Fixed upward-bowed arc so the flow reads as a curved trajectory.
    let nx = -dy;
    let ny = dx;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const normalLength = Math.hypot(nx, ny) || 1;
    const curveHeight = Math.min(200, Math.max(20, chord * flow.curve));
    const control = {
      x: (p0.x + p1.x) / 2 + (nx / normalLength) * curveHeight,
      y: (p0.y + p1.y) / 2 + (ny / normalLength) * curveHeight,
    };

    // Neon base arc with a wide halo and a bright inner rail.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    traceCurve(ctx, p0, control, p1, 0, 1, 28);
    ctx.strokeStyle = rgba(flow.color, 0.12);
    ctx.lineWidth = 8;
    ctx.shadowColor = flow.color;
    ctx.shadowBlur = 20;
    ctx.stroke();
    ctx.strokeStyle = rgba(flow.color, 0.42);
    ctx.lineWidth = 2.2;
    ctx.shadowBlur = 10;
    ctx.stroke();
    // Travelling dashed sparks along the whole route.
    ctx.setLineDash([2.5, 24]);
    ctx.lineDashOffset = -((now * 0.05 + flow.phase * 80) % 26.5);
    ctx.strokeStyle = rgba(flow.color, 0.88);
    ctx.lineWidth = 2.8;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();

    // Directional comet: tail fades out behind a bright leading head.
    if (t > 0.004) {
      const tailT = Math.max(0, t - 0.3);
      const tailPoint = quadraticPoint(p0, control, p1, tailT);
      const headPoint = quadraticPoint(p0, control, p1, t);
      const gradient = ctx.createLinearGradient(tailPoint.x, tailPoint.y, headPoint.x, headPoint.y);
      gradient.addColorStop(0, rgba(flow.color, 0));
      gradient.addColorStop(0.35, rgba(flow.color, 0.32));
      gradient.addColorStop(0.72, rgba(flow.color, 0.85));
      gradient.addColorStop(0.92, rgba(flow.color, 1));
      gradient.addColorStop(1, '#fff8dc');

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, t / 0.05);
      traceCurve(ctx, p0, control, p1, tailT, t, 24);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 3.6;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 22;
      ctx.stroke();
      ctx.restore();

      // Trailing sparks reinforce the direction of travel.
      for (let i = 0; i < 3; i += 1) {
        const sparkT = t - 0.32 - i * 0.055;
        if (sparkT <= 0) break;
        const point = quadraticPoint(p0, control, p1, sparkT);
        ctx.save();
        ctx.globalAlpha = Math.min(1, t / 0.05);
        ctx.fillStyle = rgba(flow.color, 0.62 - i * 0.16);
        ctx.shadowColor = flow.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 2.1 - i * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Hot leading head with a soft halo.
      ctx.save();
      ctx.globalAlpha = Math.min(1, t / 0.05);
      const halo = ctx.createRadialGradient(headPoint.x, headPoint.y, 0, headPoint.x, headPoint.y, 15);
      halo.addColorStop(0, 'rgba(255, 252, 235, 0.98)');
      halo.addColorStop(0.28, rgba(flow.color, 0.9));
      halo.addColorStop(1, rgba(flow.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(headPoint.x, headPoint.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffdf0';
      ctx.beginPath();
      ctx.arc(headPoint.x, headPoint.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pulsing origin marker while the attack launches.
    if (t < 0.4) {
      const originFade = 1 - t / 0.4;
      const originPulse = (now * 0.0011 + flow.phase) % 1;
      ctx.save();
      ctx.globalAlpha = originFade;
      ctx.strokeStyle = rgba(flow.color, (1 - originPulse) * 0.6);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 3 + originPulse * 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = flow.color;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 252, 235, 0.9)';
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pulsing destination marker: two expanding rings, impact flash, glowing core.
    const destFade = Math.min(1, t / 0.02) * Math.min(1, Math.max(0, (1 - t) / 0.06));
    for (let ring = 0; ring < 2; ring += 1) {
      const pulse = (now * 0.00082 + flow.phase + ring * 0.5) % 1;
      const radius = 5 + pulse * 23;
      ctx.save();
      ctx.globalAlpha = destFade;
      ctx.strokeStyle = rgba(flow.color, (1 - pulse) * 0.85);
      ctx.lineWidth = 1.8;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (t > 0.86) {
      const k = (t - 0.86) / 0.14;
      ctx.save();
      const flash = ctx.createRadialGradient(p1.x, p1.y, 0, p1.x, p1.y, 18 + k * 28);
      flash.addColorStop(0, rgba(flow.color, (1 - k) * 0.7));
      flash.addColorStop(1, rgba(flow.color, 0));
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 18 + k * 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const breath = 4.6 + Math.sin(now * 0.005 + flow.phase * Math.PI * 2) * 1.1;
    ctx.save();
    ctx.globalAlpha = destFade;
    const core = ctx.createRadialGradient(p1.x, p1.y, 0, p1.x, p1.y, breath * 3.2);
    core.addColorStop(0, '#fffbea');
    core.addColorStop(0.3, rgba(flow.color, 0.92));
    core.addColorStop(1, rgba(flow.color, 0));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, breath * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffdf0';
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function ThreatMap({ countries, onCountryClick, height = 440, onBrowseAll }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const click = useRef(onCountryClick);
  const flowEngine = useRef<FlowEngine | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'simulated' | 'reported'>('simulated');
  const [totalAttacks, setTotalAttacks] = useState(() => 1284930 + Math.floor(Math.random() * 900));
  const [perSecond, setPerSecond] = useState(126);
  const [feed, setFeed] = useState<FeedEvent[]>(INITIAL_FEED);
  const [stats, setStats] = useState(() => ({ attackers: seedCounts(), targets: seedCounts() }));
  const feedIndex = useRef(0);
  click.current = onCountryClick;

  const total = countries.reduce((sum, country) => sum + country.value, 0);

  // Simulated live counters, stats and ticker (purely decorative, never derived
  // from real data). Stats follow random endpoints of the active animated routes.
  useEffect(() => {
    const counter = window.setInterval(() => {
      setTotalAttacks((value) => value + 5 + Math.floor(Math.random() * 17));
      setPerSecond(118 + Math.floor(Math.random() * 48));
    }, 260);
    const statsTimer = window.setInterval(() => {
      const flows = flowEngine.current?.flows;
      if (!flows || !flows.length) return;
      const flow = pick(flows);
      setStats((previous) => {
        const attackers = {
          ...previous.attackers,
          [flow.from.iso]: (previous.attackers[flow.from.iso] || 0) + 25 + Math.floor(Math.random() * 110),
        };
        const targets = {
          ...previous.targets,
          [flow.to.iso]: (previous.targets[flow.to.iso] || 0) + 30 + Math.floor(Math.random() * 140),
        };
        // Keep the visible leaderboards ticking while all 61 locations still
        // accumulate activity from random routes.
        const topAttackers = topRows(previous.attackers, 6);
        const topTargets = topRows(previous.targets, 6);
        if (topAttackers.length) {
          const leader = pick(topAttackers);
          attackers[leader.iso] += 18 + Math.floor(Math.random() * 52);
        }
        if (topTargets.length) {
          const leader = pick(topTargets);
          targets[leader.iso] += 22 + Math.floor(Math.random() * 58);
        }
        return { attackers, targets };
      });
    }, 800);
    const feeder = window.setInterval(() => {
      const flows = flowEngine.current?.flows;
      if (!flows || !flows.length) return;
      const flow = pick(flows);
      const index = feedIndex.current;
      feedIndex.current += 1;
      setFeed((rows) => [{
        id: index,
        from: flow.from.iso,
        to: flow.to.iso,
        vector: flow.vector,
        color: flow.color,
      }, ...rows].slice(0, 3));
    }, 1500);
    return () => {
      window.clearInterval(counter);
      window.clearInterval(statsTimer);
      window.clearInterval(feeder);
    };
  }, []);

  useEffect(() => {
    if (!host.current) return;
    let map: maplibre.Map;
    try {
      map = new maplibre.Map({
        container: host.current,
        style: mapStyle(),
        center: [0, 17],
        zoom: Math.max(0, 1.01 + Math.log2(host.current.clientWidth / 884)),
        minZoom: 0,
        maxZoom: 9,
        renderWorldCopies: false,
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
    } catch (err) {
      console.error('OpenCTI map initialization', err);
      setError('This browser cannot display the OpenCTI map (WebGL2 required).');
      return;
    }
    map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibre.AttributionControl({ compact: true }), 'bottom-right');
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(host.current);
    map.scrollZoom.setWheelZoomRate(2);

    // Decorative attacker → victim flow animation on its own canvas above the
    // basemap. Each route respawns with new random endpoints after arriving.
    const flowCanvas = overlay.current;
    const flowCtx = flowCanvas?.getContext('2d') || null;
    let flowsReady = false;
    let frame = 0;
    map.once('load', () => { flowsReady = true; });
    const animateFlows = (now: number) => {
      frame = requestAnimationFrame(animateFlows);
      if (!flowCtx || !flowCanvas || !host.current) return;
      const width = host.current.clientWidth;
      const heightPx = host.current.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(heightPx * dpr));
      if (flowCanvas.width !== pixelWidth || flowCanvas.height !== pixelHeight) {
        flowCanvas.width = pixelWidth;
        flowCanvas.height = pixelHeight;
      }
      flowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!flowsReady) {
        flowCtx.clearRect(0, 0, width, heightPx);
        return;
      }
      const engine = flowEngine.current || (flowEngine.current = createFlowEngine(now));
      for (let i = 0; i < engine.flows.length; i += 1) {
        const flow = engine.flows[i];
        if (now - flow.start >= flow.duration) {
          engine.flows[i] = makeFlow(engine.nextId, now - Math.random() * 150);
          engine.nextId += 1;
        }
      }
      drawSimulatedFlows(flowCtx, map, width, heightPx, engine.flows, now);
    };
    frame = requestAnimationFrame(animateFlows);

    map.on('error', (event) => {
      const err = event.error as Error;
      console.error('OpenCTI map rendering', JSON.stringify({
        name: err?.name, message: err?.message, stack: err?.stack,
      }));
      setError('The OpenCTI basemap is temporarily unavailable.');
    });

    let released = false;
    const max = Math.max(1, ...countries.map((country) => country.value));
    const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const values = new Map<string, DistItem>();
    countries.forEach((country) => {
      for (const value of [country.name, ...(country.aliases || []),
        matchCountryFeature(country.name, country.aliases || []) || '']) {
        if (value) values.set(normalize(value), country);
      }
    });
    map.on('load', async () => {
      let collection: { features: Array<{
        properties: { ISO2: string; ISO3: string; NAME: string };
        geometry: unknown;
      }> };
      try {
        const response = await fetch('/api/map/countries.json');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        collection = await response.json();
      } catch (err) {
        console.error('OpenCTI country geometry', err);
        setError('The OpenCTI country boundaries could not be loaded.');
        return;
      }
      if (released) return;
      const features = collection.features.flatMap((country) => {
        const value = [country.properties.ISO2, country.properties.ISO3, country.properties.NAME]
          .map((candidate) => values.get(normalize(candidate))).find(Boolean);
        if (!value) return [];
        return [{ ...country, type: 'Feature', properties: { ...country.properties, displayName: value.name,
          value: value.value, color: mapColor(value.value, max) } }];
      });
      map.addSource('threatlens-targets', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features } as never,
      });
      map.addLayer({ id: 'threatlens-targets-fill', type: 'fill', source: 'threatlens-targets',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.32 } });
      map.addLayer({ id: 'threatlens-targets-outline', type: 'line', source: 'threatlens-targets',
        paint: { 'line-color': ['get', 'color'], 'line-width': 1.3, 'line-opacity': 0.9 } });
      map.on('mouseenter', 'threatlens-targets-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'threatlens-targets-fill', () => { map.getCanvas().style.cursor = ''; });
      map.on('click', 'threatlens-targets-fill', (event) => {
        const name = event.features?.[0]?.properties?.displayName;
        if (typeof name === 'string') click.current(name);
      });
      map.on('mousemove', 'threatlens-targets-fill', (event) => {
        const data = event.features?.[0]?.properties;
        if (data) map.getCanvas().title = `${data.displayName}: ${Number(data.value).toLocaleString()} country occurrences`;
      });
    });

    return () => {
      released = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      map.remove();
    };
  }, [countries]);

  const attackerRows = topRows(stats.attackers, 6);
  const targetRows = topRows(stats.targets, 6);
  const maxAttacker = Math.max(1, ...attackerRows.map((row) => row.value));
  const maxTarget = Math.max(1, ...targetRows.map((row) => row.value));
  const reportedTop = [...countries].sort((a, b) => b.value - a.value).slice(0, 10);
  const maxReported = Math.max(1, ...reportedTop.map((row) => row.value));

  return (
    <div
      className="threat-map-experience"
      style={{ minHeight: typeof height === 'number' ? Math.max(360, height + 88) : 430 }}
    >
      <div className="tmap-topbar">
        <div className="tmap-live">
          <i />
          <span>Simulated live threat map</span>
          <em>decorative</em>
        </div>
        <div className="tmap-metrics">
          <div className="tmap-metric primary">
            <span>Simulated attacks</span>
            <strong aria-live="off">{totalAttacks.toLocaleString('en-US')}</strong>
          </div>
          <div className="tmap-metric">
            <span>Attacks / sec</span>
            <strong>{perSecond}</strong>
          </div>
          <div className="tmap-metric">
            <span>Active routes</span>
            <strong>{ACTIVE_FLOW_COUNT}</strong>
          </div>
          <div className="tmap-metric">
            <span>Location pool</span>
            <strong>{FLOW_HUBS.length}</strong>
          </div>
        </div>
      </div>

      <div className="tmap-main">
        <div className="tmap-stage">
          <div className="threat-map">
            <div ref={host} className="threat-map-viewport" />
            <canvas ref={overlay} className="threat-map-flows" aria-hidden="true" />
            {error && <div className="threat-map-error" role="alert">{error}</div>}
            <div className="threat-map-stats" aria-label="Reported map summary">
              <strong>{countries.length.toLocaleString()}</strong><span>reported countries</span>
              <i />
              <strong>{total.toLocaleString()}</strong><span>country occurrences</span>
            </div>
            <div className="threat-map-instruction">OpenCTI basemap · drag to pan · scroll to zoom · select a country</div>
            <div className="threat-map-simulated" title="Purely decorative animation; not live threat data">
              <i /> Simulated random flows · not live data
            </div>
          </div>
        </div>

        <aside className="tmap-side" aria-label="Threat statistics">
          <div className="tmap-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'simulated'}
              className={tab === 'simulated' ? 'active' : ''}
              onClick={() => setTab('simulated')}
            >
              Simulated stats
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'reported'}
              className={tab === 'reported' ? 'active' : ''}
              onClick={() => setTab('reported')}
            >
              Reported targets
            </button>
          </div>

          {tab === 'simulated' ? (
            <div className="tmap-side-body">
              <section className="tmap-panel">
                <h4>Top attacking countries <span className="tmap-sim-tag">simulated</span></h4>
                <ol className="tmap-list">
                  {attackerRows.map((row, index) => (
                    <li key={row.iso} className="tmap-row">
                      <span className="tmap-rank">{index + 1}</span>
                      <span className="tmap-iso" style={{ borderColor: row.color, color: row.color }}>{row.iso}</span>
                      <span className="tmap-name">{row.name}</span>
                      <span className="tmap-bar">
                        <span style={{ width: `${Math.max(6, (row.value / maxAttacker) * 100)}%`, background: `linear-gradient(90deg, ${rgba(row.color, 0.35)}, ${row.color})` }} />
                      </span>
                      <span className="tmap-val">{row.value.toLocaleString('en-US')}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="tmap-panel">
                <h4>Top targeted countries <span className="tmap-sim-tag">simulated</span></h4>
                <ol className="tmap-list">
                  {targetRows.map((row, index) => (
                    <li key={row.iso} className="tmap-row">
                      <span className="tmap-rank">{index + 1}</span>
                      <span className="tmap-iso" style={{ borderColor: row.color, color: row.color }}>{row.iso}</span>
                      <span className="tmap-name">{row.name}</span>
                      <span className="tmap-bar">
                        <span style={{ width: `${Math.max(6, (row.value / maxTarget) * 100)}%`, background: `linear-gradient(90deg, ${rgba(row.color, 0.35)}, ${row.color})` }} />
                      </span>
                      <span className="tmap-val">{row.value.toLocaleString('en-US')}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="tmap-panel">
                <h4>Attack vectors <span className="tmap-sim-tag">simulated</span></h4>
                <div className="tmap-vectors">
                  {SIM_VECTORS.map((row) => (
                    <div key={row.name} className="tmap-vector">
                      <span>{row.name}</span>
                      <b>{row.pct}%</b>
                      <i><em style={{ width: `${row.pct}%`, background: row.color }} /></i>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div className="tmap-side-body">
              <section className="tmap-panel">
                <h4>Top reported targets <span className="tmap-real-tag">your data</span></h4>
                <div className="map-rank-key tmap-legend">
                  <span><em style={{ background: '#fff59d' }} /> low</span>
                  <span><em style={{ background: '#fb8c00' }} /> med</span>
                  <span><em style={{ background: '#b71c1c' }} /> high</span>
                </div>
                <ol className="tmap-list">
                  {reportedTop.map((row, index) => (
                    <li key={row.name}>
                      <button
                        type="button"
                        className="tmap-report-row"
                        title={`${row.name}: ${row.value.toLocaleString()} targeted victims — open country record`}
                        onClick={() => onCountryClick(row.name)}
                      >
                        <span className="tmap-rank">{index + 1}</span>
                        <span className="tmap-name">{row.name}</span>
                        <span className="tmap-bar">
                          <span style={{ width: `${Math.max(6, (row.value / maxReported) * 100)}%`, background: mapColor(row.value, maxReported) }} />
                        </span>
                        <span className="tmap-val">{row.value.toLocaleString()}</span>
                      </button>
                    </li>
                  ))}
                  {!reportedTop.length && <li className="map-rank-empty">No country targeting data yet.</li>}
                </ol>
                {onBrowseAll && (
                  <button type="button" className="link-btn map-rank-more" onClick={onBrowseAll}>
                    Browse all countries →
                  </button>
                )}
              </section>
            </div>
          )}
        </aside>
      </div>

      <div className="tmap-feed" aria-hidden="true">
        <span className="tmap-feed-label"><i /> Simulated feed</span>
        <div className="tmap-feed-rows">
          {feed.map((row, index) => (
            <span key={row.id} className={`tmap-feed-item ${index === 0 ? 'fresh' : ''}`}>
              <b style={{ color: row.color }}>{row.from}</b><i>→</i><b style={{ color: row.color }}>{row.to}</b>
              <em>{row.vector}</em>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
