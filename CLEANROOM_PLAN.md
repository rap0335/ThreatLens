# ThreatLens Platform — Clean-Room Redevelopment Plan

Status: Phase 1 in progress (started 2026-12-22)
Owner: CTI / Platform team
Repository: `C:\Users\afaq.haider\Downloads\threatlens-platform` (local git)

## 1. Why this exists

The current OpenCTI deployment proved the ingestion model (ransomware.live,
MISP, MITRE ATT&CK, threat-intel.xyz, plus puzzle pieces for MalwareBazaar),
but its stock UI has structural problems for our use case:

- Number widgets are static — they show a count and a 24h delta but cannot be
  clicked to open the filtered entity list.
- Custom dashboards are blank canvases by design: OpenCTI stores only a
  `manifest` of widgets/queries; the widgets render data only when each widget
  has valid `dataSelection`, filters, perspective and a matching connector
  object. Imported Hub dashboards (`Global - *`, `[Strategic Sector] Defense`)
  are empty when the data types they query (Cases, Incidents, Sightings,
  Vulnerabilities, Sector labels) are not present in this deployment.
- Branding and Enterprise/upsell surface (OpenCTI logo, "Ask Ariane",
  Enterprise badges, XTM/Hub upsells) are inappropriate for our platform.
- We need a combined, multi-source command layer where every figure is
  actionable and all sources feed one coherent experience.

We will **redevelop the platform experience and control plane from scratch
using clean-room design**, keeping OpenCTI only as an internal ingestion/data
engine during the transition.

## 2. Clean-room rules (non-negotiable)

1. **No OpenCTI/Filigran code, assets, logos, themes, translations or HTML/CSS
   copied into the new platform.** We only consume the public GraphQL API
   contract and/or observed HTTP behaviour (black-box reference).
2. **Independent repository and history**: `threatlens-platform` is a new repo;
   commits record every step. OpenCTI source remains only in its own upstream
   checkouts (`xtm-docker`, `opencti-connectors`) for deployment reference.
3. **Independent naming/design**: ThreatLens brand, own navigation, layout,
   components and copy. No "Ask Ariane", "OpenCTI", "Filigran", "Enterprise
   Edition", hub upsell or external telemetry.
4. **Interface compatibility by specification**: we write down the GraphQL
   queries/filters/fields we use as a contract (`backend/opencti.py`) and test
   them against the live API; we do not copy OpenCTI frontend query code.
5. **Secrets stay server-side**: the new backend reads `OPENCTI_ADMIN_TOKEN`
   from `/home/cti/opencti/.env` (or environment); the browser never receives
   OpenCTI tokens, connector keys or AI provider secrets.
6. **Security review gates each phase**: auth, CSRF/CORS, rate limits, audit
   log, backup/restore, dependency review.

## 3. Target architecture (Phase 1 → Phase 4)

```
                         ┌────────────────────────────────────────────┐
                         │  ThreatLens Platform SPA (React + Vite)    │
                         │  Command Center · Explorer · Dashboards    │
                         │  Sources · Assistant (local AI)            │
                         └───────────────────┬────────────────────────┘
                                             │ same-origin REST/JSON
                         ┌───────────────────▼────────────────────────┐
                         │  ThreatLens Control API (FastAPI)          │
                         │  · unified KPI & chart aggregation         │
                         │  · drill-down entity explorer              │
                         │  · dashboard CRUD + widget catalog         │
                         │  · source catalog/health                   │
                         │  · local AI gateway (Ollama later)         │
                         │  · SQLite metadata store                   │
                         └───────┬───────────────────────┬────────────┘
                                 │ GraphQL (server-side) │ HTTP (future)
                    ┌────────────▼──────────┐   ┌────────▼─────────────┐
                    │ OpenCTI 7.x (internal │   │ Local AI runtime      │
                    │ data engine, unchanged│   │ (Ollama/llama.cpp)    │
                    │ during Phase 1-2)     │   │ replaces Ask Ariane   │
                    └────────────┬──────────┘   └──────────────────────┘
                                 │ connectors (existing)
              ransomware.live · MISP Feed · MISP server · MalwareBazaar ·
                    MITRE ATT&CK · threat-intel.xyz · OpenCTI Datasets
```

### 3.1 How custom dashboards connect at the backend

OpenCTI custom dashboards are only JSON manifests of widgets + GraphQL query
descriptors; they do not create backend joins or ETL. A widget is populated
only when the SPA executes its GraphQL query with valid filters/perspective
and the returned objects exist. That is why a newly created dashboard is empty
and imported templates can remain empty.

In ThreatLens Platform, the control API owns **server-defined data providers**:

- `GET /api/overview` returns one combined payload for the Command Center
  (KPIs with 24h deltas, top threats, victims, countries, sectors, malware,
  timeline, heatmap, source breakdown).
- `GET /api/entities/{type}` is the single normalized drill-down endpoint for
  every KPI card/tab (`Report`, `Indicator`, `Malware`, `Intrusion-Set`,
  `Stix-Cyber-Observable`, `Attack-Pattern`, plus future `Incident`, `Case`).
- A custom dashboard stores `{id, title, description, layout, widgets[]}` in
  SQLite; each widget references a **provider key** (e.g. `kpi:Report`,
  `chart:threats`, `chart:countries`, `list:Indicator`). The provider is
  resolved server-side and always returns real data — no inert template.
- The API enforces a cache/TTL for expensive aggregations and normalizes all
  source objects into one shape (`id`, `entity_type`, `title`, `subtitle`,
  `source`, `created`, `ingested_at`, `marking`, `labels`, `meta`).
- Clicking any figure navigates to `/explorer/{type}` (or a filtered explorer)
  where the same provider serves searchable, paginated results.

### 3.2 Source/ingestion connection model

Phase 1: OpenCTI remains data plane; ThreatLens Control API calls its GraphQL
endpoint with a server-side admin/service token and combines results across
entities/relationships/reports. Connectors continue to run as today.

Phase 2: Introduce our own connector supervisor + normalized storage
(PostgreSQL/Timescale or Elasticsearch) and migrate connectors one by one:
ransomware.live, MISP, MalwareBazaar, threat-intel.xyz, MITRE, OpenCTI datasets.
Until a domain is migrated, the adapter falls back to OpenCTI GraphQL. This
keeps ingestion continuous while the new platform becomes independent.

## 4. Feature replacement map

| OpenCTI feature / branding | ThreatLens replacement | Phase |
|---|---|---|
| OpenCTI logo, Filigran branding, XTM/Hub upsell | ThreatLens brand, clean layout, no upsell slates | 1 (started) |
| Ask Ariane / AI chatbot | Local Assistant panel; deterministic data brief now; Ollama tool-calling + RAG later | 1–4 |
| Static number widgets | Clickable KPI cards → filtered Explorer; 24h deltas + total | 1 (started) |
| Empty custom dashboards | Dashboard builder with provider-backed widgets + seeded templates | 1 (started) |
| Complex analyst UI (Cases/Incidents/PIR/etc.) | Progressive replacement: Cases → Incident Workspace → Workflows | 2–3 |
| Enterprise-gated features | All platform capabilities available; no license gating | 3 |
| STIX editing/report authoring | ThreatLens report editor / workflow | 3 |
| Connector management UI | Sources hub with health, coverage, last run, run triggers | 2–3 |
| Global search/graph | Entity explorer + relationship graph (future) | 2–3 |
| Local AI provider | Ollama / llama.cpp with RAG over platform objects; audit + prompts | 4 |

## 5. Phases, deliverables and acceptance criteria

### Phase 1 — Experience & control plane MVP (current)
Deliverables:
- New repo, plan, README, run scripts.
- FastAPI backend: OpenCTI adapter, overview aggregator, entity drill-down,
  dashboard CRUD in SQLite, source catalog, local AI placeholder + rule-based
  data brief.
- React/Vite SPA (ThreatLens brand): Command Center with 6 clickable KPI cards,
  ECharts threat/victim bars, world map, sector donut, source donut, malware
  polar area, activity area chart, heatmap; Explorer pages with search,
  filters and drill-down; Dashboards builder with provider-backed widgets;
  Sources hub; Assistant placeholder.
- Deployed as a non-invasive host service on VM port `8080`, taking over the
  Fortinet-allowed web port. The data engine's host publish moved to loopback
  `127.0.0.1:8082` (containers still use the internal network); ThreatLens v1
  fallback remains loopback 8081.
Acceptance:
- KPI cards click through to Explorer with matching counts.
- No OpenCTI/Filigran/Ask Ariane branding in the new UI.
- Creating a custom dashboard and adding widgets shows real data immediately.
- No console errors; responsive; token never leaves backend.
- Committed to local git; README/plan updated.

### Phase 2 — Data plane independence and Sources hub
- Own connector supervisor (Docker/K8s or systemd) + normalized storage.
- Move ransomware.live + MISP feed first; then MalwareBazaar (needs auth key)
  and MISP server (needs URL/key), threat-intel.xyz, MITRE.
- Connection health/coverage/last-run per source; trigger sync; backpressure.
- Incremental decommission of OpenCTI UI and optional decommission of OpenCTI
  engine after validation.

### Phase 3 — Feature parity replacement
- Investigation/case workspace, alert/triage, report authoring with Markdown
  + attachments, STIX export/import, saved views, tags/markings, graph view.
- Replace remaining OpenCTI UI flows used by analysts; no Enterprise gating.
- SSO/RBAC, audit trail, retention/backup UI.

### Phase 4 — Local AI assistant
- Ollama (default `qwen2.5`/`llama3.1` or organization-approved model) behind
  our API; no external calls.
- Tools: summarize dashboard, search entities, correlate sources, draft report,
  answer "what changed"; RAG over normalized objects; prompt/audit logs.
- Model selection, temperature, redaction/TLP enforcement, offline mode.

### Phase 5 — Hardening & scale
- HA/backup, observability, load tests, DR drills, security assessment,
  dependency/supply-chain review, onboarding docs.

## 6. Immediate implementation backlog (Phase 1)

1. [x] Create repo + clean-room plan + README.
2. [x] Backend FastAPI skeleton, OpenCTI GraphQL adapter, token loading from
   VM `.env` (never returned to client).
3. [x] `/api/overview` aggregation: 6 KPIs with 24h deltas, top threats,
   victims, countries, sectors, malware, report sources, 12 most active
   publication months timeline, weekday x hour publication heatmap.
4. [x] `/api/entities/{type}` normalized drill-down (search, cursor, markings,
   dates, source, type-specific meta) + Explorer detail drawer.
5. [x] `/api/dashboards` CRUD (SQLite) + provider resolution for interactive
   custom widgets; seeded Command Center template.
6. [x] `/api/sources` health/catalog from OpenCTI connectors + pending sources.
7. [x] Local AI placeholder: `/api/ai/status`, `/api/ai/brief` (deterministic
   local briefing); `/api/ai/chat` returns explicit "not configured" until
   Ollama is wired.
8. [x] Frontend SPA with ThreatLens branding (no OpenCTI/Filigran/Ask Ariane),
   clickable KPI cards, charts/map/heatmap, Explorer, Dashboards builder,
   Sources, Assistant.
9. [x] Deploy on VM port 8095, verify via HTTP/Playwright (0 console errors,
    no OpenCTI/Filigran/Ariane branding, custom dashboard persists live data),
    commit.
10. [x] Move ThreatLens onto Fortinet-allowed port 8080 and relocate the data
    engine host publish to loopback 8082; add 8080 to host-process hardening
    chain; verify direct workstation access and full Playwright QA.
11. [ ] Next: auth/login, saved filters, source drilldowns, local Ollama wiring.

## 7. Deployment and rollback

- ThreatLens Platform lives at `/home/cti/threatlens-platform` (app + venv +
  `data/`), served by systemd user unit `threatlens-platform.service` on
  `0.0.0.0:8095` (`OPENCTI_URL=http://127.0.0.1:8080`). Direct URL:
  `http://10.100.120.52:8095/` (all firewall ports were opened by the user on
  2026-12-23).
- The OpenCTI engine was restored to public `0.0.0.0:8080`
  (`OPENCTI_BIND=0.0.0.0`, `OPENCTI_PORT=8080`,
  `OPENCTI_HOST=10.100.120.52` in `/home/cti/opencti/.env`) so the original
  portal remains available at `http://10.100.120.52:8080/` while also serving
  as the internal data engine for ThreatLens via `http://127.0.0.1:8080`.
- Local MISP server: upstream `misp-docker` stack at `/home/cti/misp-docker`
  under compose project `misp`. `misp-nginx` is published on VM loopback
  `127.0.0.1:8083` only and attached to `opencti_default` so `connector-misp`
  reaches `http://misp-nginx:8080`. MISP secrets live in chmod-600 `.env` files
  (never committed or printed); connector keys (`MISP_URL`, `MISP_KEY`,
  `MALWAREBAZAAR_AUTH_KEY`, ...) live in `/home/cti/opencti/.env`.
- MalwareBazaar connector (`profile malwarebazaar`) is active and healthy;
  MISP server connector runs under `profile misp-server`.
- Rollback: stop `threatlens-platform.service` to hide the ThreatLens UI; the
  OpenCTI portal on 8080 and legacy ThreatLens v1 on loopback 8081 remain
  available. Do not run `docker compose down -v` on either stack (volumes hold
  ingested data and MISP state).
- Backend reads `/home/cti/opencti/.env` only for `OPENCTI_ADMIN_TOKEN` and
  sanitizes upstream vendor/engine names before returning data to the browser.

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| GraphQL API changes/rate limits | Adapter isolates queries; cache + timeouts; fallback error UI; Phase 2 own storage |
| Data volume (35k historical victims) | Server-side aggregation/caching; pagination; do not fetch full history in one request |
| Clean-room contamination | New repo only; no OpenCTI source imports; review checklist per PR |
| Token leakage | Server-side env only; health endpoint never returns secrets; logs redacted |
| Replacing too much at once | Incremental phases; keep OpenCTI running; rollback unit stop |
| AI cost/privacy | Local Ollama only; no external API; TLP filter before prompts |

## 9. Definition of done for the clean-room transition

- All analyst-facing workflows run in ThreatLens Platform with ThreatLens
  branding; no OpenCTI/Filigran marks or upsell UI.
- Every dashboard tile, tab and figure is interactive and backed by a live
  provider; custom dashboards persist in our store and render data.
- Data sources are managed by our supervisor or documented adapter layer.
- Local AI assistant is optional, private and audited.
- OpenCTI can be decommissioned without breaking ingestion or analyst access.

## 10. Progress log

### 2026-12-23 - Full portal tab parity, map rework, MISP + MalwareBazaar

- Ports: OpenCTI engine restored to public `0.0.0.0:8080`; ThreatLens moved to
  `0.0.0.0:8095`; MISP nginx stays loopback-only on `127.0.0.1:8083`.
- Backend (`backend/opencti.py`, `backend/app.py`):
  - Entity tab catalog covering all captured portal groups: Analyses, Cases,
    Events, Observations, Threats, Arsenal, Techniques, Entities, Locations,
    plus Data -> Entities. Each tab is backed by its live entity type; unknown
    types return a clean zero-state.
  - Observable subtypes (`Observables`, `Artifacts`, ...) query
    `stixCyberObservables`; core objects query `stixCoreObjects` with explicit
    `entity_type` filters.
  - New endpoints: `/api/catalog`, `/api/relationships`, `/api/data/import`,
    `/api/data/processing`, `/api/data/sharing`, `/api/data/restriction`,
    `/api/data/trash`, `/api/settings`, `/api/integrations`.
   - `/api/sources` now lists only external-import connectors and derives the
     pending list (and AI brief bullet) from live connector state, so MISP
     Server / MalwareBazaar drop out of "pending" as soon as they are active.
   - Command Center source coverage now combines report-author volume with
     labeled MalwareBazaar records, MITRE ATT&CK knowledge objects and reference
     dataset objects; the report-author donut remains separate and explicitly
     labeled. Explorer queries sort by original object creation date descending
     so newest records appear first instead of ingestion-order backfill.
  - World Map country aggregation limit raised from 100 to 300 rows; upstream
    `Filigran`/`OpenCTI` source names are neutralized to "Reference Datasets".
- Frontend:
  - Collapsible sidebar groups mirroring the portal: Workspace (Command
    Center, Dashboards, Investigations, PIR), Analyses, Cases, Events,
    Observations, Threats, Arsenal, Techniques, Entities, Locations, plus
    Platform (Integrations, Data, Settings, Assistant).
  - New pages: Investigations (analyst workspaces), PIR (auto-derived from live
    telemetry), Integrations (integration catalog with clickable core tabs and
    per-integration status), Data (Relationships, Import, Processing, Data
    sharing, Restriction, Trash), Settings (Parameters, Security,
    Customization, Taxonomies, Activity, File indexing). Vendor experience /
    upsell tabs are intentionally omitted.
  - Explorer shows the active group's tabs, handles zero-state tabs, and adds
    related-indicator/observable shortcuts for reports.
  - World Map reworked to yellow-to-red intensity ramp (`#fff59d` ->
    `#b71c1c`), stronger borders and hover labels, zoom/pan, continuous legend,
    and a clickable top-10 country ranking beside the map. Sectors, sources,
    timeline and heatmap charts are now clickable drill-downs too.
- Integrations: MalwareBazaar connector active (observables, artifacts,
  indicators); MISP server deployed via `misp-docker` (`misp` project) and
  wired to `connector-misp` through `opencti_default`.

### Next steps

- [x] Finish MISP first-run component updates, start `misp-nginx`, and verify
      end-to-end connector registration and ingestion. The local MISP server
      currently has zero published events, so its truthful source count is 0
      until events are added.
- [ ] Wire a local Ollama endpoint (`OLLAMA_URL`, `THREATLENS_AI_MODEL`) for
      the local-only Assistant chat.
- [ ] Authentication/login, saved filters, audit log.
