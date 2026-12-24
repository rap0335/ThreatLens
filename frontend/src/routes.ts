import atlas from 'world-atlas/countries-50m.json';
// @ts-expect-error topojson-client ships without declarations
import { feature } from 'topojson-client';

type Coord = [number, number];
type Polygon = Coord[][];
type Shape = { properties: { name: string }; geometry:
  { type: 'Polygon'; coordinates: Polygon } | { type: 'MultiPolygon'; coordinates: Polygon[] } };
type Place = { name: string; coord: Coord };
interface View {
  project(p: Coord): { x: number; y: number };
  queryRenderedFeatures(box: Coord | [Coord, Coord], options: { layers: string[] }): unknown[];
  loaded(): boolean;
  isMoving(): boolean;
  on(event: 'move', handler: () => void): unknown;
  off(event: 'move', handler: () => void): unknown;
  resize(): unknown;
  getCenter(): { toArray(): number[] };
  getZoom(): number;
  jumpTo(options: { center: Coord; zoom: number }): unknown;
}

// Sample polygon bounding boxes with rejection. Weight by approximate land
// area, mixed with uniform country selection so small islands get turns too.
function buildLand() {
  const shapes: Shape[] = feature(atlas, atlas.objects.countries).features;
  return shapes.filter(s => s.properties.name !== 'Antarctica').map(({ properties, geometry }) => {
    let area = 0;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const parts = polygons.map(rings => {
      let west = 180, east = -180, south = 90, north = -90;
      for (const [x, y] of rings[0]) {
        west = Math.min(x, west); east = Math.max(x, east);
        south = Math.min(y, south); north = Math.max(y, north);
      }
      area += (east - west) * (north - south) * Math.cos((south + north) * Math.PI / 360);
      return { rings, west, east, south, north, end: area };
    });
    return { name: properties.name, area, parts };
  }).filter(c => c.area > 0);
}
let land: ReturnType<typeof buildLand>;
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
function inside(ring: Coord[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) hit = !hit;
  }
  return hit;
}
export function randomPlace(exclude?: string): Place {
  land ??= buildLand();
  const total = land.reduce((sum, c) => sum + c.area, 0);
  for (;;) {
    let ticket = Math.random() * total;
    const country = Math.random() < .3 ? pick(land) : land.find(c => (ticket -= c.area) <= 0)!;
    if (!country || country.name === exclude) continue;
    const target = Math.random() * country.area;
    const { rings, west, east, north, south } = country.parts.find(p => p.end > target)!;
    const x = west + Math.random() * (east - west), y = south + Math.random() * (north - south);
    if (inside(rings[0], x, y) && !rings.some((ring, i) => i && inside(ring, x, y))) {
      return { name: country.name, coord: [x, y] };
    }
  }
}
// Match the actual tile resolution. An atlas island can be smaller than a
// pixel, and inland water is not always a hole in the country outline.
export function visibleLand(map: View, coord: Coord, width: number, height: number) {
  const { x, y } = map.project(coord);
  if (!(x >= 9 && x <= width - 9 && y >= 9 && y <= height - 9)) return false;
  const pad = Math.min(4, width / 150);
  return map.queryRenderedFeatures([x, y], { layers: ['earth'] }).length > 0 &&
    !map.queryRenderedFeatures([[x-pad, y-pad], [x+pad, y+pad]], { layers: ['water'] }).length;
}
function route(start: number, from: Place, to: Place, distance: number) {
  return { from, to, start, duration: 1900 + Math.min(distance * 3, 2300) + Math.random() * 950,
    bend: (.12 + Math.random() * .21) * (Math.random() < .5 ? -1 : 1),
    color: pick(['#ff5548', '#ff8d32', '#ffcd46', '#ff4358']) };
}
type Route = ReturnType<typeof route>;
function rank(routes: Route[], key: 'from' | 'to') {
  const counts = new Map<string, number>();
  for (const r of routes) counts.set(r[key].name, (counts.get(r[key].name) ?? 0) + 1);
  return Array.from(counts, ([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value).slice(0, 6)
    .map((r, i) => ({ ...r, color: ['#ff6459','#ff9043','#ffc454'][i % 3] }));
}
function summary(routes: Route[], total: number) {
  return { total, origins: rank(routes, 'from'), destinations: rank(routes, 'to'),
    feed: routes.slice(0, 3).map(r => ({ from: r.from.name, to: r.to.name, color: r.color })) };
}
export type Summary = ReturnType<typeof summary>;

export function animate(map: View, canvas: HTMLCanvasElement, container: HTMLElement,
  update: (data: Summary) => void) {
  const ctx = canvas.getContext('2d')!;
  const routes: Route[] = [], history: Route[] = [];
  let total = 0, last = 0, frame = 0, visible = false;
  let origin: Place | undefined, retry = 0, misses = 0;
  const invalidate = () => {
    routes.length = 0;
    origin = undefined;
    misses = retry = 0;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  map.on('move', invalidate);
  update(summary(history, total));
  function draw(time: number) {
    frame = requestAnimationFrame(draw);
    if (time - last < 32 || document.body.classList.contains('grid-interacting') ||
        container.closest('.react-draggable-dragging,.react-resizable-resizing')) return;
    last = time;
    const rect = canvas.getBoundingClientRect(), base = container.getBoundingClientRect();
    const { width, height } = rect;
    const ratio = Math.min(1.5, devicePixelRatio);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(base.left - rect.left, base.top - rect.top);
    if (map.isMoving()) return;
    for (let i = routes.length - 1; i >= 0; i--) {
      if (time >= routes[i].start + routes[i].duration) routes.splice(i, 1);
    }
    const limit = Math.min(14, Math.max(6, Math.round(base.width / 65)));
    // Bound feature queries per frame; a zoomed ocean view may have no land.
    if (routes.length < limit && time >= retry && map.loaded()) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const point = randomPlace(origin?.name);
        if (!visibleLand(map, point.coord, base.width, base.height)) continue;
        if (!origin) { origin = point; continue; }
        const a = map.project(origin.coord), b = map.project(point.coord);
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance < Math.min(80, base.width * .14)) continue;
        const next = route(time, origin, point, distance);
        if (total < limit) next.start -= Math.random() * next.duration * .7;
        routes.push(next);
        history.unshift(next);
        history.length = Math.min(history.length, 100);
        update(summary(history, ++total));
        origin = undefined;
        misses = 0;
        retry = time + 85 + Math.random() * 100;
        break;
      }
      if (time >= retry && ++misses >= 12) {
        origin = undefined;
        retry = time + 500;
        misses = 0;
      }
    }
    ctx.lineCap = 'round';
    for (const r of routes) {
      const t = Math.max(0, (time - r.start) / r.duration);
      const a = map.project(r.from.coord), b = map.project(r.to.coord);
      const dx = b.x - a.x, dy = b.y - a.y;
      const cx = Math.max(6, Math.min(base.width - 6, (a.x + b.x) / 2 - dy * r.bend));
      const cy = Math.max(6, Math.min(base.height - 6, (a.y + b.y) / 2 + dx * r.bend));
      const fade = Math.min(1, t * 12, (1 - t) * 6);
      const progress = Math.min(1, t / .8);
      const impact = Math.max(0, (t - .8) * 5);
      const point = (u: number) => ({
        x: (1-u)**2*a.x + 2*u*(1-u)*cx + u*u*b.x,
        y: (1-u)**2*a.y + 2*u*(1-u)*cy + u*u*b.y,
      });
      const head = point(progress);
      const tail = Math.max(0, progress - Math.min(.54, 145 / Math.hypot(dx, dy)) * (1-impact));
      const back = point(tail);
      // A faint continuous guide joins the two anchored dots. Only the
      // leading stroke travels, with a tapered wake and a short arrival ring.
      ctx.strokeStyle = ctx.fillStyle = r.color;
      ctx.globalAlpha = .23 * fade;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx, cy, b.x, b.y); ctx.stroke();
      ctx.globalAlpha = .88 * fade;
      for (const p of [a, b]) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI*2); ctx.fill();
      }
      const pulse = impact || Math.min(1, t * 5);
      const anchor = impact ? b : a;
      ctx.globalAlpha = .8 * (1 - pulse);
      ctx.beginPath(); ctx.arc(anchor.x, anchor.y, 3 + pulse * 13, 0, Math.PI*2); ctx.stroke();
      if (!progress) continue;
      const gradient = ctx.createLinearGradient(back.x, back.y, head.x, head.y);
      gradient.addColorStop(0, r.color + '00');
      gradient.addColorStop(.7, r.color + 'cb');
      gradient.addColorStop(.97, r.color);
      gradient.addColorStop(1, '#fff1c3');
      ctx.strokeStyle = gradient;
      const span = progress - tail;
      ctx.beginPath(); ctx.moveTo(back.x, back.y);
      ctx.quadraticCurveTo(back.x + span * (cx-a.x + tail*(a.x-2*cx+b.x)),
        back.y + span * (cy-a.y + tail*(a.y-2*cy+b.y)), head.x, head.y);
      ctx.globalAlpha = .13 * fade; ctx.lineWidth = 4; ctx.stroke();
      ctx.globalAlpha = .92 * fade; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(head.x, head.y, 2.4, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#fff2cc';
      ctx.beginPath(); ctx.arc(head.x, head.y, 1.1, 0, Math.PI*2); ctx.fill();
    }
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    if (visible) frame = requestAnimationFrame(draw);
    else cancelAnimationFrame(frame);
  });
  observer.observe(canvas);
  return () => { map.off('move', invalidate); observer.disconnect(); cancelAnimationFrame(frame); };
}

// Fit the whole world to a rectangular viewport without stretching it. The
// limiting axis keeps every latitude visible while the map canvas itself fills
// the entire container, so there are no side bands around the basemap.
export function mapViewport(width: number, height: number) {
  const zoom = Math.log2(Math.min(width / 512, height / 340));
  return { center: [0, 37] as Coord, zoom };
}

export function mapControls(map: View, container: HTMLElement, panel: HTMLElement, button: HTMLButtonElement) {
  let previous: { center: Coord; zoom: number } | undefined;
  let expanded = false, disposed = false, restorePending = false;
  let frame = 0, forceNext = false, lastWidth = 0, lastHeight = 0, lastRatio = 0;
  function apply(force = false) {
    frame = 0;
    if (disposed) return;
    const width = container.clientWidth, height = container.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const changed = width !== lastWidth || height !== lastHeight || ratio !== lastRatio;
    if (!width || !height || (!changed && !force)) return;
    lastWidth = width;
    lastHeight = height;
    lastRatio = ratio;
    map.resize();
    if (restorePending && previous && !expanded) {
      restorePending = false;
      map.jumpTo(previous);
    } else {
      restorePending = false;
      map.jumpTo(mapViewport(width, height));
    }
  }
  function schedule(force = false) {
    if (disposed) return;
    if (force) forceNext = true;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      const forceApply = forceNext;
      forceNext = false;
      apply(forceApply);
    });
  }
  const onViewportChange = () => schedule();
  const observer = new ResizeObserver(onViewportChange);
  observer.observe(container);
  window.addEventListener('resize', onViewportChange);
  window.visualViewport?.addEventListener('resize', onViewportChange);
  function sync() {
    if (disposed) return;
    const active = document.fullscreenElement === panel || panel.matches(':popover-open');
    if (expanded === active) return;
    expanded = active;
    button.textContent = active ? '↙' : '↗';
    button.title = active ? 'Exit fullscreen' : 'Fullscreen map';
    button.setAttribute('aria-label', button.title);
    if (!active) {
      panel.removeAttribute('popover');
      restorePending = Boolean(previous);
      // Fullscreen/popover styles settle after the toggle event; restore the
      // saved camera once the normal widget viewport has been laid out again.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!disposed && !expanded && restorePending) schedule(true);
      }));
    } else {
      restorePending = false;
      schedule(true);
    }
  }
  async function toggle() {
    if (document.fullscreenElement === panel) return document.exitFullscreen();
    if (expanded) { panel.hidePopover(); sync(); return; }
    previous = { center: map.getCenter().toArray() as Coord, zoom: map.getZoom() };
    try { await panel.requestFullscreen(); }
    catch {
      if (disposed) return;
      panel.setAttribute('popover', 'auto');
      panel.showPopover();
    }
    sync();
  }
  button.addEventListener('click', toggle);
  document.addEventListener('fullscreenchange', sync);
  panel.addEventListener('toggle', sync);
  return () => {
    disposed = true;
    frame = 0;
    observer.disconnect();
    button.removeEventListener('click', toggle);
    document.removeEventListener('fullscreenchange', sync);
    panel.removeEventListener('toggle', sync);
    window.removeEventListener('resize', onViewportChange);
    window.visualViewport?.removeEventListener('resize', onViewportChange);
  };
}
