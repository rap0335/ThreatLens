/** OpenCTI-style map backed by OpenCTI's bundled PMTiles basemap.
 * Style and layer structure adapted from OpenCTI Community Edition GeoMap.tsx
 * (Apache-2.0); targeting overlays and navigation remain ThreatLens-owned.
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
import { useTheme } from '../theme';

maplibre.setWorkerUrl(workerUrl);
const protocol = new Protocol();
maplibre.addProtocol('pmtiles', protocol.tile);

const basemap = `pmtiles://${window.location.origin}/api/map/world.pmtiles`;
// OpenCTI Community Edition GeoMap's dark/light basemap colors.
function mapStyle(dark: boolean): StyleSpecification {
  const bg = dark ? '#1c2f4a' : '#dce0fe';
  const water = dark ? '#0b1422' : '#ffffff';
  const road = dark ? '#1c8eb6' : '#b4b4b4';
  const boundary = dark ? '#0fbcff' : '#001bda';
  const label = dark ? '#ffffff' : '#000000';
  return {
  version: 8,
  sources: { protomaps: { type: 'vector', url: basemap } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': bg } },
    { id: 'earth', type: 'fill', source: 'protomaps', 'source-layer': 'earth',
      paint: { 'fill-color': bg } },
    { id: 'water', type: 'fill', source: 'protomaps', 'source-layer': 'water',
      paint: { 'fill-color': water } },
    { id: 'roads-casing', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 7,
      paint: { 'line-color': dark ? '#002850' : road, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 14, 6] } },
    { id: 'roads', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 5,
      paint: { 'line-color': road, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 14, 4] } },
    { id: 'boundaries', type: 'line', source: 'protomaps', 'source-layer': 'boundaries',
      filter: ['==', ['get', 'kind'], 'country'],
      paint: { 'line-color': boundary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 6, 1.5] } },
    { id: 'places-country', type: 'symbol', source: 'protomaps', 'source-layer': 'places',
      filter: ['==', ['get', 'kind'], 'country'],
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Roboto Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 14] },
      paint: { 'text-color': label, 'text-halo-color': label, 'text-halo-width': 0 } },
    { id: 'places-city', type: 'symbol', source: 'protomaps', 'source-layer': 'places',
      filter: ['==', ['get', 'kind'], 'locality'], minzoom: 5,
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Roboto Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 10, 13] },
      paint: { 'text-color': label, 'text-halo-color': bg, 'text-halo-width': dark ? 0.7 : 0.1 } },
  ],
  };
}

interface Props {
  countries: DistItem[];
  onCountryClick: (name: string) => void;
  height?: number | string;
}

/** Fixed, decorative attacker → victim pairs. These are intentionally independent
 * of the live map data and never change with threat statistics. */
interface SimulatedFlow {
  from: [number, number];
  to: [number, number];
  color: string;
  curve: number;
  speed: number;
  phase: number;
}

const SIMULATED_FLOWS: SimulatedFlow[] = [
  { from: [37.62, 55.75], to: [-77.04, 38.90], color: '#ff3b4e', curve: 0.22, speed: 0.000105, phase: 0.05 },
  { from: [116.40, 39.90], to: [139.69, 35.68], color: '#ff8a1f', curve: 0.28, speed: 0.000140, phase: 0.34 },
  { from: [125.75, 39.03], to: [-0.13, 51.51], color: '#ffd23f', curve: 0.20, speed: 0.000090, phase: 0.60 },
  { from: [51.39, 35.69], to: [13.40, 52.52], color: '#ff8a1f', curve: 0.24, speed: 0.000125, phase: 0.82 },
  { from: [37.62, 55.75], to: [2.35, 48.86], color: '#ffd23f', curve: 0.22, speed: 0.000130, phase: 0.20 },
  { from: [116.40, 39.90], to: [-75.70, 45.42], color: '#ff3b4e', curve: 0.18, speed: 0.000110, phase: 0.48 },
  { from: [51.39, 35.69], to: [77.21, 28.61], color: '#ff8a1f', curve: 0.30, speed: 0.000150, phase: 0.72 },
  { from: [37.62, 55.75], to: [151.21, -33.87], color: '#ff3b4e', curve: 0.16, speed: 0.000085, phase: 0.38 },
  { from: [116.40, 39.90], to: [103.82, 1.35], color: '#ffd23f', curve: 0.30, speed: 0.000150, phase: 0.12 },
  { from: [51.39, 35.69], to: [-99.13, 19.43], color: '#ff3b4e', curve: 0.24, speed: 0.000115, phase: 0.92 },
  { from: [37.62, 55.75], to: [54.37, 24.45], color: '#ff8a1f', curve: 0.22, speed: 0.000140, phase: 0.00 },
];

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
  from: number, to: number, steps = 18): void {
  const start = quadraticPoint(p0, control, p1, from);
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  for (let i = 1; i <= steps; i += 1) {
    const point = quadraticPoint(p0, control, p1, from + ((to - from) * i) / steps);
    ctx.lineTo(point.x, point.y);
  }
}

function drawSimulatedFlows(ctx: CanvasRenderingContext2D, map: maplibre.Map,
  width: number, height: number, elapsed: number, dark: boolean): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 2 || height < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const flow of SIMULATED_FLOWS) {
    const a = map.project(flow.from);
    const b = map.project(flow.to);
    const p0 = { x: a.x, y: a.y };
    const p1 = { x: b.x, y: b.y };
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const chord = Math.hypot(dx, dy);
    if (!Number.isFinite(chord) || chord < 4) continue;

    // Fixed upward-bowed arc so the flow reads as a curved trajectory.
    let nx = -dy;
    let ny = dx;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const normalLength = Math.hypot(nx, ny) || 1;
    const curveHeight = Math.min(180, Math.max(18, chord * flow.curve));
    const control = {
      x: (p0.x + p1.x) / 2 + (nx / normalLength) * curveHeight,
      y: (p0.y + p1.y) / 2 + (ny / normalLength) * curveHeight,
    };

    // Faint permanent arc gives the glowing route a base even between pulses.
    traceCurve(ctx, p0, control, p1, 0, 1);
    ctx.save();
    ctx.strokeStyle = rgba(flow.color, dark ? 0.16 : 0.20);
    ctx.lineWidth = 4.5;
    ctx.shadowColor = rgba(flow.color, dark ? 0.55 : 0.35);
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.strokeStyle = rgba(flow.color, dark ? 0.42 : 0.46);
    ctx.lineWidth = 1.35;
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.restore();

    // Directional comet: tail fades out behind a bright leading head.
    const flowT = (elapsed * flow.speed + flow.phase) % 1;
    const tailT = Math.max(0, flowT - 0.24);
    const headT = flowT;
    if (headT > 0.004) {
      const tailPoint = quadraticPoint(p0, control, p1, tailT);
      const headPoint = quadraticPoint(p0, control, p1, headT);
      const gradient = ctx.createLinearGradient(tailPoint.x, tailPoint.y, headPoint.x, headPoint.y);
      gradient.addColorStop(0, rgba(flow.color, 0));
      gradient.addColorStop(0.45, rgba(flow.color, 0.42));
      gradient.addColorStop(0.82, rgba(flow.color, 0.95));
      gradient.addColorStop(1, '#fff6d5');
      ctx.save();
      traceCurve(ctx, p0, control, p1, tailT, headT, 22);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.restore();

      // Trailing spark particles reinforce the direction of travel.
      for (let i = 0; i < 3; i += 1) {
        const t = headT - 0.27 - i * 0.05;
        if (t <= 0) break;
        const point = quadraticPoint(p0, control, p1, t);
        ctx.save();
        ctx.fillStyle = rgba(flow.color, 0.55 - i * 0.14);
        ctx.shadowColor = flow.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 1.7 - i * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Bright leading head.
      ctx.save();
      ctx.fillStyle = flow.color;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(headPoint.x, headPoint.y, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 252, 235, 0.94)';
      ctx.beginPath();
      ctx.arc(headPoint.x, headPoint.y, 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle source anchor.
    ctx.save();
    ctx.fillStyle = rgba(flow.color, 0.85);
    ctx.shadowColor = flow.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Pulsing destination marker with two expanding rings and a glowing core.
    for (let ring = 0; ring < 2; ring += 1) {
      const pulse = (elapsed * 0.00072 + flow.phase + ring * 0.5) % 1;
      const radius = 5 + pulse * 15;
      ctx.save();
      ctx.strokeStyle = rgba(flow.color, (1 - pulse) * (dark ? 0.72 : 0.62));
      ctx.lineWidth = 1.5;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const breath = 3.5 + Math.sin(elapsed * 0.004 + flow.phase * Math.PI * 2) * 0.7;
    ctx.save();
    ctx.fillStyle = flow.color;
    ctx.shadowColor = flow.color;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, breath, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffbea';
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export default function ThreatMap({ countries, onCountryClick, height = 440 }: Props) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const click = useRef(onCountryClick);
  const [error, setError] = useState('');
  click.current = onCountryClick;
  const total = countries.reduce((sum, country) => sum + country.value, 0);

  useEffect(() => {
    if (!host.current) return;
    let map: maplibre.Map;
    try {
      map = new maplibre.Map({
        container: host.current,
        style: mapStyle(dark),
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

    // Decorative attacker → victim flow animation drawn on its own canvas above
    // the basemap. Independent of live statistics and map interactions.
    const flowCanvas = overlay.current;
    const flowCtx = flowCanvas?.getContext('2d') || null;
    const started = performance.now();
    let flowsReady = false;
    let frame = 0;
    map.once('load', () => { flowsReady = true; });
    const animateFlows = (now: number) => {
      frame = requestAnimationFrame(animateFlows);
      if (!flowCtx || !flowCanvas || !host.current) return;
      const width = host.current.clientWidth;
      const height = host.current.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (flowCanvas.width !== pixelWidth || flowCanvas.height !== pixelHeight) {
        flowCanvas.width = pixelWidth;
        flowCanvas.height = pixelHeight;
      }
      flowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!flowsReady) {
        flowCtx.clearRect(0, 0, width, height);
        return;
      }
      drawSimulatedFlows(flowCtx, map, width, height, now - started, dark);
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
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': dark ? 0.1 : 0.5 } });
      map.addLayer({ id: 'threatlens-targets-outline', type: 'line', source: 'threatlens-targets',
        paint: { 'line-color': ['get', 'color'], 'line-width': 1 } });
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
  }, [countries, dark]);

  return <div className="threat-map" style={{ height }}>
    <div ref={host} className="threat-map-viewport" />
    <canvas ref={overlay} className="threat-map-flows" aria-hidden="true" />
    {error && <div className="threat-map-error" role="alert">{error}</div>}
    <div className="threat-map-stats" aria-label="Map summary">
      <strong>{countries.length.toLocaleString()}</strong><span>reported countries</span>
      <i />
      <strong>{total.toLocaleString()}</strong><span>country occurrences</span>
    </div>
    <div className="threat-map-instruction">OpenCTI basemap · drag to pan · scroll to zoom · select a country</div>
    <div className="threat-map-simulated" title="Purely decorative animation; not live threat data">
      <i /> Simulated attack flows · decorative
    </div>
  </div>;
}
