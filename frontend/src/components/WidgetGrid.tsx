import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { GripHorizontal } from 'lucide-react';
import type { GridLayoutItem } from '../api';

interface Constraints {
  minW?: number;
  minH?: number;
}

interface Props {
  items: GridLayoutItem[];
  onChange: (items: GridLayoutItem[]) => void;
  renderItem: (id: string) => ReactNode;
  constraints?: Record<string, Constraints>;
  cols?: number;
  rowHeight?: number;
  gap?: number;
  className?: string;
}

type Handle = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface Interaction {
  type: 'move' | 'resize';
  id: string;
  handle?: Handle;
  startX: number;
  startY: number;
  startItem: GridLayoutItem;
  stepX: number;
  stepY: number;
  original: GridLayoutItem[];
}

const HANDLES: Handle[] = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function overlaps(a: GridLayoutItem, b: GridLayoutItem): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Place the active widget at its requested rectangle, then push any colliding
 * widgets downwards until the whole grid is collision-free. The original
 * layout is never mutated, so dragging back restores the starting arrangement.
 */
function resolveLayout(base: GridLayoutItem[], rect: GridLayoutItem, cols: number): GridLayoutItem[] {
  const w = clamp(rect.w, 1, cols);
  const moved: GridLayoutItem = {
    ...rect,
    w,
    x: clamp(rect.x, 0, cols - w),
    y: Math.max(0, rect.y),
  };
  const others = base.filter((item) => item.id !== moved.id).map((item) => ({ ...item }));
  let changed = true;
  let guard = 0;
  while (changed && guard < 600) {
    changed = false;
    guard += 1;
    for (const item of others) {
      if (overlaps(item, moved)) {
        item.y = moved.y + moved.h;
        changed = true;
      }
    }
    others.sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 0; i < others.length; i += 1) {
      for (let j = 0; j < i; j += 1) {
        if (overlaps(others[i], others[j])) {
          others[i].y = others[j].y + others[j].h;
          changed = true;
        }
      }
    }
  }
  return [moved, ...others];
}

function sameLayout(a: GridLayoutItem[], b: GridLayoutItem[]): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((item) => [item.id, item]));
  return a.every((item) => {
    const other = byId.get(item.id);
    return other && other.x === item.x && other.y === item.y
      && other.w === item.w && other.h === item.h;
  });
}

export default function WidgetGrid({
  items, onChange, renderItem, constraints = {}, cols = 12, rowHeight = 36, gap = 14, className = '',
}: Props) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), [items]);

  const startInteraction = (event: ReactPointerEvent<HTMLElement>, id: string,
    type: 'move' | 'resize', handle?: Handle) => {
    if (event.button !== 0 || cancel.current) return;
    const target = event.target as HTMLElement;
    const fromHandle = Boolean(target.closest('.grid-drag-handle'));
    if (type === 'move' && !fromHandle) {
      if (target.closest('button,a,input,select,textarea,label')) return;
      const header = target.closest('.panel-head, .source-strip-head, .coverage-panel-head');
      if (!header) return;
    }
    const grid = gridRef.current;
    const startItem = items.find((item) => item.id === id);
    if (!grid || !startItem) return;
    const rect = grid.getBoundingClientRect();
    if (!rect.width) return;
    event.preventDefault();
    event.stopPropagation();
    const colWidth = (rect.width - gap * (cols - 1)) / cols;
    const stepX = colWidth + gap;
    const stepY = rowHeight + gap;
    const original = items;
    const interaction: Interaction = {
      type, id, handle, startX: event.clientX, startY: event.clientY,
      startItem: { ...startItem }, stepX, stepY, original,
    };
    const preview = document.createElement('div');
    preview.className = 'grid-preview';
    grid.appendChild(preview);
    document.body.classList.add('grid-interacting');
    let pending = startItem;
    let frame = 0;
    let pointer = event.nativeEvent;
    const paint = () => {
      frame = 0;
      const bounds = grid.getBoundingClientRect();
      const dx = (pointer.clientX - interaction.startX + rect.left - bounds.left) / interaction.stepX;
      const dy = (pointer.clientY - interaction.startY + rect.top - bounds.top) / interaction.stepY;
      const start = interaction.startItem;
      let rectNext: GridLayoutItem;

      if (interaction.type === 'move') {
        const desiredX = clamp(Math.round(start.x + dx), 0, cols - start.w);
        const desiredY = clamp(Math.round(start.y + dy), 0, 400);
        rectNext = { ...start, x: desiredX, y: desiredY };
      } else {
        const limits = constraints[id] || {};
        const minW = Math.min(cols, limits.minW ?? 2);
        const minH = limits.minH ?? 2;
        const handleName = interaction.handle || 'se';
        let x = start.x;
        let y = start.y;
        let w = start.w;
        let h = start.h;
        const dxSteps = Math.round(dx);
        const dySteps = Math.round(dy);
        if (handleName.includes('e')) w = clamp(start.w + dxSteps, minW, cols - start.x);
        if (handleName.includes('w')) {
          const right = start.x + start.w;
          x = clamp(start.x + dxSteps, 0, right - minW);
          w = right - x;
        }
        if (handleName.includes('s')) h = clamp(start.h + dySteps, minH, 80);
        if (handleName.includes('n')) {
          const bottom = start.y + start.h;
          y = clamp(start.y + dySteps, 0, bottom - minH);
          h = bottom - y;
        }
        rectNext = { ...start, x, y, w, h };
      }
      pending = rectNext;
      const { x, y, w, h } = pending;
      preview.style.transform = `translate3d(${x * stepX}px,${y * stepY}px,0)`;
      preview.style.width = `${w * stepX - gap}px`;
      preview.style.height = `${h * stepY - gap}px`;
      preview.textContent = `${w} × ${h}`;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      pointer = e;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cleanup(); };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      preview.remove();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', cleanup);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      cancel.current = null;
      document.body.classList.remove('grid-interacting');
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      pointer = e;
      cancelAnimationFrame(frame);
      paint();
      cleanup();
      const final = resolveLayout(original, pending, cols);
      if (!sameLayout(final, original)) onChange(final.map((item) => ({ ...item })));
    };

    cancel.current = cleanup;
    paint();
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', cleanup);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
  };

  return (
    <div
      ref={gridRef}
      className={`command-grid ${className}`}
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridAutoRows: `${rowHeight}px`,
        gap: `${gap}px`,
      }}
    >
      {items.map((item) => {
        return (
          <div
            key={item.id}
            className="grid-widget"
            style={{ gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` }}
          >
            <div className="grid-widget-inner">
              <div className="grid-widget-content" onPointerDown={(event) => startInteraction(event, item.id, 'move')}>
                {renderItem(item.id)}
              </div>
              <button
                type="button"
                className="grid-drag-handle"
                aria-label="Move widget"
                title="Drag to move"
                onPointerDown={(event) => startInteraction(event, item.id, 'move')}
              >
                <GripHorizontal size={14} />
              </button>
              {HANDLES.map((handle) => (
                <span
                  key={handle}
                  className={`grid-resize-handle ${handle}`}
                  onPointerDown={(event) => startInteraction(event, item.id, 'resize', handle)}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
