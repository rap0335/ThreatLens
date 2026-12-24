/** OpenCTI-style map backed by OpenCTI's bundled PMTiles basemap, presented as
 * a Check Point-style simulated live threat map. Basemap style and layer
 * structure adapted from OpenCTI Community Edition GeoMap.tsx (Apache-2.0);
 * targeting overlays, simulated flows and navigation remain ThreatLens-owned.
 */
import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import type { StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DistItem } from '../api';
import { mapColor } from '../charts';
import { matchCountryFeature } from '../world';
import { animate, mapControls, type Summary } from '../routes';
import { THREAT_MAP_THEME, threatSeverity } from '../threatMapTheme';

maplibre.setWorkerUrl(workerUrl);
const protocol = new Protocol();
maplibre.addProtocol('pmtiles', protocol.tile);

const basemap = `pmtiles://${window.location.origin}/api/map/world.pmtiles`;

/** Fixed tactical dark basemap so simulated trajectories stay vivid in every
 * portal theme, matching the reference live-threat-map look. */
function mapStyle(): StyleSpecification {
  const theme = THREAT_MAP_THEME;
  const fonts = `${window.location.origin}/fonts`;
  return {
    version: 8,
    sources: { protomaps: { type: 'vector', url: basemap } },
    // Local font files let MapLibre draw place labels without an external glyph server.
    'font-faces': {
      'Roboto Bold': [
        { url: `${fonts}/roboto-latin-700.woff2` },
        { url: `${fonts}/roboto-latin-ext-700.woff2` },
      ],
      'Roboto Medium': [
        { url: `${fonts}/roboto-latin-500.woff2` },
        { url: `${fonts}/roboto-latin-ext-500.woff2` },
      ],
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': theme.ocean } },
      { id: 'earth', type: 'fill', source: 'protomaps', 'source-layer': 'earth',
        paint: { 'fill-color': theme.land } },
      { id: 'water', type: 'fill', source: 'protomaps', 'source-layer': 'water',
        paint: { 'fill-color': theme.ocean } },
      { id: 'roads-casing', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 7,
        paint: { 'line-color': '#0A1B27', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.5, 14, 6] } },
      { id: 'roads', type: 'line', source: 'protomaps', 'source-layer': 'roads', minzoom: 5,
        paint: { 'line-color': theme.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 14, 4],
          'line-opacity': 0.55 } },
      { id: 'boundaries', type: 'line', source: 'protomaps', 'source-layer': 'boundaries',
        filter: ['==', ['get', 'kind'], 'country'],
        paint: { 'line-color': theme.boundary,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.45, 6, 1.1],
          'line-opacity': theme.boundaryOpacity } },
    ],
  };
}

interface CountryShape {
  properties: { ISO2: string; ISO3: string; NAME: string; LON: number; LAT: number };
  geometry: { type: string; coordinates: unknown };
}

function shapeArea(shape: CountryShape): number {
  const ringArea = (ring: number[][]) => {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    }
    return Math.abs(sum) / 2;
  };
  const coords = shape.geometry.coordinates as never;
  const polygons: number[][][][] = shape.geometry.type === 'Polygon'
    ? [coords] : shape.geometry.type === 'MultiPolygon' ? coords : [];
  let total = 0;
  for (const polygon of polygons) {
    const outer = polygon[0];
    if (!Array.isArray(outer) || !outer.length) continue;
    const meanLat = outer.reduce((sum, point) => sum + point[1], 0) / outer.length;
    total += ringArea(outer) * Math.cos(meanLat * Math.PI / 180);
  }
  return Math.round(total);
}

function labelName(name: string): string {
  return name === 'United States of America' ? 'United States' : name;
}

interface Props {
  countries: DistItem[];
  onCountryClick: (name: string) => void;
  height?: number | string;
  onBrowseAll?: () => void;
}

export default function ThreatMap({ countries, onCountryClick, height = 440, onBrowseAll }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const click = useRef(onCountryClick);
  const panel = useRef<HTMLDivElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'routes' | 'reported'>('routes');
  const [stats, setStats] = useState<Summary>({ total: 0, origins: [], destinations: [], feed: [] });
  click.current = onCountryClick;

  const total = countries.reduce((sum, country) => sum + country.value, 0);

  useEffect(() => {
    if (!host.current) return;
    let map: maplibre.Map;
    try {
      map = new maplibre.Map({
        container: host.current,
        style: mapStyle(),
        center: [0, 34],
        zoom: 0,
        minZoom: -2,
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
    map.scrollZoom.setWheelZoomRate(2);
    const controls = mapControls(map, host.current, panel.current!, expand.current!);
    const stop = animate(map, overlay.current!, host.current, setStats);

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
      let collection: { features: CountryShape[] };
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
        const level = threatSeverity(value.value, max);
        const style = THREAT_MAP_THEME.severity[level];
        return [{ ...country, type: 'Feature', properties: { ...country.properties, displayName: value.name,
          value: value.value, severity: level, fill: style.fill, border: style.border, glow: style.glow,
          borderOpacity: style.borderOpacity, glowOpacity: style.glowOpacity } }];
      });
      map.addSource('threatlens-targets', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features } as never,
      });
      map.addLayer({
        id: 'threatlens-targets-fill', type: 'fill', source: 'threatlens-targets',
        paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': THREAT_MAP_THEME.fillOpacity },
      });
      map.addLayer({
        id: 'threatlens-targets-glow', type: 'line', source: 'threatlens-targets',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'glow'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.6, 5, 3.4, 9, 4.4],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 1, 1.6, 5, 2.2],
          'line-opacity': ['get', 'glowOpacity'],
        },
      });
      map.addLayer({
        id: 'threatlens-targets-outline', type: 'line', source: 'threatlens-targets',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'border'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.65, 4, 0.85, 8, 1.15],
          'line-opacity': ['get', 'borderOpacity'],
        },
      });

      // OpenCTI's country geometry includes label points (LON/LAT), so labels do
      // not depend on zoom-0 basemap tiles (which omit the places layer).
      const labelFeatures = collection.features.flatMap((shape) => {
        const { NAME, LON, LAT } = shape.properties;
        if (!NAME || NAME === 'Antarctica'
          || !Number.isFinite(Number(LON)) || !Number.isFinite(Number(LAT))) return [];
        const area = shapeArea(shape);
        return [{
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [Number(LON), Number(LAT)] },
          properties: { name: labelName(NAME), area, rank: -area },
        }];
      });
      map.addSource('threatlens-country-labels', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: labelFeatures } as never,
      });
      const labelLayout: NonNullable<SymbolLayerSpecification['layout']> = {
        'text-field': ['get', 'name'],
        'text-font': ['Roboto Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9.5, 4, 12.5, 7, 15],
        'text-max-width': 8,
        'text-padding': 3,
        'symbol-sort-key': ['get', 'rank'],
      };
      const labelPaint: NonNullable<SymbolLayerSpecification['paint']> = {
        'text-color': THREAT_MAP_THEME.label,
        'text-opacity': THREAT_MAP_THEME.labelOpacity,
        'text-halo-color': THREAT_MAP_THEME.labelHalo,
        'text-halo-width': 0.85,
        'text-halo-blur': 0.25,
      };
      // Major countries label the world view; smaller states appear on zoom-in.
      map.addLayer({
        id: 'threatlens-country-labels', type: 'symbol', source: 'threatlens-country-labels',
        filter: ['>=', ['get', 'area'], 12],
        layout: labelLayout, paint: labelPaint,
      });
      map.addLayer({
        id: 'threatlens-country-labels-minor', type: 'symbol', source: 'threatlens-country-labels',
        minzoom: 1.5,
        filter: ['<=', ['get', 'area'], 11],
        layout: labelLayout, paint: labelPaint,
      });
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
      stop();
      controls();
      map.remove();
    };
  }, [countries]);

  const reportedTop = [...countries].sort((a, b) => b.value - a.value).slice(0, 10);
  const maxReported = Math.max(1, ...reportedTop.map((row) => row.value));

  return (
    <div
      ref={panel} className="threat-map-experience"
      style={typeof height === 'number' ? { minHeight: Math.max(360, height + 88) } : undefined}
    >
      <div className="tmap-topbar">
        <div className="tmap-live">
          <i />
          <span>World Threat Map</span>
        </div>
        <div className="threat-map-stats" aria-label="Reported map summary">
          <strong>{countries.length.toLocaleString()}</strong><span>reported countries</span>
          <i />
          <strong>{total.toLocaleString()}</strong><span>country occurrences</span>
        </div>
        <div className="tmap-metrics">
          <div className="tmap-metric primary"><span>Routes drawn</span><strong>{stats.total.toLocaleString()}</strong></div>
          <button ref={expand} type="button" className="map-expand" aria-label="Fullscreen map" title="Fullscreen map">↗</button>
        </div>
      </div>

      <div className="tmap-main">
        <div className="tmap-stage">
          <div className="threat-map">
            <div ref={host} className="threat-map-viewport" />
            <canvas ref={overlay} className="threat-map-flows" aria-hidden="true" />
            {error && <div className="threat-map-error" role="alert">{error}</div>}
          </div>
        </div>

        <aside className="tmap-side" aria-label="Threat statistics">
          <div className="tmap-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'routes'}
              className={tab === 'routes' ? 'active' : ''}
              onClick={() => setTab('routes')}
            >
              Routes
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

          {tab === 'routes' ? (
            <div className="tmap-side-body">
              <small>Last {Math.min(stats.total, 100)} routes</small>
              {(['origins', 'destinations'] as const).map(key => (
                <section key={key} className="tmap-panel">
                  <h4>{key}</h4>
                  <ol className="tmap-list">
                    {stats[key].map((row, index) => (
                      <li key={row.name} className="tmap-row">
                        <span className="tmap-rank">{index + 1}</span>
                        <span className="tmap-name">{row.name}</span>
                        <span className="tmap-bar">
                          <span style={{ width: `${100 * row.value / stats[key][0].value}%`, background: row.color }} />
                        </span>
                        <span className="tmap-val">{row.value}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          ) : (
            <div className="tmap-side-body">
              <section className="tmap-panel">
                <h4>Top reported targets <span className="tmap-real-tag">your data</span></h4>
                <div className="map-rank-key tmap-legend">
                  <span><em style={{ background: THREAT_MAP_THEME.severity.low.border }} /> low</span>
                  <span><em style={{ background: THREAT_MAP_THEME.severity.medium.border }} /> med</span>
                  <span><em style={{ background: THREAT_MAP_THEME.severity.high.border }} /> high</span>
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
        <span className="tmap-feed-label"><i /> Recent routes</span>
        <div className="tmap-feed-rows">
          {stats.feed.map((row, index) => (
            <span key={stats.total - index} className={`tmap-feed-item ${index === 0 ? 'fresh' : ''}`}>
              <b style={{ color: row.color }}>{row.from}</b><i>→</i><b style={{ color: row.color }}>{row.to}</b>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
