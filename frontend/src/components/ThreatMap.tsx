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

export default function ThreatMap({ countries, onCountryClick, height = 440 }: Props) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const host = useRef<HTMLDivElement>(null);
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
    return () => { released = true; resizeObserver.disconnect(); map.remove(); };
  }, [countries, dark]);

  return <div className="threat-map" style={{ height }}>
    <div ref={host} className="threat-map-viewport" />
    {error && <div className="threat-map-error" role="alert">{error}</div>}
    <div className="threat-map-stats" aria-label="Map summary">
      <strong>{countries.length.toLocaleString()}</strong><span>reported countries</span>
      <i />
      <strong>{total.toLocaleString()}</strong><span>country occurrences</span>
    </div>
    <div className="threat-map-instruction">OpenCTI basemap · drag to pan · scroll to zoom · select a country</div>
  </div>;
}
