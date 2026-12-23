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
    def _fg(filters: list[dict[str, Any]]) -> dict[str, Any]:
        return {"mode": "and", "filters": filters, "filterGroups": []}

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
                    "source": ((node.get("createdBy") or {}).get("name") or "Unknown"),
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
        types = [d[2] for d in self.KPI_DEFS]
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
                ], True, 100,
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

            counts = counts_f.result()
            threats = threats_f.result()
            victims = victims_f.result()
            countries = countries_f.result()
            sectors = sectors_f.result()
            malware = malware_f.result()
            scan = scan_f.result()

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
            "timeline": scan["timeline"],
            "heatmap": scan["heatmap"],
            "heatmap_start": scan["heatmap_start"],
            "heatmap_end": scan["heatmap_end"],
            "report_total": scan["report_total"],
        }

    # --------------------------------------------------------------- explorer
    SLUG_TO_TYPE = {
        "reports": "Report",
        "indicators": "Indicator",
        "malware": "Malware",
        "intrusion-sets": "Intrusion-Set",
        "observables": "Stix-Cyber-Observable",
        "attack-patterns": "Attack-Pattern",
        "threat-actors": "Threat-Actor",
    }
    TYPE_TO_SLUG = {v: k for k, v in SLUG_TO_TYPE.items()}

    ENTITY_QUERY = """
    query($filters: FilterGroup, $first: Int, $after: ID, $search: String) {
      stixCoreObjects(
        types: ["Stix-Core-Object"], first: $first, after: $after, search: $search,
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

    def entities(self, type_or_slug: str, search: str = "", limit: int = 40,
                 after: str | None = None) -> dict[str, Any]:
        slug = type_or_slug.lower()
        entity_type = self.SLUG_TO_TYPE.get(slug, type_or_slug)
        filters = {
            "mode": "and",
            "filters": [{
                "key": ["entity_type"], "values": [entity_type],
                "operator": "eq", "mode": "or",
            }],
            "filterGroups": [],
        }
        variables: dict[str, Any] = {
            "filters": filters,
            "first": max(1, min(limit, 200)),
        }
        if after:
            variables["after"] = after
        if search.strip():
            variables["search"] = search.strip()
        data = self.graphql(self.ENTITY_QUERY, variables)
        conn = data.get("stixCoreObjects") or {}
        page = conn.get("pageInfo") or {}
        items = []
        for edge in conn.get("edges") or []:
            node = edge.get("node") or {}
            rep = node.get("representative") or {}
            title = rep.get("main") or node.get("name") or node.get("observable_value") or node.get("id")
            subtitle = rep.get("secondary") or ""
            meta: dict[str, Any] = {}
            for field in ("published", "report_types", "pattern_type", "pattern",
                          "x_opencti_score", "valid_from", "x_mitre_id"):
                if node.get(field) not in (None, "", [], {}):
                    # Present the score under a neutral key so engine-specific
                    # field prefixes never surface in the ThreatLens UI.
                    meta["score" if field == "x_opencti_score" else field] = node[field]
            items.append({
                "id": node.get("id"),
                "entity_type": node.get("entity_type"),
                "title": title,
                "subtitle": subtitle,
                "source": ((node.get("createdBy") or {}).get("name") or "Unknown"),
                "created": node.get("created") or node.get("created_at"),
                "ingested_at": node.get("created_at"),
                "marking": [m.get("definition") for m in (node.get("objectMarking") or []) if m.get("definition")],
                "labels": [l.get("value") for l in (node.get("objectLabel") or []) if l.get("value")],
                "meta": meta,
            })
        return {
            "type": entity_type,
            "slug": self.TYPE_TO_SLUG.get(entity_type, entity_type.lower()),
            "total": int(page.get("globalCount") or 0),
            "items": items,
            "next_cursor": page.get("endCursor") if page.get("hasNextPage") else None,
            "has_next": bool(page.get("hasNextPage")),
        }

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
            if not c.get("last_seen_at"):
                continue
            # Neutralise the engine brand in stock connector names for display.
            display_name = (c.get("name") or "").replace("OpenCTI", "Reference").strip()
            out.append({
                "name": display_name,
                "type": c.get("connector_type"),
                "active": bool(c.get("active")),
                "status": (c.get("ingestionHealth") or {}).get("status") or "unknown",
                "last_seen_at": c.get("last_seen_at"),
                "updated_at": c.get("updated_at"),
            })
        return out
