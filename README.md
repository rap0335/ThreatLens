# ThreatLens Platform

Clean-room CTI command platform. Own branding, own UI, own control plane and
aggregation API. No third-party code, assets, logos, translations or themes are
copied into this repository; during the transition the backend consumes only the
public GraphQL API of the internal data engine.

See `CLEANROOM_PLAN.md` for the full architecture, clean-room rules, replacement
map and phase plan.

## Repository layout

| Path | Purpose |
| --- | --- |
| `backend/app.py` | FastAPI control API: overview aggregation, entity explorer, dashboards (SQLite), sources, local AI gateway, SPA hosting |
| `backend/opencti.py` | Server-side data-engine adapter (GraphQL, caching, report scan, connector health). Token read from `OPENCTI_ENV_FILE` (default `/home/cti/opencti/.env`) and never sent to clients |
| `backend/requirements.txt` | Python runtime dependencies |
| `frontend/` | React + Vite + TypeScript + ECharts SPA (`src/pages/*`, `src/components/*`, `src/charts.ts`, `src/world.ts`) |
| `deploy/` | systemd user unit and helper scripts |

## How the data connection works

```
Browser (ThreatLens SPA)
   │  /api/*  (no secrets, no tokens)
   ▼
ThreatLens Control API  (FastAPI, port 8095)
   │  server-side aggregation + 20-60s cache
   │  Authorization header injected server-side from env file
   ▼
Internal data engine GraphQL (127.0.0.1:8080 during transition)
```

1. Every dashboard figure is a **provider** defined on the server
   (`PROVIDERS` in `backend/app.py`). Providers are combined multi-source
   aggregates: KPI counts, relationship distributions (threats, victims,
   countries, sectors, malware), report timeline/heatmap/source mix built from a
   paginated report scan, latest-entity lists, and a deterministic data brief.
2. A dashboard is stored in SQLite as a list of widgets that reference provider
   keys only. The browser cannot define arbitrary queries or touch the engine
   directly.
3. Each widget mounts the same live provider component and fetches
   `/api/overview`, `/api/entities/{type}` or `/api/ai/brief`; figures, KPI
   cards and list rows are clickable and drill into the Explorer.
4. Credentials (`OPENCTI_ADMIN_TOKEN`, PRO key, MISP / abuse.ch keys) live only
   in the server-side `.env` (chmod 600, git-ignored). They are never returned by
   any API route.

## Run locally (development)

```bash
# backend
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8095

# frontend (proxies /api to 127.0.0.1:8095)
cd frontend
npm install
npm run dev
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENCTI_ENV_FILE` | `/home/cti/opencti/.env` | File containing `OPENCTI_ADMIN_TOKEN` |
| `OPENCTI_URL` | `http://127.0.0.1:8080` | Data engine GraphQL endpoint |
| `THREATLENS_DATA_DIR` | `<repo>/data` | SQLite dashboard store directory |
| `OLLAMA_URL` | unset | When set, `/api/ai/chat` proxies to a local-only model |
| `THREATLENS_AI_MODEL` | `qwen2.5:7b` | Local model name |

## Production build & deploy (VM)

```bash
cd frontend && npm ci && npm run build
# copy repo to /home/cti/threatlens-platform, then:
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
# install and start the user unit (see deploy/threatlens-platform.service)
systemctl --user daemon-reload
systemctl --user enable --now threatlens-platform.service
```

The service listens on `0.0.0.0:8095` and serves both `/api/*` and the built SPA.
Rollback is simply stopping the new unit; the data engine and the legacy v1
service are untouched.

### Opening the UI from a workstation

The inter-VLAN firewall currently allows only TCP 22 and 8080 to the CTI VM, so
`http://10.100.120.52:8095` times out from analyst VLANs. Use the helper that
opens an SSH tunnel and launches the browser:

```powershell
# Windows workstation
powershell -ExecutionPolicy Bypass -File deploy\open-threatlens.ps1
# -> http://127.0.0.1:8095/
```

```bash
# Linux/macOS workstation
./deploy/open-threatlens.sh
```

Once the firewall team allows TCP 8095 from the analyst VLANs, the UI can be
opened directly at `http://10.100.120.52:8095/`.

## API summary

| Route | Description |
| --- | --- |
| `GET /api/health` | Service + data engine status |
| `GET /api/overview` | Combined KPIs, distributions, timeline, heatmap, report sources |
| `GET /api/entities/{slug}` | Paginated, searchable entity list (`reports`, `indicators`, `malware`, `intrusion-sets`, `observables`, `attack-patterns`) |
| `GET /api/sources` | Connector health, report authors, pending integrations |
| `GET /api/providers` | Provider catalog used by the dashboard builder |
| `GET/POST /api/dashboards` | List / create dashboards |
| `GET/PUT/DELETE /api/dashboards/{id}` | Read / update widgets / delete |
| `GET /api/ai/status` | Local AI gateway status |
| `GET /api/ai/brief` | Deterministic offline data brief |
| `POST /api/ai/chat` | Local Ollama proxy (503 until `OLLAMA_URL` is configured) |
