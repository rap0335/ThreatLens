import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import { useTheme } from '../theme';

const DARK_CHART_COLORS: Record<string, string> = {
  '#475569': '#b7c7dc',
  '#334155': '#dce7f7',
  '#64748b': '#a9bbd3',
  '#e2e8f0': '#334760',
  '#cbd5e1': '#526581',
  '#eef2f7': '#25374e',
  '#ffffff': '#152238',
  '#fff': '#152238',
};

function themedOption(value: unknown): unknown {
  if (typeof value === 'string') return DARK_CHART_COLORS[value.toLowerCase()] ?? value;
  if (Array.isArray(value)) return value.map(themedOption);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, themedOption(entry)]));
  }
  return value;
}

interface EChartProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  onClick?: (params: unknown) => void;
}

export default function EChart({ option, height = 320, className, onClick }: EChartProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const handleClick = (params: unknown) => clickRef.current?.(params);
    chart.on('click', handleClick);
    const resize = () => chart.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      chart.off('click', handleClick);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(theme === 'dark' ? themedOption(option) as EChartsOption : option,
      { notMerge: true, lazyUpdate: false });
  }, [option, theme]);

  return <div ref={containerRef} className={className} style={{ width: '100%', height }} />;
}
