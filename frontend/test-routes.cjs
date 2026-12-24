// Run with `node test-routes.cjs` from frontend.
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { runInNewContext } = require('node:vm');
const bundle = buildSync({ entryPoints: ['src/routes.ts'], bundle: true, format: 'cjs', write: false });
const context = { module: {} };
runInNewContext(bundle.outputFiles[0].text, context);
const { randomPlace, visibleLand, mapViewport, mapControls } = context.module.exports;
const themeBundle = buildSync({ entryPoints: ['src/threatMapTheme.ts'], bundle: true, format: 'cjs', write: false });
const themeContext = { module: {} };
runInNewContext(themeBundle.outputFiles[0].text, themeContext);
const { THREAT_MAP_THEME, threatSeverity } = themeContext.module.exports;
const view = {
  project: ([x, y]) => ({ x, y }),
  queryRenderedFeatures: (box, { layers }) => {
    if (layers[0] === 'earth') return box[0] < 250 ? [{}] : [];
    assert.equal(layers[0], 'water');
    return box[1][0] >= 200 ? [{}] : [];
  },
};
assert(visibleLand(view, [120, 100], 600, 300));
for (const pos of [[199, 100], [220, 100], [400, 100], [0, 90], [120, 301]]) {
  assert(!visibleLand(view, pos, 600, 300));
}
const coords = new Set();
const countries = new Map();
for (let i = 0; i < 5000; i++) {
  const from = randomPlace();
  const to = randomPlace(from.name);
  assert.notEqual(from.name, to.name);
  for (const { name, coord: [lng, lat] } of [from, to]) {
    assert(Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
    coords.add(`${lng},${lat}`);
    if (!countries.has(name)) countries.set(name, []);
    countries.get(name).push(lng);
  }
}
assert.equal(coords.size, 10000);
assert(countries.size > 180);
for (const name of ['Canada', 'Russia']) {
  const longitudes = countries.get(name);
  assert(longitudes.length > 100);
  assert(Math.max(...longitudes) - Math.min(...longitudes) > 50);
}

// Map fitting preserves the map's natural aspect ratio at every container size.
for (const [w, h] of [[320, 180], [800, 400], [1600, 900], [2000, 500]]) {
  const fitted = mapViewport(w, h);
  const worldWidth = 512 * 2 ** fitted.zoom;
  const worldHeight = 340 * 2 ** fitted.zoom;
  assert(Math.abs(worldWidth / worldHeight - 512 / 340) < 1e-9);
  assert(worldWidth <= w + 1e-6 || Math.abs(worldWidth - w) < 1e-6);
  assert(worldHeight <= h + 1e-6 || Math.abs(worldHeight - h) < 1e-6);
  assert(Math.abs(worldWidth - w) < 1e-6 || Math.abs(worldHeight - h) < 1e-6);
  assert.deepEqual(Array.from(fitted.center), [0, 37]);
}

// Resizing and a device-pixel-ratio change both trigger a resize + refit.
const listeners = {};
let observerCB;
let frameCB;
context.ResizeObserver = class {
  constructor(cb) { observerCB = cb; }
  observe() {}
  disconnect() {}
};
context.requestAnimationFrame = (cb) => { frameCB = cb; return 1; };
context.window = {
  devicePixelRatio: 1,
  addEventListener: (name, cb) => { listeners[name] = cb; },
  removeEventListener: (name, cb) => { if (listeners[name] === cb) delete listeners[name]; },
  visualViewport: { addEventListener() {}, removeEventListener() {} },
};
context.document = { fullscreenElement: null, addEventListener() {}, removeEventListener() {} };
const container = { clientWidth: 800, clientHeight: 400 };
const panel = {
  matches: () => false, addEventListener() {}, removeEventListener() {}, removeAttribute() {},
};
const button = { addEventListener() {}, removeEventListener() {}, setAttribute() {}, title: '' };
const calls = { resize: 0, jumps: [] };
const map = {
  getCenter: () => ({ toArray: () => [0, 0] }),
  getZoom: () => 0,
  resize: () => { calls.resize += 1; },
  jumpTo: (view) => { calls.jumps.push(view); },
};
const dispose = mapControls(map, container, panel, button);
const sameView = (actual, expected) => {
  assert.equal(actual.zoom, expected.zoom);
  assert.deepEqual(Array.from(actual.center), Array.from(expected.center));
};
observerCB();
frameCB();
assert.equal(calls.resize, 1);
sameView(calls.jumps.at(-1), mapViewport(800, 400));
container.clientWidth = 1200;
observerCB();
frameCB();
assert.equal(calls.resize, 2);
sameView(calls.jumps.at(-1), mapViewport(1200, 400));
context.window.devicePixelRatio = 2;
listeners.resize();
frameCB();
assert.equal(calls.resize, 3);
sameView(calls.jumps.at(-1), mapViewport(1200, 400));
dispose();
assert.equal(THREAT_MAP_THEME.ocean, '#0D1621');
assert.equal(threatSeverity(78, 78), 'high');
assert.equal(threatSeverity(19, 78), 'high');
assert.equal(threatSeverity(18, 78), 'medium');
assert.equal(threatSeverity(10, 78), 'medium');
assert.equal(threatSeverity(4, 78), 'low');
assert.equal(threatSeverity(3, 78), 'neutral');
assert.equal(threatSeverity(0, 78), 'neutral');
for (const level of ['high', 'medium', 'low', 'neutral']) {
  const style = THREAT_MAP_THEME.severity[level];
  assert(style.fill.startsWith('#') && style.border.startsWith('#'));
}
console.log(`${coords.size} distinct land points across ${countries.size} countries and territories; responsive map viewport and threat theme passed`);
