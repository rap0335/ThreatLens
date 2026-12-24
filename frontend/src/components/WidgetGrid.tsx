import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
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
  const layoutRef = useRef<GridLayoutItem[]>(items);
  const interactingRef = useRef(false);
  const [layout, setLayout] = useState<GridLayoutItem[]>(items);
  const [active, setActive] = useState<{ id: string; type: 'move' | 'resize' } | null>(null);

  useEffect(() => {
    if (interactingRef.current) return;
    layoutRef.current = items;
    setLayout(items);
  }, [items]);

  const applyLayout = (next: GridLayoutItem[]) => {
    const current = layoutRef.current;
    if (sameLayout(current, next)) return;
    layoutRef.current = next;
    setLayout(next);
  };

  const startInteraction = (event: ReactPointerEvent<HTMLElement>, id: string,
    type: 'move' | 'resize', handle?: Handle) => {
    if (event.button !== 0 || interactingRef.current) return;
    const target = event.target as HTMLElement;
    const fromHandle = Boolean(target.closest('.grid-drag-handle'));
    if (type === 'move' && !fromHandle) {
      if (target.closest('button,a,input,select,textarea,label')) return;
      const header = target.closest('.panel-head, .source-strip-head, .coverage-panel-head');
      if (!header) return;
    }
    const grid = gridRef.current;
    const startItem = layoutRef.current.find((item) => item.id === id);
    if (!grid || !startItem) return;
    const rect = grid.getBoundingClientRect();
    if (!rect.width) return;
    event.preventDefault();
    event.stopPropagation();
    const colWidth = (rect.width - gap * (cols - 1)) / cols;
    const stepX = colWidth + gap;
    const stepY = rowHeight + gap;
    const original = layoutRef.current.map((item) => ({ ...item }));
    const interaction: Interaction = {
      type, id, handle, startX: event.clientX, startY: event.clientY,
      startItem: { ...startItem }, stepX, stepY, original,
    };
    interactingRef.current = true;
    setActive({ id, type });
    document.body.classList.add('grid-interacting');

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - interaction.startX) / interaction.stepX;
      const dy = (moveEvent.clientY - interaction.startY) / interaction.stepY;
      const start = interaction.startItem;
      let rectNext: GridLayoutItem;

      if (interaction.type === 'move') {
        const desiredX = clamp(Math.round(start.x + dx), 0, cols - start.w);
        const desiredY = clamp(Math.round(start.y + dy), 0, 400);
        rectNext = { ...start, x: desiredX, y: desiredY };
        applyLayout(resolveLayout(interaction.original, rectNext, cols));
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
        applyLayout(resolveLayout(interaction.original, rectNext, cols));
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      interactingRef.current = false;
      setActive(null);
      document.body.classList.remove('grid-interacting');
    };

    const onUp = () => {
      cleanup();
      const final = layoutRef.current;
      if (!sameLayout(final, original)) onChange(final.map((item) => ({ ...item })));
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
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
      {layout.map((item) => {
        const isActive = active?.id === item.id;
        return (
          <div
            key={item.id}
            className={`grid-widget${isActive ? ` active ${active.type}` : ''}`}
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
