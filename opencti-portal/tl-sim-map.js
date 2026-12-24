import { animate, mapControls } from '../frontend/src/routes.ts';

(function () {
  const CSS = `
.tl-sim-root { position: absolute; inset: 0; z-index: 5; overflow: hidden; pointer-events: none; color: #dbe7f3;
  font-family: "IBM Plex Sans", "Segoe UI", system-ui, -apple-system, sans-serif; border-radius: 6px; line-height: 1.2 !important; }
.tl-sim-root, .tl-sim-root * { box-sizing: border-box; }
.tl-sim-canvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; display: block; }
.tl-sim-top { position: absolute; top: 0; left: 0; right: 0; z-index: 4; display: flex; align-items: center; justify-content: space-between;
  gap: 4px 8px; padding: 3px 9px; height: 32px; pointer-events: none;
  background: linear-gradient(180deg, rgba(3, 8, 15, .93) 0%, rgba(3, 8, 15, .72) 62%, rgba(3, 8, 15, 0) 100%); }
.tl-sim-live { display: inline-flex; align-items: center; gap: 6px; font-size: 9px; font-weight: 800; letter-spacing: .09em;
  text-transform: uppercase; color: #ffd9df; white-space: nowrap; line-height: 1.2; flex: 0 0 auto; }
.tl-sim-metrics { display: flex; align-items: center; gap: 12px; margin-left: auto; min-width: 0; }
.tl-sim-metric { display: flex; flex-direction: column; justify-content: center; line-height: 1.1; }
.tl-sim-metric > span { font-size: 7px; line-height: 1.15; letter-spacing: .08em; text-transform: uppercase; color: #92adc5; font-weight: 700; white-space: nowrap; }
.tl-sim-metric > strong { font-size: 11px; line-height: 1.15; color: #e8f2fb; font-variant-numeric: tabular-nums; white-space: nowrap; }
.tl-sim-metric.primary > strong { font-size: 15px; font-weight: 800; background: linear-gradient(90deg, #ffe27a, #ff8a1f 55%, #ff2d55);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.tl-sim-toggle { pointer-events: auto; flex: 0 0 auto; cursor: pointer; border: 1px solid rgba(255, 138, 31, .48); color: #ffcf95;
  background: rgba(255, 138, 31, .14); border-radius: 5px; font-size: 8px; font-weight: 800; letter-spacing: .07em;
  text-transform: uppercase; padding: 2px 6px; line-height: 1.25; }
.tl-sim-toggle:hover { background: rgba(255, 138, 31, .26); color: #fff; }
.tl-sim-side { position: absolute; top: 32px; bottom: 22px; right: 0; width: 208px; z-index: 4; overflow-y: auto;
  padding: 3px 7px 3px; display: flex; flex-direction: column; gap: 2px; pointer-events: auto;
  background: linear-gradient(180deg, rgba(8, 20, 35, .94), rgba(3, 8, 15, .95)); border-left: 1px solid rgba(56, 116, 165, .34);
  scrollbar-width: thin; scrollbar-color: #274761 transparent; line-height: 1.2; }
.tl-sim-root.panel-collapsed .tl-sim-side { display: none; }
.tl-sim-side-head { display: flex; align-items: center; justify-content: space-between; gap: 5px; height: 10px; font-size: 7px; font-weight: 800;
  letter-spacing: .09em; text-transform: uppercase; color: #ffbd73; line-height: 10px; flex: 0 0 auto; }
.tl-sim-side h4 { margin: 0 0 1px; font-size: 7px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #94b0c9; line-height: 1.2; }
.tl-sim-side section { display: block; flex: 0 0 auto; }
.tl-sim-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0; }
.tl-sim-row { display: grid; grid-template-columns: 8px 18px minmax(0, 1fr) 34px 32px; align-items: center; gap: 2px; height: 11px; }
.tl-sim-rank { font-size: 7px; font-weight: 700; color: #62809c; text-align: center; line-height: 11px; }
.tl-sim-name { font-size: 8px; font-weight: 600; color: #d7e4f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 11px; }
.tl-sim-bar { display: block; height: 4px; border-radius: 99px; background: rgba(96, 125, 153, .2); overflow: hidden; }
.tl-sim-bar > span { display: block; height: 100%; border-radius: 99px; }
.tl-sim-val { font-size: 7.5px; font-weight: 700; color: #e8f2fb; text-align: right; font-variant-numeric: tabular-nums; line-height: 11px; }
.tl-sim-feed { position: absolute; left: 0; right: 0; bottom: 0; height: 22px; z-index: 4; display: flex; align-items: center; gap: 7px;
  padding: 0 8px; overflow: hidden; background: rgba(3, 9, 16, .94); border-top: 1px solid rgba(56, 116, 165, .3); pointer-events: none; line-height: 1.2; }
.tl-sim-feed-label { display: inline-flex; align-items: center; gap: 5px; font-size: 7px; font-weight: 800; letter-spacing: .09em;
  text-transform: uppercase; color: #ff9a8a; white-space: nowrap; flex: 0 0 auto; line-height: 1.2; }
.tl-sim-feed-rows { display: flex; align-items: center; gap: 5px; overflow: hidden; min-width: 0; height: 100%; }
.tl-sim-feed-item { display: inline-flex; align-items: center; gap: 3px; flex: 0 0 auto; padding: 1px 6px; border-radius: 99px;
  border: 1px solid rgba(56, 116, 165, .28); background: rgba(15, 35, 58, .65); font-size: 7.5px; color: #a9c0d6; white-space: nowrap; line-height: 1.2; }
 .tl-sim-root .tl-expand { font-size: 16px; padding: 0 6px; }
.tl-map-host > .maplibregl-map { position:absolute !important; inset:32px 0 22px 0; height:auto !important; min-height:0 !important; width:auto !important; }
.tl-map-host.tl-show-side > .maplibregl-map { right:208px; }
.tl-map-host { background:#081423 !important; container-type:size; }
.tl-map-host > .maplibregl-map { max-width:calc(150cqh - 81px); margin:auto !important; }
.tl-map-host:is(:fullscreen,:popover-open) { position:fixed !important; inset:0 !important; margin:0 !important; padding:0 !important; width:100vw !important; height:100dvh !important; max-width:none !important; max-height:none !important; }
.tl-sim-root .tl-sim-row { grid-template-columns:12px 1fr 35px 20px; height:13px; }
.tl-sim-side { gap:5px; }
.tl-sim-root .tl-sim-name, .tl-sim-root .tl-sim-val, .tl-sim-root .tl-sim-side h4,
.tl-sim-root .tl-sim-feed-item, .tl-sim-root .tl-sim-toggle:not(.tl-expand), .tl-sim-root .tl-sim-side-head { font-size:10px; }
.tl-narrow .tl-sim-live { display:none; }
.tl-map-host:is(:fullscreen,:popover-open) .tl-sim-row { height:26px; }
.tl-map-host:is(:fullscreen,:popover-open) .tl-sim-name { font-size:12px; line-height:1.3; }
`;

  function injectStyle() {
    if (document.getElementById('tl-sim-map-style')) return;
    const style = document.createElement('style');
    style.id = 'tl-sim-map-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function createOverlay(map, container, host) {
    const root = document.createElement('div');
    root.className = 'tl-sim-root';
    root.setAttribute('data-tl-sim', '1');
    root.innerHTML =
      '<canvas class="tl-sim-canvas" aria-hidden="true"></canvas>' +
      '<div class="tl-sim-top">' +
        '<div class="tl-sim-live"><span>World Threat Map</span></div>' +
        '<div class="tl-sim-metrics"><div class="tl-sim-metric primary"><span>Routes drawn</span><strong data-tl="total"></strong></div></div>' +
        '<button type="button" class="tl-sim-toggle">Hide stats</button>' +
        '<button type="button" class="tl-sim-toggle tl-expand" title="Fullscreen map" aria-label="Fullscreen map">↗</button>' +
      '</div>' +
      '<div class="tl-sim-side"><div class="tl-sim-side-head"></div>' +
        '<section><h4>Origins</h4><ol class="tl-sim-rows"></ol></section>' +
        '<section><h4>Destinations</h4><ol class="tl-sim-rows"></ol></section>' +
      '</div>' +
      '<div class="tl-sim-feed"><span class="tl-sim-feed-label">Recent routes</span><div class="tl-sim-feed-rows"></div></div>';
    host.appendChild(root);
    host.classList.add('tl-map-host');
    const toggle = root.querySelector('.tl-sim-toggle');
    const side = root.querySelector('.tl-sim-side');
    const lists = side.querySelectorAll('ol');
    let manual;
    function resize() {
      const narrow = root.clientWidth < 560;
      root.classList.toggle('tl-narrow', narrow);
      const collapsed = manual ?? narrow;
      host.classList.toggle('tl-show-side', !collapsed);
      root.classList.toggle('panel-collapsed', collapsed);
      toggle.textContent = collapsed ? 'Stats' : 'Hide stats';
      toggle.setAttribute('aria-expanded', String(!collapsed));
    }
    toggle.onclick = () => { manual = !root.classList.contains('panel-collapsed'); resize(); };
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    resize();
    const controls = mapControls(map, container, host, root.querySelector('.tl-expand'));
    const stop = animate(map, root.querySelector('canvas'), container, stats => {
      root.querySelector('[data-tl=total]').textContent = stats.total.toLocaleString();
      side.querySelector('.tl-sim-side-head').textContent = `Last ${Math.min(stats.total, 100)} routes`;
      [stats.origins, stats.destinations].forEach((rows, index) => {
        lists[index].replaceChildren(...rows.map(({ name, value, color }, i) => {
          const row = document.createElement('li');
          row.className = 'tl-sim-row';
          row.innerHTML = '<span class="tl-sim-rank"></span><span class="tl-sim-name"></span><span class="tl-sim-bar"><span></span></span><span class="tl-sim-val"></span>';
          row.children[0].textContent = i + 1;
          row.children[1].textContent = name;
          row.children[3].textContent = value;
          const bar = row.children[2].firstChild;
          bar.style.background = color;
          bar.style.width = `${value / rows[0].value * 100}%`;
          return row;
        }));
      });
      root.querySelector('.tl-sim-feed-rows').replaceChildren(...stats.feed.map(r => {
        const item = document.createElement('span');
        item.className = 'tl-sim-feed-item';
        item.textContent = `${r.from} → ${r.to}`;
        item.style.color = r.color;
        return item;
      }));
    });
    return { root, container, host, dispose() {
      controls();
      stop();
      observer.disconnect();
      host.classList.remove('tl-map-host', 'tl-show-side');
      root.remove();
    } };
  }

  const instances = new Map();
  function cleanup(map) {
    instances.get(map)?.dispose();
    instances.delete(map);
  }

  function scan() {
    const maps = (window.__tlMaps || []).filter(map => map.getContainer()?.isConnected);
    window.__tlMaps = maps;
    for (let i = 0; i < maps.length; i += 1) {
      const map = maps[i];
      if (!map || typeof map.getContainer !== 'function' || typeof map.project !== 'function') continue;
      let container;
      try { container = map.getContainer(); } catch (err) { continue; }
      if (!container.closest('.react-grid-item') || instances.has(map)) continue;
      // OpenCTI's map div can overflow its rounded card. Mount the overlay on
      // the visible card wrapper so header/footer are not clipped, and skip
      // tiny location mini-maps.
      let host = container.parentElement || container;
      try {
        const hostStyle = getComputedStyle(host);
        const hostRect = host.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        const positioned = hostStyle.position === 'relative' || hostStyle.position === 'absolute';
        const clipped = hostStyle.overflow === 'hidden' || hostStyle.overflowY === 'hidden';
        const sane = hostRect.width >= 300 && hostRect.height >= 180 && hostRect.height <= containerRect.height + 2;
        if (!(positioned && clipped && sane) || host === document.body) host = container;
      } catch (err) {
        host = container;
      }
      const rect = host.getBoundingClientRect();
      if (rect.width < 300 || rect.height < 180) continue;
      let state = instances.get(map);
      if (state && !state.root.isConnected) { cleanup(map); state = null; }
      if (!state) {
        try {
          state = createOverlay(map, container, host);
          instances.set(map, state);
          map.once("remove", () => cleanup(map));
        } catch (err) {
          // Never break the underlying OpenCTI map if the overlay fails.
          console.warn('ThreatLens simulated map overlay', err);
          continue;
        }
      }
    }
    for (const map of Array.from(instances.keys())) {
      const state = instances.get(map);
      if (!state || !state.root.isConnected || !state.container.isConnected || !state.host.isConnected) cleanup(map);
    }
  }

  function boot() {
    injectStyle();
    scan();
    setInterval(scan, 600);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
