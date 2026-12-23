import type { EChartsOption } from 'echarts';
import type { DistItem, HeatPoint, TimelinePoint } from './api';
import { ensureWorldMapRegistered, matchCountryFeature } from './world';

export const PALETTE = ['#2563eb', '#7c3aed', '#0d9488', '#ea580c', '#db2777', '#4f46e5', '#0891b2', '#65a30d', '#d97706', '#be123c'];

const baseText = { color: '#475569', fontSize: 12, fontFamily: 'Inter, system-ui, sans-serif' };

export function barOption(items: DistItem[], color = '#2563eb', valueLabel = 'Events'): EChartsOption {
  const rows = items.slice(0, 10).slice().reverse();
  return {
    animationDuration: 500,
    grid: { left: 150, right: 34, top: 8, bottom: 24 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0f172a',
      borderWidth: 0,
       textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: unknown) => {
        const p = (params as { name: string; value: number }[])[0];
        return `<b>${p.name}</b><br/>${p.value.toLocaleString()} ${valueLabel}`;
      },
    },
    xAxis: {
      type: 'value',
      axisLabel: { ...baseText, formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)) },
      splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: rows.map((r) => r.name),
      axisLabel: { ...baseText, width: 135, overflow: 'truncate', color: '#334155' },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: rows.map((r) => r.value),
        barWidth: 18,
        itemStyle: {
          color,
          borderRadius: [0, 5, 5, 0],
        },
        emphasis: { itemStyle: { color: '#0f172a' } },
      },
    ],
  } as EChartsOption;
}

function compactSlices(items: DistItem[], max = 7): DistItem[] {
  if (items.length <= max) return items;
  const head = items.slice(0, max);
  const rest = items.slice(max).reduce((sum, item) => sum + item.value, 0);
  return rest > 0 ? [...head, { name: 'Other', value: rest }] : head;
}

export function donutOption(items: DistItem[], valueLabel = 'Events', maxSlices = 7): EChartsOption {
  const rows = compactSlices(items, maxSlices);
  return {
    color: PALETTE,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#0f172a',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (p: unknown) => {
        const x = p as { name: string; value: number; percent: number };
        return `<b>${x.name}</b><br/>${x.value.toLocaleString()} ${valueLabel} (${x.percent}%)`;
      },
    },
    legend: {
      orient: 'horizontal',
      bottom: 0,
      left: 'center',
      itemWidth: 9,
      itemHeight: 9,
      icon: 'circle',
      textStyle: { ...baseText, fontSize: 11 },
      type: 'scroll',
    },
    series: [
      {
        type: 'pie',
        radius: ['48%', '72%'],
        center: ['50%', '43%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 5, borderColor: '#ffffff', borderWidth: 2 },
        label: { show: false },
        emphasis: { scale: true, scaleSize: 4 },
        data: rows.map((r) => ({ name: r.name, value: r.value })),
      },
    ],
  } as EChartsOption;
}

export function roseOption(items: DistItem[], valueLabel = 'Relationships'): EChartsOption {
  const rows = compactSlices(items, 8);
  return {
    color: PALETTE,
    tooltip: {
      trigger: 'item',
      backgroundColor: '#0f172a',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (p: unknown) => {
        const x = p as { name: string; value: number };
        return `<b>${x.name}</b><br/>${x.value.toLocaleString()} ${valueLabel}`;
      },
    },
    legend: {
      bottom: 0,
      left: 'center',
      itemWidth: 9,
      itemHeight: 9,
      icon: 'circle',
      textStyle: { ...baseText, fontSize: 11 },
      type: 'scroll',
    },
    series: [
      {
        type: 'pie',
        roseType: 'area',
        radius: ['16%', '72%'],
        center: ['50%', '44%'],
        itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 },
        label: { show: false },
        data: rows.map((r) => ({ name: r.name, value: r.value })),
      },
    ],
  } as EChartsOption;
}

export function areaOption(points: TimelinePoint[]): EChartsOption {
  return {
    grid: { left: 44, right: 20, top: 16, bottom: 46 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#0f172a',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: unknown) => {
        const p = (params as { axisValue: string; value: number }[])[0];
        return `<b>${p.axisValue}</b><br/>${p.value.toLocaleString()} reports`;
      },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((p) => p.label),
      axisLabel: { ...baseText, fontSize: 10, interval: 0, rotate: 24 },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      axisLabel: { ...baseText, formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)) },
      splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } },
    },
    series: [
      {
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        data: points.map((p) => p.value),
        lineStyle: { width: 3, color: '#2563eb' },
        itemStyle: { color: '#2563eb' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(37, 99, 235, 0.30)' },
              { offset: 1, color: 'rgba(37, 99, 235, 0.02)' },
            ],
          },
        },
      },
    ],
  } as EChartsOption;
}

export function heatmapOption(points: HeatPoint[]): EChartsOption {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const max = Math.max(1, ...points.map((p) => p.value));
  return {
    tooltip: {
      position: 'top',
      backgroundColor: '#0f172a',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (p: unknown) => {
        const x = p as { value: [number, number, number] };
        return `<b>${days[x.value[1]]} ${hours[x.value[0]]}:00 UTC</b><br/>${Number(x.value[2]).toLocaleString()} report(s)`;
      },
    },
    grid: { left: 42, right: 14, top: 8, bottom: 54 },
    xAxis: {
      type: 'category',
      data: hours,
      splitArea: { show: true },
      axisLabel: { ...baseText, fontSize: 9, interval: 1 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: days,
      inverse: true,
      splitArea: { show: true },
      axisLabel: { ...baseText, fontSize: 10, color: '#334155' },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    visualMap: {
      min: 0,
      max,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 4,
      itemWidth: 11,
      itemHeight: 70,
      text: ['High', 'Low'],
      textStyle: { color: '#64748b', fontSize: 10 },
      inRange: { color: ['#eef2f7', '#bae6fd', '#38bdf8', '#0369a1', '#0c4a6e'] },
    },
    series: [
      {
        type: 'heatmap',
        data: points.map((p) => [p.hour, p.dow, p.value]),
        itemStyle: { borderColor: '#ffffff', borderWidth: 2, borderRadius: 3 },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(15, 23, 42, 0.3)' } },
      },
    ],
  } as EChartsOption;
}

// Yellow-to-red targeting intensity ramp (low -> high).
// OpenCTI Community Edition LocationMiniMapTargets threat intensity colors.
export const MAP_RAMP = ['#fff59d', '#ffe082', '#ffb300', '#ffb74d', '#fb8c00', '#d95f00', '#e64a19', '#f44336', '#d32f2f', '#b71c1c'];

/** Pick the ramp colour for a country value relative to the dataset maximum. */
export function mapColor(value: number, max: number): string {
  if (value <= 0) return MAP_RAMP[0];
  const ratio = Math.sqrt(Math.max(0, Math.min(1, value / Math.max(1, max))));
  const idx = Math.max(0, Math.min(MAP_RAMP.length - 1, Math.round(ratio * (MAP_RAMP.length - 1))));
  return MAP_RAMP[idx];
}

export function mapOption(countries: DistItem[]): EChartsOption {
  ensureWorldMapRegistered();
  const max = Math.max(1, ...countries.map((c) => c.value));
  const total = Math.max(1, countries.reduce((sum, d) => sum + d.value, 0));
  const data: { name: string; value: number; displayName: string }[] = [];
  for (const c of countries) {
    const featureName = matchCountryFeature(c.name, c.aliases || []);
    if (featureName) data.push({ name: featureName, value: c.value, displayName: c.name });
  }
  return {
    backgroundColor: '#101923',
    animationDuration: 500,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: '#0f172a',
      borderWidth: 0,
      padding: [8, 11],
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (p: unknown) => {
        const x = p as { name: string; value?: number; data?: { displayName?: string; value?: number } };
        const value = Number(x.data?.displayName ? (x.value ?? x.data?.value ?? 0) : 0);
        if (!x.data || !x.data.displayName) return `<b>${x.name}</b><br/><span style="color:#94a3b8">No targeting data</span>`;
        const share = ((value / total) * 100).toFixed(1);
        return `<b>${x.data.displayName}</b><br/><span style="color:#fbbf24">◆</span> ${value.toLocaleString()} targeted victim(s) · ${share}% of total`;
      },
    },
    visualMap: {
      type: 'continuous',
      min: 1,
      max,
      left: 16,
      bottom: 18,
      itemWidth: 12,
      itemHeight: 130,
      calculable: true,
      realtime: false,
      text: ['High', 'Low'],
      textGap: 8,
       textStyle: { color: '#cbd5e1', fontSize: 10, fontWeight: 600 },
      inRange: { color: MAP_RAMP },
      formatter: (value: number) => Number(value).toLocaleString(),
    },
    series: [
      {
        name: 'Targeted countries',
        type: 'map',
        map: 'threatlens-world',
        roam: true,
        scaleLimit: { min: 0.9, max: 8 },
        zoom: 1.18,
        top: 8,
        bottom: 8,
        left: 4,
        right: 4,
        selectedMode: false,
        data,
        label: { show: false },
        itemStyle: {
           areaColor: '#1b2a3a',
           borderColor: '#53687b',
           borderWidth: 0.7,
           shadowColor: 'rgba(0, 0, 0, 0.35)',
          shadowBlur: 2,
        },
        emphasis: {
           label: { show: true, color: '#f8fafc', fontSize: 11, fontWeight: 700 },
          itemStyle: {
            areaColor: '#fff176',
            borderColor: '#0f172a',
            borderWidth: 1.6,
            shadowBlur: 14,
            shadowColor: 'rgba(15, 23, 42, 0.45)',
          },
        },
        select: { disabled: true },
      },
    ],
  } as EChartsOption;
}

export function describeMatch(countries: DistItem[]): { matched: number; total: number } {
  const matched = countries.filter((c) => matchCountryFeature(c.name, c.aliases || [])).length;
  return { matched, total: countries.length };
}
