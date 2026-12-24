// Run with `node test-routes.cjs` from frontend.
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { runInNewContext } = require('node:vm');
const bundle = buildSync({ entryPoints: ['src/routes.ts'], bundle: true, format: 'cjs', write: false });
const context = { module: {} };
runInNewContext(bundle.outputFiles[0].text, context);
const { randomPlace, visibleLand } = context.module.exports;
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
console.log(`${coords.size} distinct land points across ${countries.size} countries and territories`);
