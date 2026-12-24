import { useLayoutEffect, useRef, useState } from 'react';
import type { DistItem } from '../api';
import { goExplorer } from '../router';

const colors = ['#ef5149', '#b94ab7', '#f12a73', '#8452bc', '#5865b8',
  '#38a6f5', '#13c6df', '#8298a9', '#17b6ef', '#55b86c'];
const turn = 2 * Math.PI;
const xy = (angle: number, r: number) => [Math.sin(angle) * r, -Math.cos(angle) * r];

function wedge(start: number, end: number, outer: number, inner: number) {
  // Two half arcs also handle a single category covering the full circle.
  const mid = (start + end) / 2;
  const arc = (r: number, angle: number, sweep: number) => `A${r} ${r} 0 0 ${sweep} ${xy(angle, r)}`;
  const outside = `M${xy(start, outer)}${arc(outer, mid, 1)}${arc(outer, end, 1)}`;
  return outside + (inner ? `L${xy(end, inner)}${arc(inner, mid, 0)}${arc(inner, start, 0)}Z` : 'L0 0Z');
}

function radialStep(max: number, rings: number) {
  const rough = max / rings;
  const unit = 10 ** Math.floor(Math.log10(rough));
  return Math.max(1, Math.ceil(([1, 2, 2.5, 5, 10].find(n => n * unit >= rough) ?? 10) * unit));
}

export default function RadialChart({ items, kind, height = '100%' }: {
  items: DistItem[]; kind: 'sectors' | 'malware'; height?: number | string;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const polar = kind === 'malware';
  const rows = items.filter(item => item.value > 0);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  useLayoutEffect(() => {
    if (!plot.current) return;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      setSize(Math.floor(Math.min(width, height)));
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [!!total]);
  if (!total) return <div className="empty-cell">No data available</div>;

  const font = Math.min(14, Math.max(9, size / 26));
  const radius = Math.max(1, size / 2 - (polar ? font + 2 : 3));
  const max = Math.max(...rows.map(row => row.value));
  const step = radialStep(max, radius < 68 ? 3 : 4);
  const rings = Math.ceil(max / step);
  const percentage = (value: number) => `${(100 * value / total).toFixed(1)}%`;
  const selected = active === null ? null : rows[active];
  const unit = polar ? 'relationships' : 'targeted victims';
  const hover = (index: number) => ({
    onMouseEnter: () => setActive(index),
    onMouseLeave: () => setActive(null),
    onClick: () => goExplorer(kind, rows[index].name),
  });
  let angle = 0;
  return <div className="radial-chart" data-chart={kind} style={{ height }}>
    <div className="radial-plot" ref={plot}>
      {size > 0 && <svg width={size} height={size} viewBox={`${-size/2} ${-size/2} ${size} ${size}`}
        aria-label={polar ? 'Malware relationships by family' : 'Share of targeted victims by sector'}>
        {polar && <g className="radial-grid">
          {Array.from({ length: rings }, (_, i) => <circle key={i} r={radius * (i+1) / rings} />)}
          {rows.map((row, i) => {
            const [x, y] = xy(turn * i / rows.length, radius);
            return <line key={row.name} x2={x} y2={y} />;
          })}
        </g>}
        {rows.map(({ name, value }, i) => {
          const start = angle;
          angle += turn * (polar ? 1 / rows.length : value / total);
          const color = colors[i % colors.length];
          const inner = polar ? 0 : radius * .7;
          const outer = polar ? radius * value / (step * rings) : radius;
          const mid = (start + angle) / 2;
          const [x, y] = xy(mid, radius * .85);
          const label = percentage(value);
          const labelSize = Math.min(font, radius * .26, (angle - start) * radius * .74 / (label.length * .6));
          return <g key={name} {...hover(i)} style={{ cursor: 'pointer' }}>
            <path d={wedge(start, angle, outer, inner)} fill={color}
              fillOpacity={polar ? (active === i ? .48 : .22) : 1}
              stroke={polar ? color : '#0c172a'} strokeWidth={active === i ? 2.4 : 1.45}
              style={{ filter: active === i ? 'brightness(1.18)' : undefined }} />
            {!polar && labelSize >= 7 && <text className="slice-value" x={x} y={y}
              fontSize={Math.max(8, labelSize)}>{label}</text>}
          </g>;
        })}
        {polar && Array.from({ length: rings }, (_, i) =>
          <text key={i} className="radial-tick" y={-radius * (i+1) / rings - 2}
            fontSize={font}>{((i+1) * step).toLocaleString()}</text>)}
      </svg>}
      {selected && <div className="radial-tooltip" role="tooltip">
        <strong>{selected.name}</strong>
        <span>{selected.value.toLocaleString()} {unit} · {percentage(selected.value)}</span>
      </div>}
    </div>
    <div className="radial-legend" aria-label={`${kind} legend`}>
      {rows.map((row, i) => <button type="button" key={row.name} {...hover(i)}
        onFocus={() => setActive(i)} onBlur={() => setActive(null)}
        className={active === i ? 'highlight' : ''}
        aria-label={`${row.name}: ${row.value} ${unit}, ${percentage(row.value)}`}>
        <i style={{ background: colors[i % colors.length] }} />{row.name}
      </button>)}
    </div>
  </div>;
}
