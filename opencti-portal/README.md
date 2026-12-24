# OpenCTI simulated threat map overlay

`tl-sim-map.js` uses the same route renderer as ThreatLens (`frontend/src/routes.ts`).
The routes are decorative. Origins, destinations and totals describe paths drawn
in this browser session. The country lists cover the last 100 routes. No API calls
or intelligence records are used to generate them.

Build from `frontend` with `npm run build:opencti`. Install the generated
`opencti-portal/overlay.bundle.js` as `custom/tl-sim-map.js`. The raw source
imports TypeScript and cannot be served directly.

## How it attaches

OpenCTI's map widget (`WidgetBreakdownErrorBoundary-*.js`) creates its MapLibre
instance locally. `patch_opencti.py` adds a one-line instrumentation hook that
exposes each map as `window.__tlMaps` for projection and viewport resizing.
The overlay is mounted on the visible MUI card
wrapper, polls for maps via `window.__tlMaps`, and is skipped for maps smaller
than 300×180.

## Persistence on the VM

Files are stored in `/home/cti/opencti/custom/` and bind-mounted read-only into
`opencti-opencti-1` by `docker-compose.yml`:

- `custom/index.html` → `/opt/opencti/public/index.html`
- `custom/tl-sim-map.js` → `/opt/opencti/public/assets/tl-sim-map.js`
- `custom/WidgetBreakdownErrorBoundary-CFBniuuc.js` → `/opt/opencti/public/assets/WidgetBreakdownErrorBoundary-CFBniuuc.js`

For an image upgrade, extract the unmodified files from a temporary container
using the new image. Check the chunk name and hook before changing the mounts:

```bash
set -e
dir=$(mktemp -d)
chunk=WidgetBreakdownErrorBoundary-CFBniuuc.js
id=$(docker create "${OPENCTI_IMAGE:?Set the new image name and tag}")
trap 'docker rm "$id" >/dev/null' EXIT
docker cp "$id:/opt/opencti/public/assets/$chunk" "$dir/$chunk"
docker cp "$id:/opt/opencti/public/index.html" "$dir/index.html"
python3 opencti-portal/patch_opencti.py "$dir/$chunk" "$dir/index.html" "$dir/out"
cp "$dir/out/"* /home/cti/opencti/custom/
cp opencti-portal/overlay.bundle.js /home/cti/opencti/custom/tl-sim-map.js
# Ensure compose has the three bind mounts, then:
cd /home/cti/opencti && docker compose up -d --no-deps opencti
```

Note: if the mapped chunk filename changes in a future OpenCTI version, update
the bind mount and `patch_opencti.py` usage accordingly. The hook marker string
may also need updating if the map component code changes.
