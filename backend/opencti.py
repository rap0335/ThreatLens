"""Server-side OpenCTI GraphQL adapter for ThreatLens Platform.

Clean-room implementation: only talks to the public OpenCTI GraphQL endpoint.
Tokens are read from the server environment or the OpenCTI .env file and are
never exposed to clients.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import Any

ENV_FILE = os.environ.get("OPENCTI_ENV_FILE", "/home/cti/opencti/.env")
OPENCTI_URL = os.environ.get("OPENCTI_URL", "http://127.0.0.1:8080").rstrip("/")
GRAPHQL_URL = f"{OPENCTI_URL}/graphql"

_cache_lock = threading.Lock()
_cache: dict[str, tuple[float, Any]] = {}


def _read_token() -> str:
    token = os.environ.get("OPENCTI_TOKEN", "").strip()
    if token:
        return token
    try:
        with open(ENV_FILE, "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("OPENCTI_ADMIN_TOKEN="):
                    return line.split("=", 1)[1].strip()
    except OSError as exc:
        raise RuntimeError(f"OpenCTI token not available: {exc}") from exc
    raise RuntimeError("OPENCTI_ADMIN_TOKEN not found")


class OpenCTIError(RuntimeError):
    pass


# Attribution rules for the source-filtered Explorer. Connector-created objects
# carry the importing organization as createdBy; MalwareBazaar tags records with
# a source label instead. These keys are accepted by /api/entities/{type}?source=.
SOURCE_FILTERS: dict[str, dict[str, Any]] = {
    "ransomwarelive": {
        "name": "Ransomware.live",
        "identities": ["Ransomware.Live"],
    },
    "misp-server": {
        "name": "MISP Server",
        "identities": ["MISP"],
    },
    "misp-feed": {
        "name": "MISP Feed - CIRCL OSINT",
        "identities": ["ESET", "CIRCL", "MISP Feed - CIRCL OSINT"],
    },
    "malwarebazaar": {
        "name": "MalwareBazaar Recent Additions",
        "labels": ["malware-bazaar"],
    },
    "threat-intel-xyz": {
        "name": "threat-intel.xyz Feed Catalog",
        "identities": ["threat-intel.xyz"],
    },
    "mitre": {
        "name": "MITRE ATT&CK",
        "identities": ["The MITRE Corporation", "MITRE ATT&CK"],
    },
    "reference": {
        "name": "Reference Datasets",
        "identities": ["Filigran", "Reference Datasets"],
    },
    "openphish": {
        "name": "OpenPhish Public Feed",
        "identities": ["OpenPhish"],
    },
    "sslbl": {
        "name": "abuse.ch SSL Blacklist",
        "identities": ["Abuse.ch SSL Blacklist", "abuse.ch SSL Blacklist", "SSLBL"],
    },
    "misp-feed-metadata": {
        "name": "MISP Feed Metadata",
        "identities": ["MISP Feed Metadata"],
    },
}


def clean_source_name(value: str | None) -> str:
    """Replace engine-vendor names in upstream source metadata for display."""
    name = (value or "").strip() or "Unknown"
    return name.replace("Filigran", "Reference Datasets").replace("OpenCTI", "Reference")


class OpenCTIClient:
    def __init__(self) -> None:
        self._token = _read_token()

    def graphql(self, query: str, variables: dict[str, Any] | None = None,
                timeout: int = 45) -> dict[str, Any]:
        payload = json.dumps({"query": query, "variables": variables or {}}).encode()
        req = urllib.request.Request(
            GRAPHQL_URL,
            data=payload,
            headers={
                "Authorization": f"Bearer {self._token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise OpenCTIError(f"OpenCTI request failed: {exc}") from exc
        if data.get("errors"):
            first = data["errors"][0]
            raise OpenCTIError(first.get("message", "GraphQL error"))
        return data.get("data") or {}

    # ------------------------------------------------------------------ cache
    def _cached(self, key: str, ttl: int, builder):
        now = time.time()
        with _cache_lock:
            hit = _cache.get(key)
            if hit and now - hit[0] < ttl:
                return hit[1]
        value = builder()
        with _cache_lock:
            _cache[key] = (time.time(), value)
        return value

    # ---------------------------------------------------------------- counts
    def _count(self, client: "OpenCTIClient", entity_type: str,
               since: dt.datetime | None = None) -> int:
        filters: dict[str, Any] = {
            "mode": "and",
            "filters": [{
                "key": ["entity_type"], "values": [entity_type],
                "operator": "eq", "mode": "or",
            }],
            "filterGroups": [],
        }
        if since is not None:
            filters["filters"].append({
                "key": ["created_at"], "values": [since.isoformat().replace("+00:00", "Z")],
                "operator": "gt", "mode": "or",
            })
        q = (
            'query($filters: FilterGroup) { '
            'stixCoreObjects(types: ["Stix-Core-Object"], first: 1, filters: $filters) { '
            'pageInfo { globalCount } } }'
        )
        data = self.graphql(q, {"filters": filters})
        return int((data.get("stixCoreObjects") or {}).get("pageInfo", {}).get("globalCount") or 0)

    def counts_for(self, entity_types: list[str]) -> dict[str, dict[str, int]]:
        since = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=24)
        out: dict[str, dict[str, int]] = {}
        with ThreadPoolExecutor(max_workers=6) as pool:
            total_futs = {t: pool.submit(self._count, self, t) for t in entity_types}
            recent_futs = {t: pool.submit(self._count, self, t, since) for t in entity_types}
            for t in entity_types:
                out[t] = {
                    "total": total_futs[t].result(),
                    "recent": recent_futs[t].result(),
                }
        return out

    # ---------------------------------------------------------- distributions
    REL_DIST_QUERY = """
    query($filters: FilterGroup, $isTo: Boolean, $limit: Int) {
      stixRelationshipsDistribution(
        field: "internal_id", operation: count, isTo: $isTo,
        limit: $limit, filters: $filters
      ) {
        label
        value
        entity {
          __typename
          ... on IntrusionSet { name }
          ... on ThreatActorGroup { name }
          ... on ThreatActorIndividual { name }
          ... on Campaign { name }
          ... on Sector { name }
          ... on Country { name x_opencti_aliases latitude longitude }
          ... on Organization { name }
          ... on City { name }
          ... on Region { name }
          ... on Event { name }
          ... on Malware { name }
        }
      }
    }
    """

    @staticmethod
    def _fg(filters: list[dict[str, Any]], groups: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        return {"mode": "and", "filters": filters, "filterGroups": groups or []}

    def _identity_ids(self, names: list[str]) -> list[str]:
        if not names:
            return []

        def build() -> list[str]:
            ids: set[str] = set()
            q = (
                'query($search: String) { stixCoreObjects(types: ["Organization"], '
                'search: $search, first: 25) { edges { node { id representative { main } } } } }'
            )
            for name in names:
                data = self.graphql(q, {"search": name})
                for edge in ((data.get("stixCoreObjects") or {}).get("edges") or []):
                    node = edge.get("node") or {}
                    main = (node.get("representative") or {}).get("main") or ""
                    if main.casefold() == name.casefold() and node.get("id"):
                        ids.add(str(node["id"]))
            return sorted(ids)

        key = "source-identities:" + "|".join(sorted(n.casefold() for n in names))
        return self._cached(key, 300, build)

    def _source_conditions(self, source_key: str) -> list[dict[str, Any]]:
        spec = SOURCE_FILTERS.get(source_key) or {}
        conditions: list[dict[str, Any]] = []
        ids = self._identity_ids(list(spec.get("identities") or []))
        if ids:
            conditions.append({
                "key": ["createdBy"], "values": ids, "operator": "eq", "mode": "or",
            })
        labels = list(spec.get("labels") or [])
        if labels:
            conditions.append({
                "key": ["objectLabel"], "values": labels, "operator": "eq", "mode": "or",
            })
        return conditions

    @staticmethod
    def _source_filter_group(
        conditions: list[dict[str, Any]], base: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        filters = list(base or [])
        groups: list[dict[str, Any]] = []
        if len(conditions) == 1:
            filters.append(conditions[0])
        elif len(conditions) > 1:
            # Conditions within a source are alternatives (author OR label).
            groups.append({"mode": "or", "filters": conditions, "filterGroups": []})
        return {"mode": "and", "filters": filters, "filterGroups": groups}

    def _source_count(self, source_key: str, entity_type: str = "", observable: bool = False) -> int:
        """Count records for one integration and category, never the global catalog."""
        try:
            conditions = self._source_conditions(source_key)
            if not conditions:
                return 0
            if observable:
                types = ["Stix-Cyber-Observable"] if entity_type in ("", "Stix-Cyber-Observable") else [entity_type]
                q = (
                    'query($types: [String!], $filters: FilterGroup) { '
                    'stixCyberObservables(types: $types, first: 1, filters: $filters) { '
                    'pageInfo { globalCount } } }'
                )
                data = self.graphql(q, {
                    "types": types,
                    "filters": self._source_filter_group(conditions),
                })
                return int(((data.get("stixCyberObservables") or {}).get("pageInfo") or {}).get("globalCount") or 0)
            base: list[dict[str, Any]] = []
            if entity_type not in ("", "Stix-Core-Object"):
                base.append({
                    "key": ["entity_type"], "values": [entity_type], "operator": "eq", "mode": "or",
                })
            q = (
                'query($filters: FilterGroup) { '
                'stixCoreObjects(types: ["Stix-Core-Object"], first: 1, filters: $filters) { '
                'pageInfo { globalCount } } }'
            )
            data = self.graphql(q, {"filters": self._source_filter_group(conditions, base)})
            return int(((data.get("stixCoreObjects") or {}).get("pageInfo") or {}).get("globalCount") or 0)
        except OpenCTIError:
            return 0

    def _distribution(self, filters: list[dict[str, Any]], is_to: bool,
                      limit: int = 10) -> list[dict[str, Any]]:
        data = self.graphql(self.REL_DIST_QUERY, {
            "filters": self._fg(filters), "isTo": is_to, "limit": limit,
        })
        rows = data.get("stixRelationshipsDistribution") or []
        result = []
        for row in rows:
            ent = row.get("entity") or {}
            name = ent.get("name") or ent.get("representative", {}).get("main") or row.get("label") or "Unknown"
            item: dict[str, Any] = {
                "name": name,
                "value": int(row.get("value") or 0),
                "type": ent.get("__typename", "Unknown"),
            }
            if ent.get("x_opencti_aliases"):
                item["aliases"] = ent.get("x_opencti_aliases")
            if ent.get("latitude") is not None:
                item["lat"] = ent.get("latitude")
                item["lon"] = ent.get("longitude")
            result.append(item)
        return result

    # ------------------------------------------------------------ report scan
    def _scan_reports(self) -> dict[str, Any]:
        """Fetch report metadata pages and aggregate timeline/heatmap/sources.

        OpenCTI's entity distribution API does not resolve author/source labels
        for reports, so we aggregate these dimensions from a paginated scan of
        report metadata. Cached for 60s.
        """
        q = """
        query($first: Int, $after: ID) {
          reports(first: $first, after: $after, orderBy: created_at, orderMode: desc) {
            pageInfo { endCursor hasNextPage globalCount }
            edges { node { id created created_at createdBy { name } } }
          }
        }
        """
        rows: list[dict[str, Any]] = []
        cursor = None
        total = 0
        for _ in range(40):
            data = self.graphql(q, {"first": 500, "after": cursor})
            conn = data.get("reports") or {}
            page = conn.get("pageInfo") or {}
            total = int(page.get("globalCount") or 0)
            for edge in conn.get("edges") or []:
                node = edge.get("node") or {}
                rows.append({
                    "created": node.get("created"),
                    "created_at": node.get("created_at"),
                    "source": clean_source_name((node.get("createdBy") or {}).get("name")),
                })
            if not page.get("hasNextPage"):
                break
            cursor = page.get("endCursor")
            if not cursor:
                break

        now = dt.datetime.now(dt.timezone.utc)
        # Monthly activity across all report dates; expose the 12 most active
        # months in chronological order so the chart reflects real data rather
        # than empty recent buckets when a source publishes with older dates.
        month_counts: dict[str, int] = {}
        # Weekday x hour publication heatmap (UTC) across all scanned reports.
        heat_cells: dict[tuple[int, int], int] = {}
        source_counts: dict[str, int] = {}
        for row in rows:
            source_counts[row["source"]] = source_counts.get(row["source"], 0) + 1
            raw = row.get("created") or row.get("created_at")
            if raw:
                try:
                    d = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
                    key = f"{d.year:04d}-{d.month:02d}"
                    month_counts[key] = month_counts.get(key, 0) + 1
                    cell = (d.weekday(), d.hour)
                    heat_cells[cell] = heat_cells.get(cell, 0) + 1
                except ValueError:
                    pass
        top_months = sorted(
            sorted(month_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:12],
            key=lambda kv: kv[0],
        )
        timeline = []
        for key, count in top_months:
            yy, mm = int(key[:4]), int(key[5:7])
            timeline.append({
                "month": key,
                "label": dt.date(yy, mm, 1).strftime("%b %Y"),
                "value": count,
            })
        sources = [{"name": k, "value": v} for k, v in sorted(source_counts.items(), key=lambda kv: -kv[1])]
        heatmap = [
            {"dow": dow, "hour": hour, "value": value}
            for (dow, hour), value in sorted(heat_cells.items())
        ]
        return {
            "report_total": total,
            "timeline": timeline,
            "heatmap": heatmap,
            "sources": sources,
            "heatmap_start": "0000-00-00",
            "heatmap_end": now.date().isoformat(),
        }

    def _count_label(self, label: str, observable: bool = False,
                     observable_type: str | None = None) -> int:
        """Count records carrying a source label without exposing engine fields."""
        root = "stixCyberObservables" if observable else "stixCoreObjects"
        types = (
            f'types: ["{observable_type}"], ' if observable and observable_type
            else ("" if observable else 'types: ["Stix-Core-Object"], ')
        )
        q = f"""
        query($filters: FilterGroup) {{
          {root}({types}first: 1, filters: $filters) {{
            pageInfo {{ globalCount }}
          }}
        }}
        """
        filters = self._fg([{
            "key": ["objectLabel"],
            "values": [label],
            "operator": "eq",
            "mode": "or",
        }])
        try:
            data = self.graphql(q, {"filters": filters})
            return int(((data.get(root) or {}).get("pageInfo") or {}).get("globalCount") or 0)
        except OpenCTIError:
            return 0

    def _source_coverage(
        self,
        scan: dict[str, Any],
        counts: dict[str, dict[str, int]],
        connectors: list[dict[str, Any]],
        malware_bazaar_core: int,
        malware_bazaar_observables: int,
        malware_bazaar_artifacts: int,
    ) -> list[dict[str, Any]]:
        """Return source-attributed coverage. Counts match the Explorer filters."""
        def connector(*names: str) -> dict[str, Any] | None:
            # Prefer an exact connector name, then fall back to an alias match.
            exact = next((c for c in connectors if c["name"].lower() in names), None)
            return exact or next(
                (c for c in connectors if any(n in c["name"].lower() for n in names)),
                None,
            )

        specs: list[tuple[str, str, tuple[str, ...], str, str, list[tuple[str, str, bool]]]] = [
            ("ransomwarelive", "Ransomware.live", ("ransomware.live",), "records", "", [
                ("reports", "Report", False), ("intrusion_sets", "Intrusion-Set", False),
                ("country", "Country", False), ("sector", "Sector", False),
            ]),
            ("threat-intel-xyz", "threat-intel.xyz", ("threat-intel.xyz",), "records", "", [
                ("reports", "Report", False), ("indicators", "Indicator", False),
                ("observables", "Stix-Cyber-Observable", True),
            ]),
            ("misp-feed", "MISP Feed · CIRCL OSINT", ("misp feed", "circl"), "records", "", [
                ("reports", "Report", False), ("indicators", "Indicator", False),
                ("observables", "Stix-Cyber-Observable", True),
            ]),
            ("misp-server", "MISP Server", ("misp",), "records", "", [
                ("reports", "Report", False), ("indicators", "Indicator", False),
                ("observables", "Stix-Cyber-Observable", True),
                ("intrusion_sets", "Intrusion-Set", False), ("malware", "Malware", False),
            ]),
            ("malwarebazaar", "MalwareBazaar", ("malwarebazaar",), "labeled records", "malwarebazaar", []),
            ("mitre", "MITRE ATT&CK", ("mitre",), "knowledge objects", "", [
                ("malware", "Malware", False), ("intrusion_set", "Intrusion-Set", False),
                ("attack_pattern", "Attack-Pattern", False), ("tool", "Tool", False),
                ("course_of_action", "Course-Of-Action", False), ("data_source", "Data-Source", False),
                ("data_component", "Data-Component", False), ("campaign", "Campaign", False),
            ]),
            ("reference", "Reference Datasets", ("reference",), "reference objects", "", [
                ("country", "Country", False), ("sector", "Sector", False),
                ("organization", "Organization", False),
            ]),
        ]
        tasks = [(key, name, obj_key, etype, obs)
                 for key, name, _, _, _, fields in specs for obj_key, etype, obs in fields]
        measured: dict[tuple[str, str], int] = {}
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {
                (key, obj_key): pool.submit(self._source_count, key, etype, obs)
                for key, name, obj_key, etype, obs in tasks
            }
            for ident, future in futures.items():
                measured[ident] = future.result()
        out = []
        for key, name, aliases, unit, custom, fields in specs:
            if custom == "malwarebazaar":
                mb_core = max(0, malware_bazaar_core - malware_bazaar_observables)
                total = mb_core + malware_bazaar_observables
                object_totals = {
                    "core_objects": mb_core,
                    "observables": malware_bazaar_observables,
                    "artifacts_subset": malware_bazaar_artifacts,
                }
            else:
                object_totals = {obj_key: measured.get((key, obj_key), 0) for obj_key, _, _ in fields}
                total = sum(object_totals.values())
            c = connector(*aliases)
            out.append({
                "name": name,
                "value": int(total),
                "unit": unit,
                "active": bool(c and c.get("active")),
                "status": (c or {}).get("status", "not_configured"),
                "last_seen_at": (c or {}).get("last_seen_at"),
                "total_records": int(total),
                "object_totals": object_totals,
            })
        return out

    # --------------------------------------------------------------- overview
    KPI_DEFS = [
        ("reports", "Reports", "Report", "reports", "#2563eb"),
        ("indicators", "Indicators", "Indicator", "indicators", "#7c3aed"),
        ("malware", "Malware", "Malware", "malware", "#ea580c"),
        ("intrusion_sets", "Intrusion Sets", "Intrusion-Set", "intrusion-sets", "#0d9488"),
        ("observables", "Observables", "Stix-Cyber-Observable", "observables", "#db2777"),
        ("attack_patterns", "Attack Patterns", "Attack-Pattern", "attack-patterns", "#4f46e5"),
    ]

    def overview(self) -> dict[str, Any]:
        return self._cached("overview", 20, self._build_overview)

    def _build_overview(self) -> dict[str, Any]:
        types = [d[2] for d in self.KPI_DEFS] + [
            "Tool", "Course-Of-Action", "Data-Source", "Data-Component",
            "Country", "Sector", "Organization",
        ]
        with ThreadPoolExecutor(max_workers=8) as pool:
            counts_f = pool.submit(self.counts_for, types)
            threats_f = pool.submit(
                self._distribution,
                [
                    {"key": ["fromTypes"], "values": ["Threat-Actor", "Intrusion-Set", "Campaign"], "operator": "eq", "mode": "or"},
                    {"key": ["entity_type"], "values": ["stix-core-relationship"], "operator": "eq", "mode": "or"},
                ], False, 10,
            )
            victims_f = pool.submit(
                self._distribution,
                [
                    {"key": ["toTypes"], "values": ["Identity", "Location", "Event"], "operator": "eq", "mode": "or"},
                    {"key": ["relationship_type"], "values": ["targets"], "operator": "eq", "mode": "or"},
                ], True, 10,
            )
            countries_f = pool.submit(
                self._distribution,
                [
                    {"key": ["relationship_type"], "values": ["targets"], "operator": "eq", "mode": "or"},
                    {"key": ["toTypes"], "values": ["Country"], "operator": "eq", "mode": "or"},
                ], True, 300,
            )
            sectors_f = pool.submit(
                self._distribution,
                [
                    {"key": ["relationship_type"], "values": ["targets"], "operator": "eq", "mode": "or"},
                    {"key": ["toTypes"], "values": ["Sector"], "operator": "eq", "mode": "or"},
                ], True, 10,
            )
            malware_f = pool.submit(
                self._distribution,
                [
                    {"key": ["fromTypes"], "values": ["Malware"], "operator": "eq", "mode": "or"},
                    {"key": ["entity_type"], "values": ["uses"], "operator": "eq", "mode": "or"},
                ], False, 10,
            )
            scan_f = pool.submit(self._scan_reports)
            connectors_f = pool.submit(self.connectors)
            malware_bazaar_core_f = pool.submit(self._count_label, "malware-bazaar", False)
            malware_bazaar_obs_f = pool.submit(self._count_label, "malware-bazaar", True)
            malware_bazaar_artifacts_f = pool.submit(self._count_label, "malware-bazaar", True, "Artifact")

            counts = counts_f.result()
            threats = threats_f.result()
            victims = victims_f.result()
            countries = countries_f.result()
            sectors = sectors_f.result()
            malware = malware_f.result()
            scan = scan_f.result()
            connectors = connectors_f.result()
            malware_bazaar_core = malware_bazaar_core_f.result()
            malware_bazaar_observables = malware_bazaar_obs_f.result()
            malware_bazaar_artifacts = malware_bazaar_artifacts_f.result()

        kpis = []
        for key, label, etype, slug, accent in self.KPI_DEFS:
            c = counts.get(etype, {"total": 0, "recent": 0})
            kpis.append({
                "key": key,
                "label": label,
                "value": c["total"],
                "delta": c["recent"],
                "entity_type": etype,
                "slug": slug,
                "accent": accent,
            })
        return {
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "kpis": kpis,
            "threats": threats,
            "victims": victims,
            "countries": countries,
            "sectors": sectors,
            "malware": malware,
            "sources": scan["sources"],
            "source_coverage": self._source_coverage(
                scan, counts, connectors, malware_bazaar_core,
                malware_bazaar_observables, malware_bazaar_artifacts,
            ),
            "timeline": scan["timeline"],
            "heatmap": scan["heatmap"],
            "heatmap_start": scan["heatmap_start"],
            "heatmap_end": scan["heatmap_end"],
            "report_total": scan["report_total"],
        }

    # --------------------------------------------------------------- explorer
    # Clean-room entity catalog mirroring the portal's analytical groups. Each
    # tab is backed by a live type in the internal data engine.
    ENTITY_TABS: list[dict[str, Any]] = [
        # Analyses
        {"group": "Analyses", "slug": "reports", "label": "Reports", "type": "Report", "query": "core"},
        {"group": "Analyses", "slug": "groupings", "label": "Groupings", "type": "Grouping", "query": "core"},
        {"group": "Analyses", "slug": "malware-analyses", "label": "Malware analyses", "type": "Malware-Analysis", "query": "core"},
        {"group": "Analyses", "slug": "security-coverages", "label": "Security coverages", "type": "Security-Coverage", "query": "core"},
        {"group": "Analyses", "slug": "notes", "label": "Notes", "type": "Note", "query": "core"},
        {"group": "Analyses", "slug": "external-references", "label": "External references", "type": "External-Reference", "query": "none"},
        # Cases
        {"group": "Cases", "slug": "incident-responses", "label": "Incident responses", "type": "Case-Incident", "query": "core"},
        {"group": "Cases", "slug": "requests-for-information", "label": "Requests for information", "type": "Case-Rfi", "query": "core"},
        {"group": "Cases", "slug": "requests-for-takedown", "label": "Requests for takedown", "type": "Case-Rft", "query": "core"},
        {"group": "Cases", "slug": "tasks", "label": "Tasks", "type": "Task", "query": "core"},
        {"group": "Cases", "slug": "feedbacks", "label": "Feedbacks", "type": "Feedback", "query": "core"},
        # Events
        {"group": "Events", "slug": "incidents", "label": "Incidents", "type": "Incident", "query": "core"},
        {"group": "Events", "slug": "sightings", "label": "Sightings", "type": "Sighting", "query": "none"},
        {"group": "Events", "slug": "observed-data", "label": "Observed data", "type": "Observed-Data", "query": "core"},
        # Observations
        {"group": "Observations", "slug": "observables", "label": "Observables", "type": "Stix-Cyber-Observable", "query": "observable"},
        {"group": "Observations", "slug": "artifacts", "label": "Artifacts", "type": "Artifact", "query": "observable"},
        {"group": "Observations", "slug": "indicators", "label": "Indicators", "type": "Indicator", "query": "core"},
        {"group": "Observations", "slug": "infrastructures", "label": "Infrastructures", "type": "Infrastructure", "query": "core"},
        # Threats
        {"group": "Threats", "slug": "threat-actors-group", "label": "Threat actors (group)", "type": "Threat-Actor-Group", "query": "core"},
        {"group": "Threats", "slug": "threat-actors-individual", "label": "Threat actors (individual)", "type": "Threat-Actor-Individual", "query": "core"},
        {"group": "Threats", "slug": "intrusion-sets", "label": "Intrusion sets", "type": "Intrusion-Set", "query": "core"},
        {"group": "Threats", "slug": "campaigns", "label": "Campaigns", "type": "Campaign", "query": "core"},
        # Arsenal
        {"group": "Arsenal", "slug": "malware", "label": "Malware", "type": "Malware", "query": "core"},
        {"group": "Arsenal", "slug": "channels", "label": "Channels", "type": "Channel", "query": "core"},
        {"group": "Arsenal", "slug": "tools", "label": "Tools", "type": "Tool", "query": "core"},
        {"group": "Arsenal", "slug": "vulnerabilities", "label": "Vulnerabilities", "type": "Vulnerability", "query": "core"},
        # Techniques
        {"group": "Techniques", "slug": "attack-patterns", "label": "Attack patterns", "type": "Attack-Pattern", "query": "core"},
        {"group": "Techniques", "slug": "narratives", "label": "Narratives", "type": "Narrative", "query": "core"},
        {"group": "Techniques", "slug": "courses-of-action", "label": "Courses of action", "type": "Course-Of-Action", "query": "core"},
        {"group": "Techniques", "slug": "data-components", "label": "Data components", "type": "Data-Component", "query": "core"},
        {"group": "Techniques", "slug": "data-sources", "label": "Data sources", "type": "Data-Source", "query": "core"},
        # Entities
        {"group": "Entities", "slug": "sectors", "label": "Sectors", "type": "Sector", "query": "core"},
        {"group": "Entities", "slug": "events", "label": "Events", "type": "Event", "query": "core"},
        {"group": "Entities", "slug": "organizations", "label": "Organizations", "type": "Organization", "query": "core"},
        {"group": "Entities", "slug": "security-platforms", "label": "Security platforms", "type": "SecurityPlatform", "query": "core"},
        {"group": "Entities", "slug": "systems", "label": "Systems", "type": "System", "query": "core"},
        {"group": "Entities", "slug": "individuals", "label": "Individuals", "type": "Individual", "query": "core"},
        # Locations
        {"group": "Locations", "slug": "regions", "label": "Regions", "type": "Region", "query": "core"},
        {"group": "Locations", "slug": "countries", "label": "Countries", "type": "Country", "query": "core"},
        {"group": "Locations", "slug": "administrative-areas", "label": "Administrative areas", "type": "Administrative-Area", "query": "core"},
        {"group": "Locations", "slug": "cities", "label": "Cities", "type": "City", "query": "core"},
        {"group": "Locations", "slug": "positions", "label": "Positions", "type": "Position", "query": "core"},
        # Data
        {"group": "Data", "slug": "all-entities", "label": "Entities", "type": "Stix-Core-Object", "query": "core"},
    ]
    SLUG_TO_TYPE = {t["slug"]: t["type"] for t in ENTITY_TABS}
    TYPE_TO_SLUG = {t["type"]: t["slug"] for t in ENTITY_TABS}
    TAB_BY_SLUG = {t["slug"]: t for t in ENTITY_TABS}
    # Backwards-compatible aliases from the first ThreatLens release.
    SLUG_ALIASES = {"threat-actors": "threat-actors-group"}
    OBSERVABLE_TYPES = {
        "Stix-Cyber-Observable", "Artifact", "StixFile", "Stixfile", "Domain-Name", "Url",
        "IPv4-Addr", "IPv6-Addr", "Email-Addr", "Windows-Registry-Key", "Text", "Mac-Addr",
        "User-Account", "Mutex", "Process", "Software", "Hostname", "X509-Certificate",
        "Email-Message", "Network-Traffic", "Cryptographic-Key", "Cryptocurrency-Wallet",
        "Credential", "User-Agent", "Bank-Account", "Phone-Number", "Payment-Card",
        "Media-Content", "Persona", "IMEI", "ICCID", "IMSI", "Tracking-Number",
    }

    ENTITY_QUERY = """
    query($filters: FilterGroup, $first: Int, $after: ID, $search: String) {
      stixCoreObjects(
        types: ["Stix-Core-Object"], first: $first, after: $after, search: $search,
        orderBy: created, orderMode: desc, filters: $filters
      ) {
        pageInfo { globalCount hasNextPage endCursor }
        edges {
          cursor
          node {
            id
            entity_type
            representative { main secondary }
            created_at
            createdBy { name }
            objectMarking { definition }
            objectLabel { value }
            ... on Report { name created published report_types }
            ... on Indicator { name created pattern_type pattern x_opencti_score valid_from }
            ... on Malware { name created }
            ... on IntrusionSet { name created }
            ... on AttackPattern { name created x_mitre_id }
            ... on StixCyberObservable { observable_value }
          }
        }
      }
    }
    """

    OBSERVABLE_QUERY = """
    query($types: [String!], $first: Int, $after: ID, $search: String, $filters: FilterGroup) {
      stixCyberObservables(
        types: $types, first: $first, after: $after, search: $search,
        orderBy: created_at, orderMode: desc, filters: $filters
      ) {
        pageInfo { globalCount hasNextPage endCursor }
        edges {
          cursor
          node {
            id
            entity_type
            representative { main secondary }
            created_at
            createdBy { name }
            objectMarking { definition }
            objectLabel { value }
            ... on StixCyberObservable { observable_value }
          }
        }
      }
    }
    """

    RELATIONSHIPS_QUERY = """
    query($first: Int, $after: ID, $search: String) {
      stixCoreRelationships(
        first: $first, after: $after, search: $search,
        orderBy: created_at, orderMode: desc
      ) {
        pageInfo { globalCount hasNextPage endCursor }
        edges {
          cursor
          node {
            id
            relationship_type
            entity_type
            created_at
            from {
              ... on StixCoreObject { id entity_type representative { main } }
              ... on StixCyberObservable { id entity_type representative { main } }
            }
            to {
              ... on StixCoreObject { id entity_type representative { main } }
              ... on StixCyberObservable { id entity_type representative { main } }
            }
          }
        }
      }
    }
    """

    @staticmethod
    def _item_from_node(node: dict[str, Any]) -> dict[str, Any]:
        rep = node.get("representative") or {}
        title = rep.get("main") or node.get("name") or node.get("observable_value") or node.get("id")
        subtitle = rep.get("secondary") or ""
        labels = [l.get("value") for l in (node.get("objectLabel") or []) if l.get("value")]
        source = clean_source_name((node.get("createdBy") or {}).get("name"))
        if source == "Unknown":
            label_values = {str(x).lower() for x in labels}
            if "malware-bazaar" in label_values:
                source = "MalwareBazaar"
            elif "misp" in label_values or any(x.startswith("misp-") for x in label_values):
                source = "MISP"
        meta: dict[str, Any] = {}
        for field in ("published", "report_types", "pattern_type", "pattern",
                      "x_opencti_score", "valid_from", "x_mitre_id"):
            if node.get(field) not in (None, "", [], {}):
                # Present the score under a neutral key so engine-specific
                # field prefixes never surface in the ThreatLens UI.
                meta["score" if field == "x_opencti_score" else field] = node[field]
        return {
            "id": node.get("id"),
            "entity_type": node.get("entity_type"),
            "title": title,
            "subtitle": subtitle,
            "source": source,
            "created": node.get("created") or node.get("created_at"),
            "ingested_at": node.get("created_at"),
            "marking": [m.get("definition") for m in (node.get("objectMarking") or []) if m.get("definition")],
            "labels": labels,
            "meta": meta,
        }

    def _resolve_tab(self, type_or_slug: str) -> dict[str, Any]:
        key = type_or_slug.strip().lower()
        slug = self.SLUG_ALIASES.get(key, key)
        if slug in self.TAB_BY_SLUG:
            return self.TAB_BY_SLUG[slug]
        for tab in self.ENTITY_TABS:
            if tab["type"].lower() == key or tab["label"].lower() == key:
                return tab
        query = "observable" if type_or_slug in self.OBSERVABLE_TYPES else "core"
        return {"group": "Explorer", "slug": slug, "label": type_or_slug, "type": type_or_slug, "query": query}

    def entities(self, type_or_slug: str, search: str = "", limit: int = 40,
                 after: str | None = None, source: str | None = None) -> dict[str, Any]:
        tab = self._resolve_tab(type_or_slug)
        entity_type = tab["type"]
        slug = tab["slug"]
        mode = tab.get("query", "core")
        first = max(1, min(limit, 200))
        source = (source or "").strip() or None
        source_conditions: list[dict[str, Any]] = []
        if source:
            if source not in SOURCE_FILTERS:
                raise ValueError(f"Unknown integration source: {source}")
            source_conditions = self._source_conditions(source)
        source_meta = (
            {"key": source, "name": SOURCE_FILTERS[source]["name"]} if source else None
        )
        empty = lambda supported: {
            "type": entity_type, "slug": slug, "label": tab["label"],
            "total": 0, "items": [], "next_cursor": None, "has_next": False,
            "supported": supported, "source": source_meta,
        }
        if mode == "none":
            return empty(False)
        # A known source with no matching identity/label is an accurate empty
        # result, never an unfiltered global query.
        if source and not source_conditions:
            return empty(True)

        if mode == "observable":
            variables: dict[str, Any] = {"types": [entity_type], "first": first}
            if source:
                variables["filters"] = self._source_filter_group(source_conditions)
            if after:
                variables["after"] = after
            if search.strip():
                variables["search"] = search.strip()
            data = self.graphql(self.OBSERVABLE_QUERY, variables)
            conn = data.get("stixCyberObservables") or {}
        else:
            variables = {"first": first}
            base: list[dict[str, Any]] = []
            if entity_type not in ("Stix-Core-Object", "", None):
                base.append({
                    "key": ["entity_type"], "values": [entity_type],
                    "operator": "eq", "mode": "or",
                })
            if source:
                variables["filters"] = self._source_filter_group(source_conditions, base)
            elif base:
                variables["filters"] = self._source_filter_group([], base)
            if after:
                variables["after"] = after
            if search.strip():
                variables["search"] = search.strip()
            data = self.graphql(self.ENTITY_QUERY, variables)
            conn = data.get("stixCoreObjects") or {}

        page = conn.get("pageInfo") or {}
        items = [self._item_from_node(edge.get("node") or {}) for edge in (conn.get("edges") or [])]
        return {
            "type": entity_type,
            "slug": slug,
            "label": tab["label"],
            "total": int(page.get("globalCount") or 0),
            "items": items,
            "next_cursor": page.get("endCursor") if page.get("hasNextPage") else None,
            "has_next": bool(page.get("hasNextPage")),
            "supported": True,
            "source": source_meta,
        }

    # --------------------------------------------------------------- catalog
    def _entity_counts(self) -> tuple[dict[str, int], int]:
        dist_q = (
            'query { stixCoreObjectsDistribution(field: "entity_type", operation: count, limit: 100) '
            '{ label value } }'
        )
        data = self.graphql(dist_q)
        counts = {
            str(row.get("label")): int(row.get("value") or 0)
            for row in (data.get("stixCoreObjectsDistribution") or [])
        }
        try:
            obs_q = "query { stixCyberObservables(first: 1) { pageInfo { globalCount } } }"
            obs_data = self.graphql(obs_q)
            obs_total = int(
                ((obs_data.get("stixCyberObservables") or {}).get("pageInfo") or {}).get("globalCount") or 0
            )
        except OpenCTIError:
            obs_total = sum(counts.get(t, 0) for t in self.OBSERVABLE_TYPES)
        return counts, obs_total

    def entity_catalog(self) -> dict[str, Any]:
        def build() -> dict[str, Any]:
            counts, obs_total = self._entity_counts()
            tabs = []
            groups: list[dict[str, Any]] = []
            group_index: dict[str, dict[str, Any]] = {}
            for tab in self.ENTITY_TABS:
                t = tab["type"]
                if t == "Stix-Cyber-Observable":
                    count = obs_total
                elif t == "Stix-Core-Object":
                    count = sum(counts.values())
                else:
                    count = counts.get(t, 0)
                    if not count and t == "StixFile":
                        count = counts.get("Stixfile", 0)
                entry = {
                    "group": tab["group"], "slug": tab["slug"], "label": tab["label"],
                    "type": t, "count": count,
                }
                tabs.append(entry)
                if tab["group"] not in group_index:
                    group_index[tab["group"]] = {"name": tab["group"], "tabs": []}
                    groups.append(group_index[tab["group"]])
                group_index[tab["group"]]["tabs"].append(entry)
            return {"groups": groups, "tabs": tabs,
                    "generated_at": dt.datetime.now(dt.timezone.utc).isoformat()}

        return self._cached("entity_catalog", 30, build)

    # ---------------------------------------------------------- relationships
    def relationships(self, search: str = "", limit: int = 40,
                      after: str | None = None) -> dict[str, Any]:
        variables: dict[str, Any] = {"first": max(1, min(limit, 200))}
        if after:
            variables["after"] = after
        if search.strip():
            variables["search"] = search.strip()
        data = self.graphql(self.RELATIONSHIPS_QUERY, variables)
        conn = data.get("stixCoreRelationships") or {}
        page = conn.get("pageInfo") or {}
        items = []
        for edge in conn.get("edges") or []:
            node = edge.get("node") or {}
            src = node.get("from") or {}
            dst = node.get("to") or {}
            items.append({
                "id": node.get("id"),
                "relationship_type": node.get("relationship_type"),
                "entity_type": node.get("entity_type"),
                "created_at": node.get("created_at"),
                "from": {
                    "id": src.get("id"), "entity_type": src.get("entity_type"),
                    "title": (src.get("representative") or {}).get("main") or src.get("id"),
                },
                "to": {
                    "id": dst.get("id"), "entity_type": dst.get("entity_type"),
                    "title": (dst.get("representative") or {}).get("main") or dst.get("id"),
                },
            })
        return {
            "total": int(page.get("globalCount") or 0),
            "items": items,
            "next_cursor": page.get("endCursor") if page.get("hasNextPage") else None,
            "has_next": bool(page.get("hasNextPage")),
        }

    # --------------------------------------------------------- taxonomies
    def markings(self) -> list[dict[str, Any]]:
        q = "query { markingDefinitions(first: 100) { edges { node { id definition definition_type } } } }"
        try:
            data = self.graphql(q)
        except OpenCTIError:
            return []
        out = []
        for edge in (data.get("markingDefinitions") or {}).get("edges") or []:
            node = edge.get("node") or {}
            if node.get("definition"):
                out.append({"id": node.get("id"), "definition": node.get("definition"),
                            "definition_type": node.get("definition_type")})
        return out

    def labels(self, limit: int = 120) -> dict[str, Any]:
        q = "query($first: Int) { labels(first: $first, orderBy: value) { pageInfo { globalCount } edges { node { id value } } } }"
        try:
            data = self.graphql(q, {"first": max(1, min(limit, 500))})
        except OpenCTIError:
            return {"total": 0, "items": []}
        conn = data.get("labels") or {}
        items = [{"id": (e.get("node") or {}).get("id"), "value": (e.get("node") or {}).get("value")}
                 for e in conn.get("edges") or [] if (e.get("node") or {}).get("value")]
        return {"total": int((conn.get("pageInfo") or {}).get("globalCount") or len(items)), "items": items}

    # --------------------------------------------------------------- sources
    def connectors(self) -> list[dict[str, Any]]:
        q = """
        query {
          connectors {
            name
            connector_type
            active
            updated_at
            last_seen_at
            ingestionHealth { status }
          }
        }
        """
        try:
            data = self.graphql(q)
        except OpenCTIError:
            return []
        out = []
        for c in data.get("connectors") or []:
            # Neutralise the engine brand in stock connector names for display.
            display_name = clean_source_name(c.get("name"))
            out.append({
                "name": display_name,
                "type": c.get("connector_type"),
                "active": bool(c.get("active")),
                "status": (c.get("ingestionHealth") or {}).get("status") or "unknown",
                "last_seen_at": c.get("last_seen_at"),
                "updated_at": c.get("updated_at"),
            })
        return out
