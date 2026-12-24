# ThreatLens Platform

Clean-room CTI command platform. Own branding, own UI, own control plane and
aggregation API. No third-party code, assets, logos, translations or themes are
copied into this repository; the backend consumes only the public GraphQL API
of the internal data engine.

See `CLEANROOM_PLAN.md` for the full architecture, clean-room rules, replacement
map and phase plan.

## Repository layout

| Path | Purpose |
| --- | --- |
| `backend/app.py` | FastAPI control API: overview aggregation, entity explorer, catalog, relationships, dashboards (SQLite), sources/integrations, data views, settings, local AI gateway, SPA hosting |
| `backend/opencti.py` | Server-side data-engine adapter (GraphQL, caching, report scan, connector health, entity type catalog). Token read from `OPENCTI_ENV_FILE` (default `/home/cti/opencti/.env`) and never sent to clients |
| `backend/requirements.txt` | Python runtime dependencies |
| `frontend/` | React + Vite + TypeScript + ECharts SPA (`src/pages/*`, `src/components/*`, `src/navigation.ts`, `src/charts.ts`, `src/world.ts`) |
| `deploy/` | systemd user unit and helper scripts |

## How the data connection works

```
Browser (ThreatLens SPA over HTTPS, sign-in and profile)
   |  /api/*  (revocable HttpOnly session cookie; no OpenCTI token)
   v
 ThreatLens Control API  (FastAPI HTTPS, 0.0.0.0:8095)
   |  server-side aggregation + 20-60s cache
   |  Authorization header injected server-side from env file
   v
Internal data engine GraphQL (127.0.0.1:8080 on the VM; OpenCTI engine UI/API)
```

1. Every dashboard figure is a **provider** defined on the server
   (`PROVIDERS` in `backend/app.py`). Providers are combined multi-source
   aggregates: KPI counts, relationship distributions (threats, victims,
   countries, sectors, malware), report timeline/heatmap/source mix built from a
   paginated report scan, latest-entity lists, and a deterministic data brief.
   The Command Center also exposes connector-wide source coverage: report
   counts for report-producing feeds plus labeled records and core knowledge
    object totals for MalwareBazaar, MITRE ATT&CK and reference datasets.
    Integrations also reports cached public-feed entries for OpenPhish,
    abuse.ch SSLBL certificate fingerprints, and MISP feed metadata.
2. A dashboard is stored in SQLite as a list of widgets that reference provider
   keys only. The browser cannot define arbitrary queries or touch the engine
   directly.
3. Each widget mounts the same live provider component and fetches
   `/api/overview`, `/api/entities/{slug}` or `/api/ai/brief`; figures, KPI
   cards and list rows are clickable and drill into the Explorer.
4. Credentials (`OPENCTI_ADMIN_TOKEN`, PRO key, MISP / abuse.ch keys) live only
   in the server-side `.env` (chmod 600, git-ignored). They are never returned by
   any API route. Upstream source metadata is sanitized so vendor/engine names
   never surface in the UI.

## Portal tab parity

ThreatLens mirrors the analytical groups of the portal, with each tab backed by
a live entity type in the data engine. Empty types render a live zero-state and
populate automatically when a connector ingests data.

| Group | Tabs |
| --- | --- |
| Workspace | Command Center, Dashboards, Investigations, PIR |
| Analyses | Reports, Groupings, Malware analyses, Security coverages, Notes, External references |
| Cases | Incident responses, Requests for information, Requests for takedown, Tasks, Feedbacks |
| Events | Incidents, Sightings, Observed data |
| Observations | Observables, Artifacts, Indicators, Infrastructures |
| Threats | Threat actors (group), Threat actors (individual), Intrusion sets, Campaigns |
| Arsenal | Malware, Channels, Tools, Vulnerabilities |
| Techniques | Attack patterns, Narratives, Courses of action, Data components, Data sources |
| Entities | Sectors, Events, Organizations, Security platforms, Systems, Individuals |
| Locations | Regions, Countries, Administrative areas, Cities, Positions |
| Integrations | Connector health, pending integrations and every integration's core tabs |
| Data | Entities, Relationships, Import, Processing, Data sharing, Restriction, Trash |
| Settings | Parameters, Security, Customization, Taxonomies, Activity, File indexing |

Vendor/upsell surfaces (for example a vendor "experience" settings tab) are
intentionally omitted. The Assistant is local-only and has no external calls.

## Integrated sources

| Integration | Connector | Core tabs fed |
| --- | --- | --- |
| Ransomware.live | `connector-ransomwarelive` | Reports, Intrusion sets, Targeted victims, World Map, Targeted Sectors |
| MISP Server (local, `127.0.0.1:8083`) | `connector-misp` (profile `misp-server`) | Reports, Indicators, Observables, Threat actors, Malware |
| MISP Feed - CIRCL OSINT | `connector-misp-feed-circl` | Reports, Indicators, Observables |
| MalwareBazaar Recent Additions | `connector-malwarebazaar` (profile `malwarebazaar`) | Malware, Observables, Artifacts |
| threat-intel.xyz Feed Catalog | `connector-threat-intel-xyz` | Reports, Indicators, Observables |
| MITRE ATT&CK | `connector-mitre` | Intrusion sets, Malware, Tools, Attack patterns, Courses of action, Data sources, Data components, Campaigns |
| Reference Datasets | `connector-opencti` (engine datasets) | Locations, Sectors, Organizations |
| OpenPhish Public Feed | public `feed.txt` metrics; connector-ready | Indicators, Observables |
| abuse.ch SSL Blacklist | public `sslblacklist.csv` metrics; certificate list | Indicators, Observables |
| MISP Feed Metadata | MISP `app/files/feed-metadata/defaults.json` catalog | Reports, Indicators, Observables |

## World Map

The Command Center map uses a yellow-to-red targeting intensity ramp
(`#fff59d` -> `#b71c1c`) with per-country borders, hover labels, zoom/pan,
a continuous visual map, and a clickable top-10 country ranking beside the map.
Clicking a country or a ranking row opens the reports Explorer filtered to that
country. Backend country aggregation now collects up to 300 country rows.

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
| `THREATLENS_AUTH_PASSWORD_FILE` | required | Private bootstrap credential (minimum 24 characters); profile password changes replace it with a salted scrypt hash |
| `THREATLENS_AUTH_USER` | `admin` | Operator account name |
### DarkWebInformer X feed

The Command Center and Integrations pages display collected post text and
media previews for `@DarkWebInformer`, with a full view at
`/sources/x/darkwebinformer`. Collection requires a dedicated, user-authorized
signed-in browser profile on the machine running
`scripts/collect_darkwebinformer.py`. It uses the visible account timeline,
not the paid X API or an embedded iframe. A successful run emits JSON, which
`backend/x_posts.py import <json-file>` deduplicates into the private SQLite
database. On the current Windows workstation, the dedicated profile is in
`%LOCALAPPDATA%\ThreatLens\x-browser` and the
`ThreatLens-DarkWebInformer` scheduled task runs
`scripts/run_darkwebinformer.cmd` every 15 minutes while that user is signed
in. The wrapper uses the existing SSH connection to import only extracted
JSON to the VM; browser credentials/cookies never leave the workstation.
If the workstation is offline or X ends the session, the last saved posts
remain visible and the feed turns **refresh overdue** after one hour. Check
`%LOCALAPPDATA%\ThreatLens\collector.log` and sign in again in the dedicated
profile when needed. Media URLs are constrained to X's
media CDN; video posters link to the original post. Collected post counts
remain separate from OpenCTI object totals and KPIs. Do not copy account
passwords or browser cookies into the repository or chat.

For deeper history, pause `ThreatLens-DarkWebInformer` (both jobs use the same
Chrome profile) and run `scripts/backfill_darkwebinformer.py --profile
%LOCALAPPDATA%\ThreatLens\x-browser --checkpoint
%LOCALAPPDATA%\ThreatLens\backfill-search-state.json --target 5000
--oldest-date 2024-01-01`. The backfill walks overlapping signed-in X search
date windows, imports each completed window, and persists its position for
safe resume. It stops rather than inventing records if X rate-limits or
restricts search. Re-enable the 15-minute refresh task after the history pass.
The portal loads older records 50 at a time.

ThreatLens caches collected X images under the VM's private `data/x-media`
directory and serves them from authenticated `/api/x/media/{sha256}` URLs.
The viewer does not request X CDN images directly. A user-systemd
`threatlens-x-media.timer` runs the bounded cache job every ten minutes; a
missing or rejected image is shown as a placeholder, with a link to its
attributed original post. Cached images are not OpenCTI objects.

Additional allowlisted, separately attributed X sources are
`@vxunderground` (malware), `@BleepinComputer` (security news),
`@TheDFIRReport` (incident analysis), and `@abuse_ch` (abuse/IOC research).
`scripts/sync_x_sources.py %LOCALAPPDATA%\ThreatLens\x-browser` collects
visible authored posts from the same signed-in browser profile and imports
their JSON to the VM. The existing 15-minute scheduled wrapper runs it
sequentially after the primary collector. It must not run concurrently with
the historical backfill. Only successfully collected feeds appear in
the Integrations cards, and no external post increments CTI totals.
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

The service listens on HTTPS `0.0.0.0:8095` (`OPENCTI_URL=http://127.0.0.1:8080`)
and protects CTI API routes with a revocable, 71-hour sliding session. The
sign-in screen and static SPA assets are public; the health endpoint is
intentionally exempt for monitoring. The profile menu offers appearance,
password changes and server-side logout. Password changes revoke all sessions,
including the current one. Session cookies are Secure, HttpOnly and SameSite
Strict, and only token hashes are persisted in SQLite. The VM stores its
self-signed certificate and initial generated login password under `/home/cti/.config/threatlens/`
(not in Git). The certificate has IP SANs for `10.100.120.52` and `127.0.0.1`.
The Command Center and dashboard world maps use OpenCTI's bundled PMTiles
basemap and country geometry through authenticated same-origin `/api/map/*`
proxies. Their MapLibre style follows OpenCTI Community Edition's `GeoMap.tsx`
(Apache-2.0), with ThreatLens targeting overlays and drilldowns. OpenCTI on
port 8080 must be healthy for map tiles to render. The frontend uses Terser
minification because the default esbuild minifier broke MapLibre rendering in
the deployed Chromium environment.
The sidebar appearance switch supports light and dark themes throughout the
portal. The selection is stored in browser localStorage; before the first
selection it follows the operating system preference. The map uses OpenCTI's
light and dark palettes, while charts and other ThreatLens surfaces follow the
same selection.
Browsers must explicitly trust this self-signed certificate; use a proper
internal-CA certificate when available. Before the first password change, the
bootstrap password can be retrieved **on the VM** with
`sudo cat /home/cti/.config/threatlens/auth-password` in a private terminal.
After a profile password change that file contains only a hash; the new password
must be kept in a password manager. Never commit it. The service unit contains
the TLS paths.

### Access map (2026-12-23)

| Surface | URL | Notes |
| --- | --- | --- |
| ThreatLens Platform | `https://10.100.120.52:8095/` | Self-signed TLS + session login and profile; browser trust warning until certificate is trusted |
| OpenCTI engine UI / GraphQL | `http://10.100.120.52:8080/` | Restored to public `0.0.0.0:8080`; also used as internal data engine |
| Local MISP server | `http://127.0.0.1:8083/` on the VM | Compose project `misp`; loopback only; use `ssh -N -L 8083:127.0.0.1:8083 cti` and open `http://127.0.0.1:8083/` |
| ThreatLens v1 fallback | `http://127.0.0.1:8081/` on the VM | Untouched legacy fallback |

or run `deploy\open-threatlens.ps1` (Windows) / `deploy/open-threatlens.sh`
(Linux/macOS) to launch ThreatLens in the default browser.

### MISP server and connector

- Upstream `misp-docker` clone lives at `/home/cti/misp-docker` on the VM under
  compose project `misp`; its `.env` is chmod 600, git-ignored and never printed.
- `misp-nginx` is attached to the `opencti_default` network as well, so
  `connector-misp` reaches it at `http://misp-nginx:8080`, while the host
  publishes it on `127.0.0.1:8083` only.
- Connector settings live in `/home/cti/opencti/.env` (`MISP_URL`, `MISP_KEY`,
  `MISP_SSL_VERIFY=false`, `MISP_DURATION_PERIOD=PT5M`,
  `MISP_IMPORT_FROM_DATE=P30D`); start it with
  `docker compose --profile misp-server up -d connector-misp`.

## API summary

| Route | Description |
| --- | --- |
| `GET /api/health` | Service + data engine status |
| `GET /api/overview` | Combined KPIs, distributions, timeline, heatmap, report authors and connector-wide source coverage |
| `GET /api/catalog` | Grouped tabs with live counts for every entity type |
| `GET /api/entities/{slug}` | Paginated, searchable entity list for every catalog tab (including `all-entities` and observable subtypes such as `artifacts`) |
| `GET /api/relationships` | Paginated, searchable entity relationships |
| `GET /api/sources` / `GET /api/integrations` | Connector health, report authors, pending integrations, integration catalog with core tabs |
| `GET /api/data/import` | Ingestion channels, latest reports and observables |
| `GET /api/data/processing` | Pipeline stages, active workers and live KPI cards |
| `GET /api/data/sharing` | Report authors and sharing coverage per integration |
| `GET /api/data/restriction` | Marking definitions and labels |
| `GET /api/data/trash` | Soft-deleted object view |
| `GET /api/settings` | Parameters, security, customization, taxonomies, activity, file indexing |
| `GET /api/providers` | Provider catalog used by the dashboard builder |
| `GET/POST /api/dashboards` | List / create dashboards |
| `GET/PUT/DELETE /api/dashboards/{id}` | Read / update widgets / delete |
| `GET /api/ai/status` | Local AI gateway status |
| `GET /api/ai/brief` | Deterministic offline data brief |
| `POST /api/ai/chat` | Local Ollama proxy (503 until `OLLAMA_URL` is configured) |
