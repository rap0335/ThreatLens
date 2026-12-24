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
function route(start: number) {
  const from = randomPlace();
  return { from, to: randomPlace(from.name), start, duration: 4300 + Math.random() * 5200,
    bend: (Math.random() - .5) * .76, color: pick(['#ff6459', '#ff9043', '#ffc454', '#ff5269']) };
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
  const now = performance.now();
  const routes = Array.from({ length: 14 }, () => {
    const r = route(now);
    r.start -= Math.random() * r.duration;
    return r;
  });
  const history = [...routes].sort((a, b) => b.start - a.start);
  let total = routes.length, last = 0, frame = 0, visible = false;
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
    let changed = false;
    for (let i = 0; i < routes.length; i++) {
      if (time >= routes[i].start + routes[i].duration) {
        history.unshift(routes[i] = route(time));
        history.length = Math.min(history.length, 100);
        total++;
        changed = true;
      }
      const r = routes[i], t = Math.max(0, (time - r.start) / r.duration);
      const a = map.project(r.from.coord), b = map.project(r.to.coord);
      const dx = b.x - a.x, dy = b.y - a.y;
      const cx = (a.x + b.x) / 2 - dy * r.bend;
      const cy = Math.max(0, Math.min(base.height, (a.y + b.y) / 2 + dx * r.bend));
      const fade = Math.min(1, t * 8, (1 - t) * 8);
      ctx.strokeStyle = ctx.fillStyle = r.color;
      ctx.globalAlpha = .38 * fade;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx, cy, b.x, b.y); ctx.stroke();
      const pulse = (time / 1500 + i * .37) % 1;
      ctx.globalAlpha = .6 * fade * (1 - pulse);
      ctx.beginPath(); ctx.arc(b.x, b.y, 3 + pulse * 12, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = .8 * fade;
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.2, 0, Math.PI * 2); ctx.fill();
      for (let j = 0; j < 6; j++) {
        const u = Math.max(0, t - j * .008), v = 1 - u;
        ctx.globalAlpha = fade * (.95 - j * .16);
        ctx.beginPath();
        ctx.arc(v*v*a.x + 2*u*v*cx + u*u*b.x, v*v*a.y + 2*u*v*cy + u*u*b.y,
          2.1 - j * .24, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (changed) update(summary(history, total));
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (visible === entry.isIntersecting) return;
    visible = entry.isIntersecting;
    if (visible) frame = requestAnimationFrame(draw);
    else cancelAnimationFrame(frame);
  });
  observer.observe(canvas);
  return () => { observer.disconnect(); cancelAnimationFrame(frame); };
}

// Keep northern land and both ends of the Pacific visible in short cards.
export function mapControls(map: View, container: HTMLElement, panel: HTMLElement, button: HTMLButtonElement) {
  let previous: { center: Coord; zoom: number } | undefined;
  let expanded = false, disposed = false;
  function resize() {
    map.resize();
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    const zoom = Math.log2(Math.min(width / 512, height / 340));
    map.jumpTo({ center: [0, 37], zoom });
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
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
      const saved = previous;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!disposed && !expanded && saved) { map.resize(); map.jumpTo(saved); }
      }));
    }
    resize();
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
    observer.disconnect();
    button.removeEventListener('click', toggle);
    document.removeEventListener('fullscreenchange', sync);
    panel.removeEventListener('toggle', sync);
  };
}
