/* ThreatLens · decorative simulated threat-flow overlay for OpenCTI maps.
 *
 * Purely decorative: routes pick random endpoints from a fixed location pool,
 * respawn with new endpoints on arrival, and carry simulated stats independent
 * of OpenCTI data or any external API. The OpenCTI basemap, pan/zoom, country
 * layers and widget controls remain untouched underneath this overlay.
 */
(function () {
  if (window.__tlSimMapLoaded) return;
  window.__tlSimMapLoaded = true;

  const COLORS = {
    red: '#ff2d55',
    redOrange: '#ff4d2e',
    orange: '#ff7a18',
    amber: '#ffa11a',
    gold: '#ffd23f',
    yellow: '#ffe27a',
  };
  const FLOW_COLORS = [COLORS.red, COLORS.redOrange, COLORS.orange, COLORS.amber, COLORS.gold, COLORS.yellow];
  const STAT_COLORS = [COLORS.red, COLORS.orange, COLORS.amber, COLORS.gold, '#ff5a36', '#ffc94d'];
  const VECTORS = [
    { name: 'Ransomware', pct: 31, color: COLORS.red },
    { name: 'Phishing', pct: 24, color: COLORS.orange },
    { name: 'Exploitation', pct: 19, color: COLORS.amber },
    { name: 'DDoS', pct: 14, color: COLORS.gold },
    { name: 'Botnet', pct: 8, color: COLORS.yellow },
  ];
  const VECTOR_NAMES = ['Ransomware', 'Phishing', 'Exploitation', 'DDoS', 'Botnet', 'Credential theft', 'Malware', 'Web exploit', 'Espionage'];
  const ACTIVE_FLOW_COUNT = 18;

  // Fixed pool of attacker/victim locations. Every route picks random endpoints.
  const HUBS = [
    ['Russia', 'RU', 37.62, 55.75], ['China', 'CN', 116.40, 39.90], ['Iran', 'IR', 51.39, 35.69],
    ['North Korea', 'KP', 125.75, 39.03], ['Brazil', 'BR', -46.63, -23.55], ['Vietnam', 'VN', 105.85, 21.03],
    ['India', 'IN', 77.21, 28.61], ['United States', 'US', -77.04, 38.90], ['United States (West)', 'US', -118.24, 34.05],
    ['United Kingdom', 'GB', -0.13, 51.51], ['Germany', 'DE', 13.40, 52.52], ['France', 'FR', 2.35, 48.86],
    ['Japan', 'JP', 139.69, 35.68], ['Australia', 'AU', 151.21, -33.87], ['South Korea', 'KR', 126.98, 37.57],
    ['Singapore', 'SG', 103.82, 1.35], ['Canada', 'CA', -79.38, 43.65], ['Netherlands', 'NL', 4.90, 52.37],
    ['UAE', 'AE', 55.27, 25.20], ['Italy', 'IT', 12.50, 41.90], ['Taiwan', 'TW', 121.56, 25.03],
    ['Saudi Arabia', 'SA', 46.72, 24.71], ['South Africa', 'ZA', 28.05, -26.20], ['Ukraine', 'UA', 30.52, 50.45],
    ['Poland', 'PL', 21.01, 52.23], ['Turkey', 'TR', 32.85, 39.93], ['Israel', 'IL', 34.78, 32.08],
    ['Egypt', 'EG', 31.24, 30.04], ['Nigeria', 'NG', 3.38, 6.52], ['Kenya', 'KE', 36.82, -1.29],
    ['Argentina', 'AR', -58.38, -34.60], ['Mexico', 'MX', -99.13, 19.43], ['Colombia', 'CO', -74.07, 4.71],
    ['Chile', 'CL', -70.67, -33.45], ['Spain', 'ES', -3.70, 40.42], ['Sweden', 'SE', 18.07, 59.33],
    ['Norway', 'NO', 10.75, 59.91], ['Finland', 'FI', 24.94, 60.17], ['Switzerland', 'CH', 7.45, 46.95],
    ['Austria', 'AT', 16.37, 48.21], ['Belgium', 'BE', 4.35, 50.85], ['Portugal', 'PT', -9.14, 38.72],
    ['Greece', 'GR', 23.73, 37.98], ['Romania', 'RO', 26.10, 44.43], ['Czechia', 'CZ', 14.44, 50.08],
    ['Indonesia', 'ID', 106.85, -6.21], ['Philippines', 'PH', 120.98, 14.60], ['Thailand', 'TH', 100.50, 13.76],
    ['Malaysia', 'MY', 101.69, 3.14], ['Pakistan', 'PK', 73.05, 33.68], ['Bangladesh', 'BD', 90.41, 23.81],
    ['Kazakhstan', 'KZ', 71.43, 51.13], ['New Zealand', 'NZ', 174.78, -41.29], ['Ireland', 'IE', -6.26, 53.35],
    ['Denmark', 'DK', 12.57, 55.68], ['Hungary', 'HU', 19.04, 47.50], ['Morocco', 'MA', -6.84, 34.02],
    ['Ethiopia', 'ET', 38.75, 9.03], ['Ghana', 'GH', -0.19, 5.60], ['Peru', 'PE', -77.04, -12.05],
    ['Venezuela', 'VE', -66.90, 10.48],
  ].map(([name, iso, lng, lat]) => ({ name, iso, coord: [lng, lat] }));
  const HUB_BY_ISO = {};
  HUBS.forEach((hub) => { if (!HUB_BY_ISO[hub.iso]) HUB_BY_ISO[hub.iso] = hub; });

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
.tl-sim-live > i { width: 7px; height: 7px; border-radius: 50%; background: #ff2d55; box-shadow: 0 0 9px #ff2d55; flex: 0 0 auto;
  animation: tl-sim-pulse 1.4s ease-in-out infinite; }
.tl-sim-live > em { font-style: normal; font-size: 7px; letter-spacing: .08em; padding: 1px 5px; border-radius: 99px;
  border: 1px solid rgba(255, 138, 31, .45); color: #ffbd73; background: rgba(255, 138, 31, .1); line-height: 1.35; }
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
.tl-sim-side-head > em { font-style: normal; font-size: 6px; letter-spacing: .07em; padding: 1px 4px; border-radius: 99px;
  border: 1px solid rgba(255, 138, 31, .35); color: #ffbd73; background: rgba(255, 138, 31, .08); line-height: 1.2; }
.tl-sim-side h4 { margin: 0 0 1px; font-size: 7px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #94b0c9; line-height: 1.2; }
.tl-sim-side section { display: block; flex: 0 0 auto; }
.tl-sim-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0; }
.tl-sim-row { display: grid; grid-template-columns: 8px 18px minmax(0, 1fr) 34px 32px; align-items: center; gap: 2px; height: 11px; }
.tl-sim-rank { font-size: 7px; font-weight: 700; color: #62809c; text-align: center; line-height: 11px; }
.tl-sim-iso { height: 10px; display: inline-flex; align-items: center; justify-content: center; font-size: 6px; font-weight: 800;
  border: 1px solid; border-radius: 2px; background: rgba(255, 255, 255, .03); letter-spacing: .02em; line-height: 1; }
.tl-sim-name { font-size: 8px; font-weight: 600; color: #d7e4f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 11px; }
.tl-sim-row-hot .tl-sim-name { color: #fff; }
.tl-sim-row-hot .tl-sim-iso { background: rgba(255, 138, 31, .18); }
.tl-sim-bar { display: block; height: 4px; border-radius: 99px; background: rgba(96, 125, 153, .2); overflow: hidden; }
.tl-sim-bar > span { display: block; height: 100%; border-radius: 99px; }
.tl-sim-val { font-size: 7.5px; font-weight: 700; color: #e8f2fb; text-align: right; font-variant-numeric: tabular-nums; line-height: 11px; }
.tl-sim-vectors { display: flex; flex-direction: column; gap: 0; }
.tl-sim-vector { display: grid; grid-template-columns: 58px minmax(0, 1fr) 22px; column-gap: 4px; align-items: center; height: 10px; font-size: 7.5px; line-height: 10px; color: #c2d5e6; }
.tl-sim-vector > b { font-size: 7.5px; color: #ffd08a; font-variant-numeric: tabular-nums; text-align: right; line-height: 10px; }
.tl-sim-vector > i { display: block; height: 2.5px; border-radius: 99px; background: rgba(96, 125, 153, .18); overflow: hidden; }
.tl-sim-vector > i > em { display: block; height: 100%; border-radius: 99px; }
.tl-sim-feed { position: absolute; left: 0; right: 0; bottom: 0; height: 22px; z-index: 4; display: flex; align-items: center; gap: 7px;
  padding: 0 8px; overflow: hidden; background: rgba(3, 9, 16, .94); border-top: 1px solid rgba(56, 116, 165, .3); pointer-events: none; line-height: 1.2; }
.tl-sim-feed-label { display: inline-flex; align-items: center; gap: 5px; font-size: 7px; font-weight: 800; letter-spacing: .09em;
  text-transform: uppercase; color: #ff9a8a; white-space: nowrap; flex: 0 0 auto; line-height: 1.2; }
.tl-sim-feed-label > i { width: 5px; height: 5px; border-radius: 50%; background: #ff2d55; box-shadow: 0 0 7px #ff2d55;
  animation: tl-sim-pulse 1.2s ease-in-out infinite; flex: 0 0 auto; }
.tl-sim-feed-rows { display: flex; align-items: center; gap: 5px; overflow: hidden; min-width: 0; height: 100%; }
.tl-sim-feed-item { display: inline-flex; align-items: center; gap: 3px; flex: 0 0 auto; padding: 1px 6px; border-radius: 99px;
  border: 1px solid rgba(56, 116, 165, .28); background: rgba(15, 35, 58, .65); font-size: 7.5px; color: #a9c0d6; white-space: nowrap; line-height: 1.2; }
.tl-sim-feed-item > b { font-weight: 800; font-size: 7.5px; letter-spacing: .03em; }
.tl-sim-feed-item > i { font-style: normal; color: #ffb45c; font-size: 8.5px; }
.tl-sim-feed-item > em { font-style: normal; color: #ffd08a; font-weight: 600; }
.tl-sim-feed-item.fresh { animation: tl-sim-feed-in .35s ease-out; border-color: rgba(255, 138, 31, .5); background: rgba(255, 138, 31, .12); }
@keyframes tl-sim-pulse { 0%, 100% { opacity: .45; transform: scale(.85); } 50% { opacity: 1; transform: scale(1.15); } }
@keyframes tl-sim-feed-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.tl-sim-root.tl-narrow .tl-sim-metric.no-narrow,
.tl-sim-root.tl-narrow .tl-sim-live > span { display: none; }
.tl-sim-root.tl-tiny .tl-sim-metric.no-tiny,
.tl-sim-root.tl-tiny .tl-sim-feed { display: none; }
.tl-sim-root.tl-tiny .tl-sim-side { top: 32px; bottom: 0; width: 192px; }
.tl-sim-root.tl-narrow .tl-sim-feed-rows .tl-sim-feed-item:nth-child(n+2) { display: none; }
`;

  function injectStyle() {
    if (document.getElementById('tl-sim-map-style')) return;
    const style = document.createElement('style');
    style.id = 'tl-sim-map-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function rgba(hex, alpha) {
    const value = hex.replace('#', '');
    return 'rgba(' + parseInt(value.slice(0, 2), 16) + ',' + parseInt(value.slice(2, 4), 16) + ',' + parseInt(value.slice(4, 6), 16) + ',' + alpha + ')';
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  let flowSerial = 1;
  function makeFlow(now) {
    let from = pick(HUBS);
    let to = pick(HUBS);
    for (let guard = 0; guard < 25 && to.iso === from.iso; guard += 1) to = pick(HUBS);
    return {
      id: flowSerial++,
      from,
      to,
      color: pick(FLOW_COLORS),
      curve: 0.14 + Math.random() * 0.2,
      duration: 4200 + Math.random() * 5000,
      start: now,
      phase: Math.random(),
      vector: pick(VECTOR_NAMES),
    };
  }

  function seedCounts() {
    const counts = {};
    HUBS.forEach((hub) => {
      counts[hub.iso] = (counts[hub.iso] || 0) + 700 + Math.floor(Math.random() * 5200);
    });
    return counts;
  }

  function topRows(counts, limit) {
    return Object.keys(counts)
      .map((iso) => ({ iso, value: counts[iso] }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map((row, index) => ({
        iso: row.iso,
        name: HUB_BY_ISO[row.iso] ? HUB_BY_ISO[row.iso].name : row.iso,
        value: row.value,
        color: STAT_COLORS[index % STAT_COLORS.length],
      }));
  }

  function rowHtml(row, index, max, activeIso) {
    const pct = Math.max(6, Math.round((row.value / max) * 100));
    const highlight = activeIso && activeIso === row.iso ? ' tl-sim-row-hot' : '';
    return '<li class="tl-sim-row' + highlight + '"><span class="tl-sim-rank">' + (index + 1) + '</span>' +
      '<span class="tl-sim-iso" style="border-color:' + row.color + ';color:' + row.color + '">' + escapeHtml(row.iso) + '</span>' +
      '<span class="tl-sim-name">' + escapeHtml(row.name) + '</span>' +
      '<span class="tl-sim-bar"><span style="width:' + pct + '%;background:linear-gradient(90deg,' + rgba(row.color, 0.35) + ',' + row.color + ')"></span></span>' +
      '<span class="tl-sim-val">' + row.value.toLocaleString('en-US') + '</span></li>';
  }

  function quadraticPoint(p0, control, p1, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * p0.x + 2 * mt * t * control.x + t * t * p1.x,
      y: mt * mt * p0.y + 2 * mt * t * control.y + t * t * p1.y,
    };
  }
  function traceCurve(ctx, p0, control, p1, from, to, steps) {
    const start = quadraticPoint(p0, control, p1, from);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i <= steps; i += 1) {
      const point = quadraticPoint(p0, control, p1, from + ((to - from) * i) / steps);
      ctx.lineTo(point.x, point.y);
    }
  }

  function drawFlows(ctx, map, width, height, flows, now, offsetX, offsetY) {
    ctx.clearRect(0, 0, width, height);
    if (width < 2 || height < 2) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const s = Math.max(0.62, Math.min(1.15, Math.min(width, height) / 480));
    for (const flow of flows) {
      let a;
      let b;
      try {
        a = map.project(flow.from.coord);
        b = map.project(flow.to.coord);
      } catch (err) {
        continue;
      }
      if (!a || !b || !isFinite(a.x) || !isFinite(a.y) || !isFinite(b.x) || !isFinite(b.y)) continue;
      // MapLibre projects relative to the map container; the overlay is mounted
      // on the visible card wrapper, so translate by the container offset.
      const p0 = { x: a.x + offsetX, y: a.y + offsetY };
      const p1 = { x: b.x + offsetX, y: b.y + offsetY };
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const chord = Math.hypot(dx, dy);
      if (chord < 4) continue;
      if ((p0.x < -160 && p1.x < -160) || (p0.x > width + 160 && p1.x > width + 160) ||
          (p0.y < -160 && p1.y < -160) || (p0.y > height + 160 && p1.y > height + 160)) continue;

      const rawT = (now - flow.start) / flow.duration;
      const t = Math.max(0, Math.min(1, rawT));
      const fade = Math.min(1, t / 0.08) * Math.min(1, Math.max(0, (1 - t) / 0.1));
      if (fade <= 0.01) continue;

      // Upward-bowed arc so the flow reads as a curved trajectory.
      let nx = -dy;
      let ny = dx;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const normalLength = Math.hypot(nx, ny) || 1;
      const curveHeight = Math.min(190 * s, Math.max(16 * s, chord * flow.curve));
      const control = {
        x: (p0.x + p1.x) / 2 + (nx / normalLength) * curveHeight,
        y: (p0.y + p1.y) / 2 + (ny / normalLength) * curveHeight,
      };

      // Neon base arc with a wide halo and bright inner rail.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      traceCurve(ctx, p0, control, p1, 0, 1, 24);
      ctx.strokeStyle = rgba(flow.color, 0.12);
      ctx.lineWidth = 7 * s;
      ctx.shadowColor = flow.color;
      ctx.shadowBlur = 18 * s;
      ctx.stroke();
      ctx.strokeStyle = rgba(flow.color, 0.42);
      ctx.lineWidth = 2 * s;
      ctx.shadowBlur = 9 * s;
      ctx.stroke();
      ctx.setLineDash([2.2 * s, 20 * s]);
      ctx.lineDashOffset = -((now * 0.05 + flow.phase * 80) % (22.2 * s));
      ctx.strokeStyle = rgba(flow.color, 0.88);
      ctx.lineWidth = 2.4 * s;
      ctx.shadowBlur = 12 * s;
      ctx.stroke();
      ctx.restore();

      // Directional comet: fading tail behind a bright leading head.
      if (t > 0.004) {
        const tailT = Math.max(0, t - 0.3);
        const tailPoint = quadraticPoint(p0, control, p1, tailT);
        const headPoint = quadraticPoint(p0, control, p1, t);
        const gradient = ctx.createLinearGradient(tailPoint.x, tailPoint.y, headPoint.x, headPoint.y);
        gradient.addColorStop(0, rgba(flow.color, 0));
        gradient.addColorStop(0.35, rgba(flow.color, 0.32));
        gradient.addColorStop(0.72, rgba(flow.color, 0.85));
        gradient.addColorStop(0.92, rgba(flow.color, 1));
        gradient.addColorStop(1, '#fff8dc');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, t / 0.05);
        traceCurve(ctx, p0, control, p1, tailT, t, 22);
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 3.2 * s;
        ctx.shadowColor = flow.color;
        ctx.shadowBlur = 19 * s;
        ctx.stroke();
        ctx.restore();

        for (let i = 0; i < 3; i += 1) {
          const sparkT = t - 0.32 - i * 0.055;
          if (sparkT <= 0) break;
          const point = quadraticPoint(p0, control, p1, sparkT);
          ctx.save();
          ctx.globalAlpha = Math.min(1, t / 0.05);
          ctx.fillStyle = rgba(flow.color, 0.62 - i * 0.16);
          ctx.shadowColor = flow.color;
          ctx.shadowBlur = 9 * s;
          ctx.beginPath();
          ctx.arc(point.x, point.y, (1.9 - i * 0.36) * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha = Math.min(1, t / 0.05);
        const halo = ctx.createRadialGradient(headPoint.x, headPoint.y, 0, headPoint.x, headPoint.y, 14 * s);
        halo.addColorStop(0, 'rgba(255, 252, 235, 0.98)');
        halo.addColorStop(0.28, rgba(flow.color, 0.9));
        halo.addColorStop(1, rgba(flow.color, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(headPoint.x, headPoint.y, 14 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf0';
        ctx.beginPath();
        ctx.arc(headPoint.x, headPoint.y, 2.3 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Pulsing origin marker while the attack launches.
      if (t < 0.4) {
        const originFade = 1 - t / 0.4;
        const originPulse = (now * 0.0011 + flow.phase) % 1;
        ctx.save();
        ctx.globalAlpha = originFade;
        ctx.strokeStyle = rgba(flow.color, (1 - originPulse) * 0.6);
        ctx.lineWidth = 1.1 * s;
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, (3 + originPulse * 11) * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = flow.color;
        ctx.shadowColor = flow.color;
        ctx.shadowBlur = 10 * s;
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, 2.5 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 252, 235, 0.9)';
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, 0.9 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Pulsing destination marker with expanding rings, impact flash and glowing core.
      const destFade = Math.min(1, t / 0.02) * Math.min(1, Math.max(0, (1 - t) / 0.06));
      for (let ring = 0; ring < 2; ring += 1) {
        const pulse = (now * 0.00082 + flow.phase + ring * 0.5) % 1;
        const radius = (4.5 + pulse * 20) * s;
        ctx.save();
        ctx.globalAlpha = destFade;
        ctx.strokeStyle = rgba(flow.color, (1 - pulse) * 0.85);
        ctx.lineWidth = 1.6 * s;
        ctx.shadowColor = flow.color;
        ctx.shadowBlur = 10 * s;
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (t > 0.86) {
        const k = (t - 0.86) / 0.14;
        ctx.save();
        const flash = ctx.createRadialGradient(p1.x, p1.y, 0, p1.x, p1.y, (16 + k * 24) * s);
        flash.addColorStop(0, rgba(flow.color, (1 - k) * 0.7));
        flash.addColorStop(1, rgba(flow.color, 0));
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, (16 + k * 24) * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const breath = (4 + Math.sin(now * 0.005 + flow.phase * Math.PI * 2) * 1) * s;
      ctx.save();
      ctx.globalAlpha = destFade;
      const core = ctx.createRadialGradient(p1.x, p1.y, 0, p1.x, p1.y, breath * 3.1);
      core.addColorStop(0, '#fffbea');
      core.addColorStop(0.3, rgba(flow.color, 0.92));
      core.addColorStop(1, rgba(flow.color, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, breath * 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffdf0';
      ctx.beginPath();
      ctx.arc(p1.x, p1.y, 1.9 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function createOverlay(map, container, host) {
    const root = document.createElement('div');
    root.className = 'tl-sim-root';
    root.setAttribute('data-tl-sim', '1');
    root.innerHTML =
      '<canvas class="tl-sim-canvas" aria-hidden="true"></canvas>' +
      '<div class="tl-sim-top">' +
        '<div class="tl-sim-live"><i></i><span>Simulated live threat map</span><em>decorative</em></div>' +
        '<div class="tl-sim-metrics">' +
          '<div class="tl-sim-metric primary"><span>Simulated attacks</span><strong data-tl="total">0</strong></div>' +
          '<div class="tl-sim-metric"><span>Attacks / sec</span><strong data-tl="rate">0</strong></div>' +
          '<div class="tl-sim-metric no-narrow"><span>Active routes</span><strong>' + ACTIVE_FLOW_COUNT + '</strong></div>' +
          '<div class="tl-sim-metric no-tiny"><span>Location pool</span><strong>' + HUBS.length + '</strong></div>' +
        '</div>' +
        '<button type="button" class="tl-sim-toggle" aria-label="Toggle simulated stats panel">Stats</button>' +
      '</div>' +
      '<div class="tl-sim-side">' +
        '<div class="tl-sim-side-head"><span>Simulated stats</span><em>decorative</em></div>' +
        '<section><h4>Top attacking countries</h4><ol class="tl-sim-rows" data-tl="attackers"></ol></section>' +
        '<section><h4>Top targeted countries</h4><ol class="tl-sim-rows" data-tl="targets"></ol></section>' +
        '<section><h4>Attack vectors</h4><div class="tl-sim-vectors">' +
          VECTORS.map((row) => '<div class="tl-sim-vector"><span>' + row.name + '</span><i><em style="width:' + row.pct + '%;background:' + row.color + '"></em></i><b>' + row.pct + '%</b></div>').join('') +
        '</div></section>' +
      '</div>' +
      '<div class="tl-sim-feed"><span class="tl-sim-feed-label"><i></i>Simulated feed</span><div class="tl-sim-feed-rows" data-tl="feed"></div></div>';
    host.appendChild(root);

    const canvas = root.querySelector('.tl-sim-canvas');
    const ctx = canvas.getContext('2d');
    const totalEl = root.querySelector('[data-tl="total"]');
    const rateEl = root.querySelector('[data-tl="rate"]');
    const attackersEl = root.querySelector('[data-tl="attackers"]');
    const targetsEl = root.querySelector('[data-tl="targets"]');
    const feedEl = root.querySelector('[data-tl="feed"]');
    const toggle = root.querySelector('.tl-sim-toggle');

    const now0 = performance.now();
    const flows = [];
    for (let i = 0; i < ACTIVE_FLOW_COUNT; i += 1) {
      const flow = makeFlow(now0);
      // Stagger initial routes mid-flight so the map is busy immediately.
      flow.start = now0 - Math.random() * flow.duration * 0.9;
      flows.push(flow);
    }
    const state = {
      root, container, host, flows, canvas, ctx,
      attackers: seedCounts(), targets: seedCounts(),
      total: 1284930 + Math.floor(Math.random() * 900),
      rate: 126,
      feed: [],
      feedSerial: 1,
      statTicks: 0,
      lastStatFlow: null,
      respawns: 0,
      width: 0, height: 0,
      collapsedForWidth: null,
      panelManual: null,
      raf: 0,
      timers: [],
      resizeObserver: null,
    };

    function rerenderStats() {
      const attackerRows = topRows(state.attackers, 5);
      const targetRows = topRows(state.targets, 5);
      const maxA = Math.max(1, attackerRows[0] ? attackerRows[0].value : 1);
      const maxT = Math.max(1, targetRows[0] ? targetRows[0].value : 1);
      attackersEl.innerHTML = attackerRows.map((row, i) => rowHtml(row, i, maxA)).join('');
      targetsEl.innerHTML = targetRows.map((row, i) => rowHtml(row, i, maxT)).join('');
    }
    function renderFeed() {
      feedEl.innerHTML = state.feed.map((row, index) =>
        '<span class="tl-sim-feed-item' + (index === 0 ? ' fresh' : '') + '">' +
          '<b style="color:' + row.color + '">' + escapeHtml(row.from) + '</b><i>\u2192</i>' +
          '<b style="color:' + row.color + '">' + escapeHtml(row.to) + '</b><em>' + escapeHtml(row.vector) + '</em></span>'
      ).join('');
    }
    function pushFeed() {
      const flow = pick(flows);
      state.feed = [{ id: state.feedSerial++, from: flow.from.iso, to: flow.to.iso, vector: flow.vector, color: flow.color }]
        .concat(state.feed).slice(0, 3);
      renderFeed();
    }
    rerenderStats();
    for (let i = 0; i < 3; i += 1) pushFeed();

    function updateMetrics() {
      totalEl.textContent = state.total.toLocaleString('en-US');
      rateEl.textContent = String(state.rate);
    }
    updateMetrics();

    toggle.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      const collapsed = root.classList.toggle('panel-collapsed');
      state.panelManual = !collapsed;
      toggle.textContent = collapsed ? 'Stats' : 'Hide stats';
    });

    function resize() {
      const rect = root.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      state.width = w;
      state.height = h;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(w * dpr));
      const ph = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      if (root._tlDpr !== dpr) root._tlDpr = dpr;
      root.classList.toggle('tl-narrow', w < 640);
      root.classList.toggle('tl-tiny', w < 480);
      // Auto-collapse the stats panel only for very narrow widgets unless the
      // user has explicitly toggled it.
      const shouldCollapse = w < 560;
      if (state.collapsedForWidth !== shouldCollapse) {
        state.collapsedForWidth = shouldCollapse;
        if (state.panelManual === null) {
          root.classList.toggle('panel-collapsed', shouldCollapse);
          toggle.textContent = shouldCollapse ? 'Stats' : 'Hide stats';
        }
      }
    }
    resize();
    if (typeof ResizeObserver === 'function') {
      state.resizeObserver = new ResizeObserver(resize);
      state.resizeObserver.observe(host);
    }

    function frame(now) {
      if (!container.isConnected || !host.isConnected || !root.isConnected) return;
      state.raf = requestAnimationFrame(frame);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // Refresh dimensions cheaply in case ResizeObserver has not fired yet.
        let rect = root.getBoundingClientRect();
        if (Math.abs(rect.width - state.width) > 1 || Math.abs(rect.height - state.height) > 1) {
          resize();
          rect = root.getBoundingClientRect();
        }
        const mapRect = container.getBoundingClientRect();
        const offsetX = mapRect.left - rect.left;
        const offsetY = mapRect.top - rect.top;
        for (let i = 0; i < flows.length; i += 1) {
          const flow = flows[i];
          if (now - flow.start >= flow.duration) {
            flows[i] = makeFlow(now - Math.random() * 150);
            state.respawns += 1;
          }
        }
        drawFlows(ctx, map, state.width, state.height, flows, now, offsetX, offsetY);
      }
    }
    state.raf = requestAnimationFrame(frame);

    state.timers.push(setInterval(() => {
      state.total += 5 + Math.floor(Math.random() * 17);
      state.rate = 118 + Math.floor(Math.random() * 48);
      updateMetrics();
    }, 260));
    state.timers.push(setInterval(() => {
      try {
        const flow = pick(flows);
        state.statTicks += 1;
        state.lastStatFlow = flow.from.iso + '->' + flow.to.iso;
        state.attackers[flow.from.iso] = (state.attackers[flow.from.iso] || 0) + 25 + Math.floor(Math.random() * 110);
        state.targets[flow.to.iso] = (state.targets[flow.to.iso] || 0) + 30 + Math.floor(Math.random() * 140);
        // Keep the visible leaderboard ticking while all 61 locations still
        // accumulate activity from random routes.
        const topA = topRows(state.attackers, 5);
        const topT = topRows(state.targets, 5);
        if (topA.length) {
          const leader = pick(topA);
          state.attackers[leader.iso] += 18 + Math.floor(Math.random() * 52);
        }
        if (topT.length) {
          const leader = pick(topT);
          state.targets[leader.iso] += 22 + Math.floor(Math.random() * 58);
        }
        rerenderStats();
      } catch (err) {
        console.warn('ThreatLens simulated stats', err);
      }
    }, 800));
    state.timers.push(setInterval(pushFeed, 1500));

    root.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });
    root.addEventListener('mousedown', (event) => event.stopPropagation());
    root.addEventListener('touchstart', (event) => event.stopPropagation(), { passive: true });
    state.onWheel = (event) => event.stopPropagation();
    const side = root.querySelector('.tl-sim-side');
    side.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });

    return state;
  }

  const instances = new Map();
  const DEBUG = { respawns: 0 };

  function cleanup(map) {
    const state = instances.get(map);
    if (!state) return;
    cancelAnimationFrame(state.raf);
    state.timers.forEach((id) => clearInterval(id));
    if (state.resizeObserver) state.resizeObserver.disconnect();
    if (state.root && state.root.parentNode) state.root.parentNode.removeChild(state.root);
    instances.delete(map);
  }

  function scan() {
    const maps = window.__tlMaps || [];
    for (let i = 0; i < maps.length; i += 1) {
      const map = maps[i];
      if (!map || typeof map.getContainer !== 'function' || typeof map.project !== 'function') continue;
      let container;
      try { container = map.getContainer(); } catch (err) { continue; }
      if (!container || !container.isConnected) continue;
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
          DEBUG.respawns = 0;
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

  window.__tlSimDebug = function () {
    const all = [];
    for (const state of instances.values()) {
      all.push({
        width: state.width,
        height: state.height,
        collapsed: state.root.classList.contains('panel-collapsed'),
        statTicks: state.statTicks,
        lastStatFlow: state.lastStatFlow,
        attackers: state.attackers,
        flows: state.flows.map((flow) => ({ id: flow.id, from: flow.from.iso, to: flow.to.iso, started: Math.round(flow.start), duration: Math.round(flow.duration) })),
      });
    }
    return all;
  };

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
