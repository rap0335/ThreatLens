# OpenCTI simulated threat map overlay

`tl-sim-map.js` is a self-contained, decorative overlay for OpenCTI's World Map
widget. It adds continuously animated random attacker → victim routes, pulsing
destination markers, simulated stats counters, top attacker/target country
lists, attack vectors, and a simulated feed ticker. It is independent of
OpenCTI data and makes no external API calls.

## How it attaches

OpenCTI's map widget (`WidgetBreakdownErrorBoundary-*.js`) creates its MapLibre
instance locally. `patch_opencti.py` adds a one-line instrumentation hook that
exposes each map as `window.__tlMaps` (only used to read `project()` so the
canvas aligns with pan/zoom). The overlay is mounted on the visible MUI card
wrapper, polls for maps via `window.__tlMaps`, and is skipped for maps smaller
than 300×180.

## Persistence on the VM

Files are stored in `/home/cti/opencti/custom/` and bind-mounted read-only into
`opencti-opencti-1` by `docker-compose.yml`:

- `custom/index.html` → `/opt/opencti/public/index.html`
- `custom/tl-sim-map.js` → `/opt/opencti/public/assets/tl-sim-map.js`
- `custom/WidgetBreakdownErrorBoundary-CFBniuuc.js` → `/opt/opencti/public/assets/WidgetBreakdownErrorBoundary-CFBniuuc.js`

Apply/reapply after an OpenCTI image upgrade:

```bash
docker cp opencti-opencti-1:/opt/opencti/public/assets/WidgetBreakdownErrorBoundary-CFBniuuc.js /tmp/widgetmap.orig.js
docker cp opencti-opencti-1:/opt/opencti/public/index.html /tmp/index.orig.html
python3 opencti-portal/patch_opencti.py /tmp/widgetmap.orig.js /tmp/index.orig.html /tmp/ocmap-deploy
cp /tmp/ocmap-deploy/* /home/cti/opencti/custom/
# Ensure compose has the three bind mounts, then:
cd /home/cti/opencti && docker compose up -d --no-deps opencti
```

Note: if the mapped chunk filename changes in a future OpenCTI version, update
the bind mount and `patch_opencti.py` usage accordingly. The hook marker string
may also need updating if the map component code changes.
