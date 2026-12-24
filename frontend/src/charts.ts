import type { EChartsOption } from 'echarts';
import type { DistItem, HeatPoint, TimelinePoint } from './api';
import { ensureWorldMapRegistered, matchCountryFeature } from './world';

export const PALETTE = ['#2563eb', '#7c3aed', '#0891b2', '#f59e0b', '#e11d48', '#059669', '#ea580c', '#4f46e5', '#0d9488', '#db2777'];

interface ChartTheme {
  dark: boolean;
  text: string;
  strongText: string;
  muted: string;
  gridLine: string;
  axisLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  border: string;
  legend: string;
  palette: string[];
}

function chartTheme(dark: boolean): ChartTheme {
  return dark ? {
    dark: true,
    text: '#c7d7ec',
    strongText: '#f3f8ff',
    muted: '#9db2cc',
    gridLine: 'rgba(125,150,190,.20)',
    axisLine: '#40546f',
    tooltipBg: '#081321',
    tooltipBorder: 'rgba(125,211,252,.50)',
    tooltipText: '#f8fbff',
    border: '#f4f9ff',
    legend: '#dbe8f8',
    palette: ['#60a5fa', '#a78bfa', '#22d3ee', '#fbbf24', '#fb7185', '#34d399', '#fb923c', '#818cf8', '#2dd4bf', '#f472b6'],
  } : {
    dark: false,
    text: '#475569',
    strongText: '#0f172a',
    muted: '#64748b',
    gridLine: 'rgba(148,163,184,.28)',
    axisLine: '#cbd5e1',
    tooltipBg: '#0f172a',
    tooltipBorder: 'rgba(56,189,248,.40)',
    tooltipText: '#f8fafc',
    border: '#ffffff',
    legend: '#475569',
    palette: PALETTE,
  };
}

function rgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(value)) return hex;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char] || char));
}

function percent(value: number, total: number): string {
  return total > 0 ? ((value / total) * 100).toFixed(1) : '0.0';
}

function tooltipBase(theme: ChartTheme) {
  return {
    backgroundColor: theme.tooltipBg,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
    padding: [9, 12] as [number, number],
    textStyle: { color: theme.tooltipText, fontSize: 12, fontFamily: 'Inter, system-ui, sans-serif' },
    extraCssText: 'border-radius:10px;box-shadow:0 12px 32px rgba(2,8,23,.34);backdrop-filter:blur(4px);',
  };
}

function dot(color?: string): string {
  return color ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px"></span>` : '';
}

function legendBase(theme: ChartTheme) {
  return {
    orient: 'horizontal' as const,
    bottom: 0,
    left: 'center' as const,
    itemWidth: 10,
    itemHeight: 10,
    itemGap: 14,
    icon: 'circle' as const,
    type: 'scroll' as const,
    pageIconColor: theme.text,
    pageIconInactiveColor: theme.axisLine,
    pageTextStyle: { color: theme.legend },
    textStyle: { color: theme.legend, fontSize: 11, fontWeight: 600, fontFamily: 'Inter, system-ui, sans-serif' },
  };
}

export function barOption(items: DistItem[], color = '#3b82f6', valueLabel = 'Events', dark = false): EChartsOption {
  const theme = chartTheme(dark);
  const rows = items.slice(0, 10).slice().reverse();
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const max = Math.max(1, ...rows.map((row) => row.value));
  return {
    animationDuration: 600,
    grid: { left: 168, right: 64, top: 10, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: dark ? 'rgba(148,197,255,.08)' : 'rgba(30,64,175,.06)' } },
      ...tooltipBase(theme),
      formatter: (params: unknown) => {
        const p = (params as { name: string; value: number }[])[0];
        return `<div style="font-weight:700;margin-bottom:4px">${dot(color)}${escapeHtml(p.name)}</div>`
          + `<b>${Number(p.value).toLocaleString()}</b> ${valueLabel} · ${percent(Number(p.value), total)}%`;
      },
    },
    xAxis: {
      type: 'value',
      max: Math.ceil(max * 1.16),
      axisLabel: { color: theme.muted, fontSize: 11, fontWeight: 600, formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)) },
      splitLine: { lineStyle: { color: theme.gridLine, type: 'dashed' } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: rows.map((row) => row.name),
      axisLabel: { color: theme.strongText, fontSize: 11.5, fontWeight: 600, width: 150, overflow: 'truncate' },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: rows.map((row) => ({
          value: row.value,
          itemStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 1, y2: 0,
              colorStops: [
                { offset: 0, color: rgba(color, theme.dark ? 0.42 : 0.30) },
                { offset: 0.55, color: rgba(color, 0.86) },
                { offset: 1, color },
              ],
            },
            borderColor: theme.border,
            borderWidth: 1.2,
            borderRadius: [0, 9, 9, 0],
            shadowColor: rgba(color, theme.dark ? 0.42 : 0.28),
            shadowBlur: 10,
            shadowOffsetY: 2,
          },
        })),
        barWidth: 18,
        showBackground: true,
        backgroundStyle: { color: dark ? 'rgba(148,163,184,.08)' : 'rgba(148,163,184,.12)', borderRadius: [0, 9, 9, 0] },
        itemStyle: { borderRadius: [0, 9, 9, 0], borderColor: theme.border, borderWidth: 1.2 },
        label: {
          show: true,
          position: 'right',
          distance: 8,
          color: theme.strongText,
          fontWeight: 700,
          fontSize: 11,
          formatter: (p: unknown) => Number((p as { value: number }).value).toLocaleString(),
        },
        emphasis: {
          itemStyle: { opacity: 1, shadowBlur: 16, shadowColor: rgba(color, 0.60) },
          label: { fontWeight: 800 },
        },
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

export function donutOption(items: DistItem[], valueLabel = 'Events', maxSlices = 7, dark = false): EChartsOption {
  const theme = chartTheme(dark);
  const rows = compactSlices(items, maxSlices);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return {
    color: theme.palette,
    tooltip: {
      trigger: 'item',
      ...tooltipBase(theme),
      formatter: (p: unknown) => {
        const x = p as { name: string; value: number; percent: number; color?: string };
        return `<div style="font-weight:700;margin-bottom:4px">${dot(x.color)}${escapeHtml(x.name)}</div>`
          + `<b>${Number(x.value).toLocaleString()}</b> ${valueLabel} · <b>${x.percent}%</b>`;
      },
    },
    legend: {
      ...legendBase(theme),
      formatter: (name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name),
    },
    graphic: [
      {
        type: 'text', left: 'center', top: '31%', silent: true,
        style: { text: total.toLocaleString(), fill: theme.strongText, fontSize: 22, fontWeight: 800, fontFamily: 'Inter, system-ui, sans-serif', textAlign: 'center' },
      },
      {
        type: 'text', left: 'center', top: '41%', silent: true,
        style: { text: valueLabel.toUpperCase(), fill: theme.muted, fontSize: 9, fontWeight: 700, fontFamily: 'Inter, system-ui, sans-serif', textAlign: 'center' },
      },
    ],
    series: [
      {
        name: valueLabel,
        type: 'pie',
        radius: ['50%', '76%'],
        center: ['50%', '44%'],
        startAngle: 100,
        minAngle: 3,
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 8,
          borderColor: theme.border,
          borderWidth: 2.5,
          opacity: 0.93,
        },
        label: {
          show: true,
          position: 'inside',
          formatter: (p: unknown) => {
            const slice = p as { percent: number };
            return slice.percent >= 6 ? `${Math.round(slice.percent)}%` : '';
          },
          color: '#ffffff',
          fontSize: 11,
          fontWeight: 800,
          textBorderColor: 'rgba(15,23,42,.55)',
          textBorderWidth: 2,
        },
        labelLine: { show: false },
        emphasis: {
          scale: true,
          scaleSize: 7,
          itemStyle: { opacity: 1, borderWidth: 3, shadowBlur: 18, shadowColor: 'rgba(56,189,248,.38)' },
        },
        data: rows.map((row) => ({ name: row.name, value: row.value })),
      },
      {
        type: 'pie',
        silent: true,
        radius: ['47%', '48%'],
        center: ['50%', '44%'],
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { color: dark ? 'rgba(148,197,255,.28)' : 'rgba(37,99,235,.16)', borderWidth: 0 },
        data: [{ value: 1, name: '' }],
      },
    ],
  } as EChartsOption;
}

export function roseOption(items: DistItem[], valueLabel = 'Relationships', dark = false): EChartsOption {
  const theme = chartTheme(dark);
  const rows = compactSlices(items, 8);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return {
    color: theme.palette,
    tooltip: {
      trigger: 'item',
      ...tooltipBase(theme),
      formatter: (p: unknown) => {
        const x = p as { name: string; value: number; color?: string };
        return `<div style="font-weight:700;margin-bottom:4px">${dot(x.color)}${escapeHtml(x.name)}</div>`
          + `<b>${Number(x.value).toLocaleString()}</b> ${valueLabel} · ${percent(Number(x.value), total)}%`;
      },
    },
    legend: {
      ...legendBase(theme),
      formatter: (name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name),
    },
    series: [
      {
        name: valueLabel,
        type: 'pie',
        roseType: 'radius',
        radius: ['18%', '74%'],
        center: ['50%', '43%'],
        startAngle: 90,
        minAngle: 3,
        itemStyle: {
          borderRadius: 7,
          borderColor: theme.border,
          borderWidth: 2.5,
          opacity: 0.92,
          shadowColor: 'rgba(2,8,23,.22)',
          shadowBlur: 8,
        },
        label: {
          show: true,
          position: 'inside',
          formatter: (p: unknown) => {
            const slice = p as { percent: number };
            return slice.percent >= 7 ? `${Math.round(slice.percent)}%` : '';
          },
          color: '#ffffff',
          fontSize: 10.5,
          fontWeight: 800,
          textBorderColor: 'rgba(15,23,42,.55)',
          textBorderWidth: 2,
        },
        labelLine: { show: false },
        emphasis: {
          scale: true,
          scaleSize: 8,
          itemStyle: { opacity: 1, borderWidth: 3, shadowBlur: 18, shadowColor: 'rgba(236,72,153,.40)' },
        },
        data: rows.map((row) => ({ name: row.name, value: row.value })),
      },
    ],
  } as EChartsOption;
}

export function areaOption(points: TimelinePoint[], dark = false): EChartsOption {
  const theme = chartTheme(dark);
  return {
    animationDuration: 650,
    grid: { left: 46, right: 22, top: 18, bottom: 48 },
    tooltip: {
      trigger: 'axis',
      ...tooltipBase(theme),
      formatter: (params: unknown) => {
        const p = (params as { axisValue: string; value: number; color?: string }[])[0];
        return `<div style="font-weight:700;margin-bottom:4px">${dot(p.color)}${escapeHtml(p.axisValue)}</div>`
          + `<b>${Number(p.value).toLocaleString()}</b> reports`;
      },
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((point) => point.label),
      axisLabel: { color: theme.muted, fontSize: 10, fontWeight: 600, interval: 0, rotate: 24 },
      axisLine: { lineStyle: { color: theme.axisLine } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: theme.muted, fontSize: 11, formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)) },
      splitLine: { lineStyle: { color: theme.gridLine, type: 'dashed' } },
    },
    series: [
      {
        type: 'line',
        smooth: 0.35,
        symbol: 'circle',
        symbolSize: 7,
        data: points.map((point) => point.value),
        lineStyle: {
          width: 3.5,
          color: {
            type: 'linear', x: 0, y: 0, x2: 1, y2: 0,
            colorStops: [
              { offset: 0, color: '#22d3ee' },
              { offset: 0.55, color: '#6366f1' },
              { offset: 1, color: '#ec4899' },
            ],
          },
          shadowColor: dark ? 'rgba(99,102,241,.55)' : 'rgba(99,102,241,.30)',
          shadowBlur: 10,
          shadowOffsetY: 3,
        },
        itemStyle: { color: '#6366f1', borderColor: theme.border, borderWidth: 2 },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: dark ? 'rgba(99,102,241,.48)' : 'rgba(99,102,241,.32)' },
              { offset: 0.55, color: dark ? 'rgba(34,211,238,.20)' : 'rgba(34,211,238,.14)' },
              { offset: 1, color: 'rgba(34,211,238,.01)' },
            ],
          },
        },
        emphasis: { scale: 1.4, itemStyle: { color: '#ec4899', borderColor: theme.border } },
      },
    ],
  } as EChartsOption;
}

export function heatmapOption(points: HeatPoint[], dark = false): EChartsOption {
  const theme = chartTheme(dark);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const max = Math.max(1, ...points.map((point) => point.value));
  const palette = dark
    ? ['#12263c', '#0e7490', '#06b6d4', '#6366f1', '#ec4899']
    : ['#eff6ff', '#bae6fd', '#22d3ee', '#6366f1', '#db2777'];
  return {
    tooltip: {
      position: 'top',
      ...tooltipBase(theme),
      formatter: (p: unknown) => {
        const x = p as { value: [number, number, number] };
        return `<b>${days[x.value[1]]} ${hours[x.value[0]]}:00 UTC</b><br/>`
          + `${Number(x.value[2]).toLocaleString()} report(s) · ${percent(Number(x.value[2]), max)}% of peak`;
      },
    },
    grid: { left: 42, right: 14, top: 10, bottom: 56 },
    xAxis: {
      type: 'category',
      data: hours,
      splitArea: { show: true, areaStyle: { color: dark ? ['rgba(30,48,72,.25)', 'rgba(16,30,48,.25)'] : ['rgba(241,245,249,.55)', 'rgba(255,255,255,.20)'] } },
      axisLabel: { color: theme.muted, fontSize: 9, interval: 1, fontWeight: 600 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: days,
      inverse: true,
      splitArea: { show: true, areaStyle: { color: dark ? ['rgba(30,48,72,.25)', 'rgba(16,30,48,.25)'] : ['rgba(241,245,249,.55)', 'rgba(255,255,255,.20)'] } },
      axisLabel: { color: theme.strongText, fontSize: 10, fontWeight: 600 },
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
      textStyle: { color: theme.muted, fontSize: 10, fontWeight: 600 },
      inRange: { color: palette },
    },
    series: [
      {
        type: 'heatmap',
        data: points.map((point) => [point.hour, point.dow, point.value]),
        itemStyle: {
          borderColor: dark ? 'rgba(226,240,255,.36)' : '#ffffff',
          borderWidth: 2,
          borderRadius: 4,
          opacity: 0.94,
        },
        emphasis: { itemStyle: { borderColor: theme.border, borderWidth: 2, shadowBlur: 12, shadowColor: 'rgba(56,189,248,.45)' } },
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
  const max = Math.max(1, ...countries.map((country) => country.value));
  const total = Math.max(1, countries.reduce((sum, country) => sum + country.value, 0));
  const data: { name: string; value: number; displayName: string }[] = [];
  for (const country of countries) {
    const featureName = matchCountryFeature(country.name, country.aliases || []);
    if (featureName) data.push({ name: featureName, value: country.value, displayName: country.name });
  }
  return {
    backgroundColor: '#101923',
    animationDuration: 500,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: '#0f172a',
      borderColor: 'rgba(125,211,252,.40)',
      borderWidth: 1,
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
  const matched = countries.filter((country) => matchCountryFeature(country.name, country.aliases || [])).length;
  return { matched, total: countries.length };
}
