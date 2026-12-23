# Audit remediation status — 2026-12-23

This branch contains a first set of audited fixes; it does **not** close every finding in `AUDIT_2026-12-23.md` (on the audit branch).

## Fixed and verified

- Command Center now separates imported/source coverage (7 cards) from **upstream feed snapshots, not imported** (3 cards). It no longer adds those categories into a misleading “total tracked records.”
- MISP Feed/CIRCL integration counts resolve by explicit source key, matching its 1 report in overview.
- MalwareBazaar coverage reports 12 labeled core objects, 6 labeled observables, with 6 artifacts explicitly labeled as a **subset** rather than another additive total.
- The world map spans the full dashboard grid; Chromium at 1366px measured its map canvas at 810px instead of 267px.
- Fake source-author/related-object drilldowns were removed or relabeled. Country map clicks open country records; source tabs explicitly say they open global lists, not source-filtered records.
- Data Sharing now displays available integration record/type totals instead of only report totals.
- External References and Sightings expose `supported: false`; Explorer explains these are not queried. Trash says its listing is unavailable rather than asserting upstream trash is empty.
- Explorer same-slug query navigation and load-more response races have guards. Source attribution regression tests added.

Verification: frontend TypeScript/Vite build passed; backend syntax passed; two backend regression tests passed in the VM virtualenv; live `/api/health`, `/api/overview`, `/api/sources`, `/api/entities/external-references` passed. Chromium showed 7 source and 3 upstream-feed cards, an 810px map, the unsupported-state warning, no fake “Related” buttons, and no JavaScript errors.

## Still open

1. **Authentication/TLS (P0):** requires a certificate from the organization's internal CA and its DNS hostname. No such certificate/key was present on the VM at audit time. Do not publish a new untrusted CA or silently replace the working HTTP listener. Plan: provision an internal-CA server certificate with SAN for the intended hostname, install TLS termination (HTTPS-only with HTTP redirect), add a real authenticated session/role model for CTI reads and dashboard writes, and test rollback and browser trust. Until then restrict 8095 to trusted VPN/network clients.
2. Actual source/author and relationship-filtered Explorer APIs; buttons now avoid claiming false relationships, but evidence drilldowns remain unavailable.
3. OpenPhish, SSLBL and MISP metadata ingestion: only public feed counts are present, not OpenCTI imported objects.
4. Rich MalwareBazaar sample detail endpoint and panel.
5. Requested OpenCTI-style visual map/chart redesign; the map layout width is fixed, not a visual replica.
6. MISP server currently has no events; healthy connector does not create data.
7. Genuine soft-delete, investigations/PIR workflow, file indexing, editable settings, and assistant chat need product/backend implementation. The present read-only/placeholder views are not those workflows.
8. Full automated UI/API contract, provenance and security test suites are still needed; two narrow regression tests are not full coverage.
