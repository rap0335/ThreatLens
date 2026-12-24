"""ThreatLens Platform control API (clean-room implementation).

FastAPI service that provides unified, interactive, multi-source CTI data to
the ThreatLens SPA. OpenCTI is used only as an internal data engine via its
server-side GraphQL API during the transition phase.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import os
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from opencti import OpenCTIClient, OpenCTIError
from auth import COOKIE_NAME, SESSION_SECONDS, SessionAuth
from x_posts import feed as x_feed
from x_media import media_path as x_media_path
from x_sources import source_feed as x_source_feed, sources as x_sources

APP_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("THREATLENS_DATA_DIR", str(APP_DIR / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = Path(os.environ.get("THREATLENS_DB_PATH", str(DATA_DIR / "platform.db")))
STATIC_DIR = APP_DIR / "frontend" / "dist"

app = FastAPI(title="ThreatLens Platform API", version="0.2.0",
              docs_url=None, redoc_url=None, openapi_url=None)

AUTH_PASSWORD_FILE = os.environ.get("THREATLENS_AUTH_PASSWORD_FILE", "")
if not AUTH_PASSWORD_FILE:
    raise RuntimeError("THREATLENS_AUTH_PASSWORD_FILE is required")
AUTH_USER = os.environ.get("THREATLENS_AUTH_USER", "admin")
auth = SessionAuth(Path(AUTH_PASSWORD_FILE), DB_PATH, AUTH_USER)


def _session_cookie(response: JSONResponse, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME, token, max_age=SESSION_SECONDS, httponly=True,
        secure=True, samesite="strict", path="/",
    )


def _check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/"):
        raise HTTPException(status_code=403, detail="Cross-origin request refused")
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(status_code=403, detail="Cross-site request refused")


@app.middleware("http")
async def require_session(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api/") or path in {
        "/api/health", "/api/auth/session", "/api/auth/login",
    }:
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    token = request.cookies.get(COOKIE_NAME)
    if not auth.valid(token):
        return JSONResponse({"detail": "Sign in required"}, status_code=401,
                            headers={"Cache-Control": "no-store"})
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    if path not in {"/api/auth/logout", "/api/auth/change-password"}:
        auth.renew(token)
        _session_cookie(response, token)
    return response

_client: OpenCTIClient | None = None
_feed_metrics_cache: tuple[float, list[dict[str, Any]]] | None = None


def oc() -> OpenCTIClient:
    global _client
    if _client is None:
        _client = OpenCTIClient()
    return _client


def _public_feed_metrics() -> list[dict[str, Any]]:
    """Read small public feed indexes server-side for transparent coverage.

    These are deliberately reported as feed entries/metadata, not as OpenCTI
    objects: an entry becomes an indicator only after its connector imports it.
    """
    global _feed_metrics_cache
    if _feed_metrics_cache and time.time() - _feed_metrics_cache[0] < 900:
        return _feed_metrics_cache[1]

    def fetch(url: str) -> str:
        req = urllib.request.Request(url, headers={"User-Agent": "ThreatLens/0.2"})
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.read().decode("utf-8", errors="replace")

    results: list[dict[str, Any]] = []
    try:
        text = fetch("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt")
        n = sum(1 for line in text.splitlines() if line.strip() and not line.lstrip().startswith("#"))
        results.append({"name": "OpenPhish Public Feed", "value": n, "unit": "feed entries",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": n,
                        "object_totals": {"feed_entries": n}})
    except Exception:
        results.append({"name": "OpenPhish Public Feed", "value": 0, "unit": "feed entries",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": 0,
                        "object_totals": {"feed_entries": 0}})
    try:
        text = fetch("https://sslbl.abuse.ch/blacklist/sslblacklist.csv")
        n = sum(1 for line in text.splitlines()
                if line.strip() and not line.lstrip().startswith("#")
                and len(line.split(",")) >= 2)
        results.append({"name": "abuse.ch SSL Blacklist", "value": n, "unit": "certificate entries",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": n,
                        "object_totals": {"certificates": n}})
    except Exception:
        results.append({"name": "abuse.ch SSL Blacklist", "value": 0, "unit": "certificate entries",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": 0,
                        "object_totals": {"certificates": 0}})
    try:
        text = fetch("https://raw.githubusercontent.com/MISP/MISP/2.5/app/files/feed-metadata/defaults.json")
        payload = json.loads(text)
        n = len(payload) if isinstance(payload, list) else 0
        results.append({"name": "MISP Feed Metadata", "value": n, "unit": "feed metadata records",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": n,
                        "object_totals": {"feed_metadata": n}})
    except Exception:
        results.append({"name": "MISP Feed Metadata", "value": 0, "unit": "feed metadata records",
                        "active": False, "status": "not_configured", "last_seen_at": None,
                        "total_records": 0,
                        "object_totals": {"feed_metadata": 0}})
    _feed_metrics_cache = (time.time(), results)
    return results


# ------------------------------------------------------------------ providers
PROVIDERS: list[dict[str, Any]] = [
    {"key": "kpi:Report", "label": "KPI · Reports", "kind": "kpi", "entity_type": "Report", "default_span": 3},
    {"key": "kpi:Indicator", "label": "KPI · Indicators", "kind": "kpi", "entity_type": "Indicator", "default_span": 3},
    {"key": "kpi:Malware", "label": "KPI · Malware", "kind": "kpi", "entity_type": "Malware", "default_span": 3},
    {"key": "kpi:Intrusion-Set", "label": "KPI · Intrusion Sets", "kind": "kpi", "entity_type": "Intrusion-Set", "default_span": 3},
    {"key": "kpi:Stix-Cyber-Observable", "label": "KPI · Observables", "kind": "kpi", "entity_type": "Stix-Cyber-Observable", "default_span": 3},
    {"key": "kpi:Attack-Pattern", "label": "KPI · Attack Patterns", "kind": "kpi", "entity_type": "Attack-Pattern", "default_span": 3},
    {"key": "chart:threats", "label": "Chart · Most Active Threats", "kind": "chart", "default_span": 6, "height": 360},
    {"key": "chart:victims", "label": "Chart · Most Targeted Victims", "kind": "chart", "default_span": 6, "height": 360},
    {"key": "chart:countries", "label": "Map · Targeted Countries", "kind": "map", "default_span": 6, "height": 420},
    {"key": "chart:sectors", "label": "Chart · Targeted Sectors (donut)", "kind": "chart", "default_span": 6, "height": 420},
    {"key": "chart:sources", "label": "Chart · Reports by Source (donut)", "kind": "chart", "default_span": 6, "height": 420},
    {"key": "chart:malware", "label": "Chart · Most Active Malware", "kind": "chart", "default_span": 6, "height": 420},
    {"key": "chart:timeline", "label": "Chart · Report Activity Timeline", "kind": "chart", "default_span": 6, "height": 360},
    {"key": "chart:heatmap", "label": "Chart · Activity Heatmap", "kind": "chart", "default_span": 6, "height": 360},
    {"key": "list:Report", "label": "List · Latest Reports", "kind": "list", "entity_type": "Report", "default_span": 12, "height": 420},
    {"key": "list:Indicator", "label": "List · Latest Indicators", "kind": "list", "entity_type": "Indicator", "default_span": 6, "height": 420},
    {"key": "list:Stix-Cyber-Observable", "label": "List · Latest Observables", "kind": "list", "entity_type": "Stix-Cyber-Observable", "default_span": 6, "height": 420},
    {"key": "list:Malware", "label": "List · Latest Malware", "kind": "list", "entity_type": "Malware", "default_span": 6, "height": 420},
    {"key": "list:Intrusion-Set", "label": "List · Latest Intrusion Sets", "kind": "list", "entity_type": "Intrusion-Set", "default_span": 6, "height": 420},
    {"key": "list:Attack-Pattern", "label": "List · Latest Attack Patterns", "kind": "list", "entity_type": "Attack-Pattern", "default_span": 6, "height": 420},
    {"key": "brief", "label": "AI Brief · Deterministic Data Brief", "kind": "brief", "default_span": 6},
]
PROVIDER_KEYS = {p["key"] for p in PROVIDERS}


# ------------------------------------------------------------------ database
def db() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute(
        "CREATE TABLE IF NOT EXISTS dashboards ("
        "id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, "
        "widgets_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS command_center_layout ("
        "username TEXT PRIMARY KEY, layout_json TEXT NOT NULL, updated_at TEXT NOT NULL)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS account_profiles ("
        "username TEXT PRIMARY KEY, first_name TEXT NOT NULL DEFAULT '', "
        "last_name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', "
        "description TEXT NOT NULL DEFAULT '', theme TEXT)"
    )
    return conn


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def seed_dashboards() -> None:
    conn = db()
    try:
        count = conn.execute("SELECT COUNT(*) AS c FROM dashboards").fetchone()["c"]
        if count:
            return
        widgets = [
            {"id": str(uuid.uuid4()), "provider": "kpi:Report", "title": "Reports", "span": 3},
            {"id": str(uuid.uuid4()), "provider": "kpi:Indicator", "title": "Indicators", "span": 3},
            {"id": str(uuid.uuid4()), "provider": "kpi:Malware", "title": "Malware", "span": 3},
            {"id": str(uuid.uuid4()), "provider": "kpi:Intrusion-Set", "title": "Intrusion Sets", "span": 3},
            {"id": str(uuid.uuid4()), "provider": "chart:threats", "title": "Most Active Threats", "span": 6},
            {"id": str(uuid.uuid4()), "provider": "chart:countries", "title": "Targeted Countries", "span": 6},
            {"id": str(uuid.uuid4()), "provider": "chart:sources", "title": "Reports by Source", "span": 6},
            {"id": str(uuid.uuid4()), "provider": "chart:malware", "title": "Most Active Malware", "span": 6},
            {"id": str(uuid.uuid4()), "provider": "list:Report", "title": "Latest Reports", "span": 12},
            {"id": str(uuid.uuid4()), "provider": "brief", "title": "Local Data Brief", "span": 12},
        ]
        ts = now_iso()
        conn.execute(
            "INSERT INTO dashboards (id, name, description, widgets_json, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                str(uuid.uuid4()),
                "Threat Intelligence Overview",
                "Seeded multi-source dashboard: every widget is backed by a live provider and renders real data immediately.",
                json.dumps(widgets),
                ts,
                ts,
            ),
        )
        conn.commit()
    finally:
        conn.close()


seed_dashboards()


# ------------------------------------------------------------------ schemas
class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=256)


class PasswordChangeInput(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=16, max_length=256)


class DashboardCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class DashboardUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    widgets: list[dict[str, Any]] | None = None


class CommandCenterLayoutUpdate(BaseModel):
    layout: list[dict[str, Any]] = Field(default_factory=list)


def _normalise_widgets(widgets: list[dict[str, Any]] | None) -> list[dict[str, Any]]:
    out = []
    for raw in widgets or []:
        provider = str(raw.get("provider", ""))
        if provider not in PROVIDER_KEYS:
            continue
        out.append({
            "id": str(raw.get("id") or uuid.uuid4()),
            "provider": provider,
            "title": str(raw.get("title") or "").strip()[:120],
            "span": int(raw.get("span") or 4),
        })
    return out


def _dashboard_row(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"] or "",
        "widgets": json.loads(row["widgets_json"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _normalise_layout(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Bound persisted Command Center grid coordinates to a 12-column grid."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in items[:120]:
        if not isinstance(raw, dict):
            continue
        widget_id = str(raw.get("id") or "").strip()[:80]
        if not widget_id or widget_id in seen:
            continue
        try:
            x = int(raw.get("x", 0))
            y = int(raw.get("y", 0))
            w = int(raw.get("w", 4))
            h = int(raw.get("h", 4))
        except (TypeError, ValueError):
            continue
        w = max(1, min(12, w))
        h = max(1, min(80, h))
        x = max(0, min(12 - w, x))
        y = max(0, min(1000, y))
        seen.add(widget_id)
        out.append({"id": widget_id, "x": x, "y": y, "w": w, "h": h})
    return out


def _get_command_center_layout() -> dict[str, Any]:
    conn = db()
    try:
        row = conn.execute(
            "SELECT layout_json, updated_at FROM command_center_layout WHERE username = ?",
            (AUTH_USER,),
        ).fetchone()
        if not row:
            return {"layout": [], "updated_at": None}
        return {"layout": _normalise_layout(json.loads(row["layout_json"])),
                "updated_at": row["updated_at"]}
    finally:
        conn.close()


# ------------------------------------------------------------------ API core
class ProfileDetails(BaseModel):
    first_name: str = Field(max_length=80)
    last_name: str = Field(max_length=80)
    email: str = Field(max_length=254, pattern=r"^$|^[^@\s]+@[^@\s]+$")
    description: str = Field(max_length=1000)


class ThemeUpdate(BaseModel):
    theme: Literal["system", "light", "dark"]


@app.get("/api/profile")
def get_profile() -> dict[str, Any]:
    conn = db()
    try:
        row = conn.execute(
            "SELECT first_name,last_name,email,description,theme FROM account_profiles WHERE username=?",
            (AUTH_USER,),
        ).fetchone()
        return dict(row) if row else dict(first_name="", last_name="", email="", description="", theme=None)
    finally:
        conn.close()


@app.put("/api/profile")
def update_profile(payload: ProfileDetails, request: Request) -> dict[str, bool]:
    _check_origin(request)
    conn = db()
    try:
        with conn:
            conn.execute(
                "INSERT INTO account_profiles(username,first_name,last_name,email,description) VALUES(?,?,?,?,?) "
                "ON CONFLICT(username) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,"
                "email=excluded.email,description=excluded.description",
                (AUTH_USER, payload.first_name.strip(), payload.last_name.strip(),
                 payload.email.strip(), payload.description.strip()),
            )
        return {"saved": True}
    finally:
        conn.close()


@app.put("/api/profile/theme")
def update_theme(payload: ThemeUpdate, request: Request) -> dict[str, bool]:
    _check_origin(request)
    conn = db()
    try:
        with conn:
            conn.execute(
                "INSERT INTO account_profiles(username,theme) VALUES(?,?) "
                "ON CONFLICT(username) DO UPDATE SET theme=excluded.theme",
                (AUTH_USER, payload.theme),
            )
        return {"saved": True}
    finally:
        conn.close()


@app.get("/api/auth/session")
def auth_session(request: Request) -> dict[str, Any]:
    authenticated = auth.valid(request.cookies.get(COOKIE_NAME))
    return {"authenticated": authenticated, "username": AUTH_USER if authenticated else None}


@app.post("/api/auth/login")
def auth_login(request: Request, payload: LoginInput) -> JSONResponse:
    _check_origin(request)
    client_ip = request.client.host if request.client else "unknown"
    if auth.limited(client_ip):
        raise HTTPException(status_code=429, detail="Too many attempts; try again in five minutes")
    if not auth.verify(payload.username, payload.password):
        auth.failed(client_ip)
        raise HTTPException(status_code=401, detail="Invalid username or password")
    auth.clear_failures(client_ip)
    token = auth.issue()
    response = JSONResponse({"authenticated": True, "username": AUTH_USER})
    _session_cookie(response, token)
    return response


@app.post("/api/auth/logout")
def auth_logout(request: Request) -> JSONResponse:
    _check_origin(request)
    auth.revoke(request.cookies.get(COOKIE_NAME))
    response = JSONResponse({"authenticated": False})
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="strict")
    return response


@app.post("/api/auth/change-password")
def auth_change_password(request: Request, payload: PasswordChangeInput) -> JSONResponse:
    _check_origin(request)
    try:
        changed = auth.change_password(payload.current_password, payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not changed:
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    response = JSONResponse({"changed": True, "reauthenticate": True})
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="strict")
    return response


@app.get("/api/health")
def health() -> dict[str, Any]:
    try:
        o = oc().overview()
        ok = True
        detail = f"Data engine connected · {len(o.get('kpis', []))} KPI providers live"
    except Exception as exc:  # pragma: no cover - depends on live service
        ok = False
        detail = f"Data engine unreachable: {exc}"
    return {
        "status": "ok" if ok else "degraded",
        "detail": detail,
        "version": app.version,
        "time": now_iso(),
    }



@app.get("/api/overview")
def overview() -> dict[str, Any]:
    try:
        data = dict(oc().overview())
        # Upstream feed rows are not imported CTI objects. Keep them separate
        # from connector coverage so totals cannot imply ingestion.
        data["feed_metrics"] = _public_feed_metrics()
        return data
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/map/world.pmtiles")
def opencti_world_tiles(request: Request):
    """Authenticated same-origin Range proxy for OpenCTI's bundled world basemap."""
    requested_range = request.headers.get("range")
    if not requested_range or not re.fullmatch(r"bytes=\d+-\d*", requested_range):
        raise HTTPException(status_code=416, detail="A single byte range is required")
    upstream = urllib.request.Request(
        "http://127.0.0.1:8080/maps/world.pmtiles",
        headers={"Range": requested_range},
    )
    try:
        response = urllib.request.urlopen(upstream, timeout=20)
    except urllib.error.HTTPError as exc:
        raise HTTPException(status_code=exc.code, detail="Basemap range unavailable") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise HTTPException(status_code=502, detail="OpenCTI basemap unavailable") from exc

    def chunks():
        with response:
            while chunk := response.read(65536):
                yield chunk

    headers = {
        key: response.headers[key]
        for key in ("Content-Range", "Content-Length", "Accept-Ranges", "ETag")
        if response.headers.get(key)
    }
    headers["Cache-Control"] = "private, max-age=300"
    return StreamingResponse(
        chunks(), status_code=response.status, headers=headers,
        media_type="application/octet-stream",
    )


@app.get("/api/map/countries.json")
def opencti_country_boundaries():
    """Serve the exact country geometry used by OpenCTI's GeoMap overlay."""
    try:
        response = urllib.request.urlopen(
            "http://127.0.0.1:8080/maps/countries.json", timeout=30,
        )
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as exc:
        raise HTTPException(status_code=502, detail="OpenCTI country geometry unavailable") from exc

    def chunks():
        with response:
            while chunk := response.read(65536):
                yield chunk

    return StreamingResponse(chunks(), media_type="application/json",
                             headers={"Cache-Control": "private, max-age=300"})


@app.get("/api/entities/{entity_type}")
def entities(
    entity_type: str,
    search: str = Query(default="", max_length=200),
    limit: int = Query(default=40, ge=1, le=200),
    after: str | None = Query(default=None),
    source: str | None = Query(default=None, max_length=80),
) -> dict[str, Any]:
    try:
        return oc().entities(entity_type, search=search, limit=limit, after=after, source=source)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/catalog")
def catalog() -> dict[str, Any]:
    try:
        return oc().entity_catalog()
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/relationships")
def relationships(
    search: str = Query(default="", max_length=200),
    limit: int = Query(default=40, ge=1, le=200),
    after: str | None = Query(default=None),
) -> dict[str, Any]:
    try:
        return oc().relationships(search=search, limit=limit, after=after)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


def _find_connector(connectors: list[dict[str, Any]], key: str,
                    connector_name: str | None, match: str | None) -> dict[str, Any] | None:
    for c in connectors:
        name = (c.get("name") or "").strip()
        lname = name.lower()
        if connector_name and lname == connector_name.lower():
            return c
        if match == "misp_server":
            if name == "MISP" or (name.startswith("MISP") and "Feed" not in name and "CIRCL" not in name):
                return c
    return None


INTEGRATION_CATALOG: list[dict[str, Any]] = [
    {
        "key": "ransomwarelive",
        "name": "Ransomware.live",
        "kind": "Ransomware victim tracking",
        "connector_name": "Ransomware.live",
        "match": None,
        "author_tokens": ["ransomware.live"],
        "tabs": ["Reports", "Intrusion sets", "Targeted victims", "World Map · Targeted Countries", "Targeted Sectors"],
        "description": "Victim disclosures, ransomware group activity and targeted locations/sectors.",
    },
    {
        "key": "misp-server",
        "name": "MISP Server",
        "kind": "Local MISP event server",
        "connector_name": None,
        "match": "misp_server",
        "author_tokens": ["misp"],
        "tabs": ["Reports", "Indicators", "Observables", "Threat actors", "Malware"],
        "description": "Self-hosted MISP event platform on VM loopback; published events are imported into the unified data layer.",
    },
    {
        "key": "misp-feed",
        "name": "MISP Feed - CIRCL OSINT",
        "kind": "MISP feed connector",
        "connector_name": "MISP Feed - CIRCL OSINT",
        "match": None,
        "author_tokens": ["eset", "circl", "misp feed"],
        "tabs": ["Reports", "Indicators", "Observables"],
        "description": "CIRCL OSINT MISP feed supplying IOCs and associated reporting.",
    },
    {
        "key": "malwarebazaar",
        "name": "MalwareBazaar Recent Additions",
        "kind": "Malware sample intelligence",
        "connector_name": "MalwareBazaar Recent Additions",
        "match": None,
        "author_tokens": ["malwarebazaar"],
        "tabs": ["Malware", "Observables", "Artifacts"],
        "description": "Recent malware samples with hashes, families and linked observables/artifacts.",
    },
    {
        "key": "threat-intel-xyz",
        "name": "threat-intel.xyz Feed Catalog",
        "kind": "Curated feed catalog",
        "connector_name": "threat-intel.xyz Feed Catalog",
        "match": None,
        "author_tokens": ["threat-intel.xyz", "threat-intel"],
        "tabs": ["Reports", "Indicators", "Observables"],
        "description": "Curated external feed catalog and accompanying reports.",
    },
    {
        "key": "mitre",
        "name": "MITRE ATT&CK",
        "kind": "Adversary techniques knowledge base",
        "connector_name": "MITRE ATT&CK",
        "match": None,
        "author_tokens": ["mitre"],
        "tabs": ["Intrusion sets", "Malware", "Tools", "Attack patterns", "Courses of action", "Data sources", "Data components", "Campaigns"],
        "description": "ATT&CK enterprise knowledge: groups, software, techniques, mitigations and data sources.",
    },
    {
        "key": "reference",
        "name": "Reference Datasets",
        "kind": "Reference knowledge",
        "connector_name": "Reference Datasets",
        "match": None,
        "author_tokens": [],
        "tabs": ["Locations", "Sectors", "Organizations"],
        "description": "Reference locations, sectors and organizational entities used to normalize intelligence.",
    },
    {
        "key": "openphish",
        "name": "OpenPhish Public Feed",
        "kind": "Phishing URL feed",
        "connector_name": "OpenPhish",
        "match": None,
        "author_tokens": ["openphish"],
        "tabs": ["Indicators", "Observables"],
        "description": "Public phishing URL feed; entries are normalized as URL indicators when the connector is enabled.",
    },
    {
        "key": "sslbl",
        "name": "abuse.ch SSL Blacklist",
        "kind": "SSL certificate intelligence",
        "connector_name": "Abuse.ch SSL Blacklist",
        "match": None,
        "author_tokens": ["sslbl", "abuse"],
        "tabs": ["Indicators", "Observables"],
        "description": "abuse.ch SSLBL certificate fingerprint feed. The legacy IP list is deprecated upstream.",
    },
    {
        "key": "misp-feed-metadata",
        "name": "MISP Feed Metadata",
        "kind": "Feed catalog",
        "connector_name": None,
        "match": None,
        "author_tokens": ["misp"],
        "tabs": ["Reports", "Indicators", "Observables"],
        "description": "MISP's maintained feed-metadata catalog, exposed as source coverage for feed configuration and provenance.",
    },
]


def _integration_rows(
    connectors: list[dict[str, Any]],
    authors: list[dict[str, Any]],
    coverage: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    rows = []
    coverage_by_name = {str(x.get("name", "")).lower(): x for x in (coverage or [])}
    coverage_name = {
        "ransomwarelive": "ransomware.live",
        "misp-server": "misp server",
        "misp-feed": "misp feed · circl osint",
        "malwarebazaar": "malwarebazaar",
        "threat-intel-xyz": "threat-intel.xyz",
        "mitre": "mitre att&ck",
        "reference": "reference datasets",
        "openphish": "openphish public feed",
        "sslbl": "abuse.ch ssl blacklist",
        "misp-feed-metadata": "misp feed metadata",
    }
    for item in INTEGRATION_CATALOG:
        conn = _find_connector(connectors, item["key"], item.get("connector_name"), item.get("match"))
        tokens = [t.lower() for t in item.get("author_tokens", [])]
        author_reports = sum(
            int(a.get("value") or 0) for a in authors
            if any(tok in str(a.get("name", "")).lower() for tok in tokens)
        )
        if conn:
            status = conn.get("status") or "unknown"
            active = bool(conn.get("active"))
        else:
            status = "not_configured"
            active = False
        coverage_row = coverage_by_name.get(coverage_name[item["key"]])
        object_totals = dict((coverage_row or {}).get("object_totals") or {})
        total_records = int((coverage_row or {}).get("total_records") or sum(object_totals.values()))
        rows.append({
            "key": item["key"],
            "name": item["name"],
            "kind": item["kind"],
            "description": item["description"],
            "tabs": item["tabs"],
            "active": active,
            "status": status,
            "connected": bool(conn),
            "connector_name": conn.get("name") if conn else None,
            "last_seen_at": conn.get("last_seen_at") if conn else None,
            "author_reports": author_reports,
            "total_records": total_records,
            "object_totals": object_totals,
        })
    return rows


@app.get("/api/sources")
def sources() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = [c for c in oc().connectors() if c.get("type") == "EXTERNAL_IMPORT"]
        authors = o.get("sources", [])
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    feed_metrics = _public_feed_metrics()
    coverage = list(o.get("source_coverage") or []) + feed_metrics
    integrations = _integration_rows(connectors, authors, coverage)
    x_status = x_feed(DB_PATH)
    integrations.append({
        "key": "x-darkwebinformer", "name": "DarkWebInformer · X",
        "kind": "External social intelligence", "description":
        "Collected account posts and media from an authorized browser; kept separate from OpenCTI objects.",
        "tabs": ["X feed"], "active": x_status["status"] == "collected",
        "status": "external" if x_status["status"] == "collected" else x_status["status"],
        "connected": bool(x_status["last_checked_at"]), "connector_name": None, "last_seen_at": None,
        "author_reports": 0, "total_records": 0, "object_totals": {},
        "external_posts": x_status["count"],
    })
    pending = []
    for key, name, match, note_missing in [
        ("misp-server", "MISP Server", "misp_server",
         "Add MISP_URL and MISP_KEY to the server-side environment file, then start the MISP connector profile."),
        ("malwarebazaar", "MalwareBazaar Recent Additions", None,
         "Add MALWAREBAZAAR_AUTH_KEY (abuse.ch Auth-Key) to the server-side environment file, then start the MalwareBazaar profile."),
    ]:
        conn = _find_connector(connectors, key, name, match)
        if conn and conn.get("active"):
            continue
        if conn:
            pending.append({
                "name": name,
                "type": "external-import",
                "active": False,
                "status": "inactive",
                "note": "Connector is configured but not active. Start its backend profile to resume ingestion.",
            })
        else:
            pending.append({
                "name": name,
                "type": "external-import",
                "active": False,
                "status": "pending_configuration",
                "note": note_missing,
            })
    return {
        "connectors": connectors,
        "pending": pending,
        "authors": authors,
        "integrations": integrations,
        "feed_metrics": feed_metrics,
        "generated_at": now_iso(),
    }


@app.get("/api/integrations")
def integrations() -> dict[str, Any]:
    return sources()


@app.get("/api/x/darkwebinformer")
def darkwebinformer(limit: int = Query(50, ge=1, le=100),
                    offset: int = Query(0, ge=0, le=100000)) -> dict[str, Any]:
    return x_feed(DB_PATH, limit, offset)


@app.get("/api/x/media/{key}")
def x_media(key: str):
    path = x_media_path(DB_PATH.parent / "x-media", key)
    if not path:
        raise HTTPException(status_code=404, detail="Media not cached")
    return FileResponse(path)


@app.get("/api/x/sources")
def x_source_list() -> list[dict[str, Any]]:
    return x_sources(DB_PATH)


@app.get("/api/x/sources/{account}")
def x_source(account: str, limit: int = Query(50, ge=1, le=100),
             offset: int = Query(0, ge=0, le=100000)) -> dict[str, Any]:
    try:
        return x_source_feed(DB_PATH, account, limit, offset)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc



@app.get("/api/data/import")
def data_import() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = oc().connectors()
        latest_reports = oc().entities("reports", limit=8)
        latest_observables = oc().entities("observables", limit=8)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    authors = o.get("sources", [])
    rows = _integration_rows(connectors, authors)
    channels = []
    for row in rows:
        if row["key"] == "reference":
            continue
        channels.append({
            "name": row["name"],
            "kind": row["kind"],
            "active": row["active"],
            "status": row["status"],
            "note": row["description"],
        })
    return {
        "channels": channels,
        "latest_reports": latest_reports,
        "latest_observables": latest_observables,
        "generated_at": now_iso(),
    }


@app.get("/api/data/processing")
def data_processing() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = [c for c in oc().connectors() if c.get("type") == "EXTERNAL_IMPORT"]
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    workers = [
        {
            "name": c["name"],
            "kind": "ingestion connector",
            "active": c["active"],
            "status": c["status"],
            "last_seen_at": c.get("last_seen_at"),
        }
        for c in connectors
    ]
    return {
        "pipeline": [
            {"step": "1", "name": "Source connectors", "detail": f"{sum(1 for c in connectors if c['active'])} active connectors ingest reports, indicators, observables and knowledge objects."},
            {"step": "2", "name": "Unified data layer", "detail": f"{len(oc().ENTITY_TABS)} entity tabs are backed by live data and refreshed on demand."},
            {"step": "3", "name": "Server-side aggregation", "detail": "ThreatLens Control API caches counts, distributions and timelines for 20-30 seconds; tokens never leave the server."},
            {"step": "4", "name": "Interactive surfaces", "detail": "Command Center, Explorer, dashboards and data tabs all read the same live providers."},
        ],
        "workers": workers,
        "kpis": o.get("kpis", []),
        "generated_at": now_iso(),
    }


@app.get("/api/data/sharing")
def data_sharing() -> dict[str, Any]:
    data = sources()
    return {
        "authors": data["authors"],
        "connectors": data["connectors"],
        "integrations": data["integrations"],
        "generated_at": data["generated_at"],
    }


@app.get("/api/data/restriction")
def data_restriction() -> dict[str, Any]:
    try:
        markings = oc().markings()
        labels = oc().labels(120)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {
        "markings": markings,
        "labels": labels,
        "generated_at": now_iso(),
    }


@app.get("/api/data/trash")
def data_trash() -> dict[str, Any]:
    return {
        "total": 0,
        "items": [],
        "note": "Soft-deleted objects are not exposed by this deployment. The zero shown here is not a verified upstream trash count.",
        "generated_at": now_iso(),
    }


@app.get("/api/settings")
def platform_settings() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = [c for c in oc().connectors() if c.get("type") == "EXTERNAL_IMPORT"]
        markings = oc().markings()
        labels = oc().labels(120)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    ai = _ai_status()
    active_connectors = sum(1 for c in connectors if c.get("active"))
    integration_groups = sorted({t["group"] for t in oc().ENTITY_TABS})
    return {
        "parameters": {
            "version": app.version,
            "generated_at": now_iso(),
            "timezone": "UTC",
            "data_engine": "Connected · server-side GraphQL adapter",
            "cache_ttl_seconds": 20,
            "entity_tabs": len(oc().ENTITY_TABS),
            "navigation_groups": len(integration_groups),
            "entity_tab_groups": integration_groups,
            "assistant_mode": "local-only",
            "assistant_configured": ai["configured"],
        },
        "security": {
            "secrets_server_side": True,
            "token_exposed_to_browser": False,
            "auth_mode": "HTTPS with revocable server-side session login",
            "active_connectors": active_connectors,
            "total_connectors": len(connectors),
            "marking_definitions": len(markings),
            "browser_secret_storage": "None — the SPA only calls same-origin /api endpoints.",
            "firewall_note": "ThreatLens API and engine endpoints stay on the internal network; connector keys live in chmod-600 server .env files.",
        },
        "customization": {
            "brand": "ThreatLens",
            "tagline": "CTI Command",
            "theme": "Light and dark; browser preference saved locally",
            "map_palette": "Yellow to red targeting intensity",
            "navigation": "All portal groups mirrored with live data-backed tabs",
        },
        "taxonomies": {
            "markings": markings,
            "labels_total": labels["total"],
            "labels": labels["items"][:60],
        },
        "activity": {
            "kpis": o.get("kpis", []),
            "authors": o.get("sources", []),
            "connectors": connectors,
        },
        "file_indexing": {
            "enabled": False,
            "note": "No file indexing engine is attached. Uploaded artifacts and sample observables remain searchable in Observations → Artifacts / Observables.",
            "observables": next((k["value"] for k in o.get("kpis", []) if k["key"] == "observables"), 0),
        },
        "generated_at": now_iso(),
    }


@app.get("/api/providers")
def providers() -> list[dict[str, Any]]:
    return PROVIDERS


@app.get("/api/dashboards")
def list_dashboards() -> list[dict[str, Any]]:
    conn = db()
    try:
        rows = conn.execute("SELECT * FROM dashboards ORDER BY updated_at DESC").fetchall()
        out = []
        for row in rows:
            d = _dashboard_row(row)
            out.append({
                "id": d["id"], "name": d["name"], "description": d["description"],
                "widget_count": len(d["widgets"]),
                "created_at": d["created_at"], "updated_at": d["updated_at"],
            })
        return out
    finally:
        conn.close()


@app.post("/api/dashboards", status_code=201)
def create_dashboard(payload: DashboardCreate) -> dict[str, Any]:
    did = str(uuid.uuid4())
    ts = now_iso()
    conn = db()
    try:
        conn.execute(
            "INSERT INTO dashboards (id, name, description, widgets_json, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (did, payload.name.strip(), payload.description.strip(), "[]", ts, ts),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM dashboards WHERE id = ?", (did,)).fetchone()
        return _dashboard_row(row)
    finally:
        conn.close()


@app.get("/api/dashboards/{dashboard_id}")
def get_dashboard(dashboard_id: str) -> dict[str, Any]:
    conn = db()
    try:
        row = conn.execute("SELECT * FROM dashboards WHERE id = ?", (dashboard_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Dashboard not found")
        return _dashboard_row(row)
    finally:
        conn.close()


@app.put("/api/dashboards/{dashboard_id}")
def update_dashboard(dashboard_id: str, payload: DashboardUpdate) -> dict[str, Any]:
    conn = db()
    try:
        row = conn.execute("SELECT * FROM dashboards WHERE id = ?", (dashboard_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Dashboard not found")
        name = payload.name.strip() if payload.name is not None else row["name"]
        desc = payload.description.strip() if payload.description is not None else (row["description"] or "")
        widgets = _normalise_widgets(payload.widgets) if payload.widgets is not None else json.loads(row["widgets_json"])
        conn.execute(
            "UPDATE dashboards SET name = ?, description = ?, widgets_json = ?, updated_at = ? WHERE id = ?",
            (name, desc, json.dumps(widgets), now_iso(), dashboard_id),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM dashboards WHERE id = ?", (dashboard_id,)).fetchone()
        return _dashboard_row(row)
    finally:
        conn.close()


@app.delete("/api/dashboards/{dashboard_id}", status_code=204)
def delete_dashboard(dashboard_id: str) -> JSONResponse:
    conn = db()
    try:
        cur = conn.execute("DELETE FROM dashboards WHERE id = ?", (dashboard_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Dashboard not found")
        return JSONResponse(status_code=204, content=None)
    finally:
        conn.close()


@app.get("/api/overview/layout")
def get_command_center_layout() -> dict[str, Any]:
    return _get_command_center_layout()


@app.put("/api/overview/layout")
def save_command_center_layout(payload: CommandCenterLayoutUpdate, request: Request) -> dict[str, Any]:
    _check_origin(request)
    layout = _normalise_layout(payload.layout)
    ts = now_iso()
    conn = db()
    try:
        conn.execute(
            "INSERT INTO command_center_layout (username, layout_json, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(username) DO UPDATE SET layout_json = excluded.layout_json, "
            "updated_at = excluded.updated_at",
            (AUTH_USER, json.dumps(layout), ts),
        )
        conn.commit()
    finally:
        conn.close()
    return {"layout": layout, "updated_at": ts}


# ------------------------------------------------------------------- local AI
def _ai_status() -> dict[str, Any]:
    endpoint = os.environ.get("OLLAMA_URL", "").strip().rstrip("/")
    model = os.environ.get("THREATLENS_AI_MODEL", "qwen2.5:7b")
    return {
        "provider": "ollama",
        "configured": bool(endpoint),
        "endpoint": endpoint or None,
        "model": model,
        "note": "Local-only gateway. When OLLAMA_URL is set, /api/ai/chat proxies to your local model; no external AI calls are made.",
    }


@app.get("/api/ai/status")
def ai_status() -> dict[str, Any]:
    return _ai_status()


def _build_brief(o: dict[str, Any], connectors: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    kpis = {k["key"]: k for k in o.get("kpis", [])}
    threats = o.get("threats", [])
    sectors = o.get("sectors", [])
    sources = o.get("sources", [])
    countries = o.get("countries", [])
    top_threat = ", ".join(f"{x['name']} ({x['value']})" for x in threats[:3]) or "n/a"
    top_sector = ", ".join(f"{x['name']} ({x['value']})" for x in sectors[:3]) or "n/a"
    top_country = ", ".join(f"{x['name']} ({x['value']})" for x in countries[:3]) or "n/a"
    top_source = ", ".join(f"{x['name']} ({x['value']})" for x in sources[:3]) or "n/a"
    paragraphs = [
        (
            f"Across connected sources the platform currently tracks "
            f"{kpis.get('reports', {}).get('value', 0):,} reports, "
            f"{kpis.get('indicators', {}).get('value', 0):,} indicators, "
            f"{kpis.get('malware', {}).get('value', 0):,} malware entries, "
            f"{kpis.get('intrusion_sets', {}).get('value', 0):,} intrusion sets and "
            f"{kpis.get('observables', {}).get('value', 0):,} observables. "
            f"{kpis.get('reports', {}).get('delta', 0):,} reports were ingested in the last 24 hours."
        ),
        (
            f"Most active threats in the current dataset: {top_threat}. "
            f"Most targeted sectors: {top_sector}. "
            f"Leading target countries: {top_country}."
        ),
        (
            f"Report sources: {top_source}. "
            f"The local AI model is not connected yet; this brief is generated deterministically "
            f"from the live aggregation API so it works fully offline."
        ),
    ]
    conns = connectors or []
    active_names = [c.get("name", "") for c in conns if c.get("active")]
    misp_server_active = any(
        n == "MISP" or (n.startswith("MISP") and "Feed" not in n and "CIRCL" not in n)
        for n in active_names
    )
    malwarebazaar_active = any("MalwareBazaar" in n for n in active_names)
    pending_labels = []
    if not misp_server_active:
        pending_labels.append("MISP Server")
    if not malwarebazaar_active:
        pending_labels.append("MalwareBazaar Recent Additions")
    if pending_labels:
        integration_bullet = "Pending integrations: " + " and ".join(pending_labels)
    else:
        integration_bullet = (
            "All planned source integrations are active: MISP Server, MalwareBazaar Recent Additions, "
            "Ransomware.Live, threat-intel.xyz, MITRE ATT&CK, MISP Feed - CIRCL OSINT and Reference Datasets"
        )
    bullets = [
        f"Top threat: {threats[0]['name']} ({threats[0]['value']} target relationships)" if threats else "No threat relationships yet",
        f"Top target sector: {sectors[0]['name']} ({sectors[0]['value']})" if sectors else "No sector data yet",
        f"Top target country: {countries[0]['name']} ({countries[0]['value']})" if countries else "No country data yet",
        integration_bullet,
    ]
    return {
        "title": "Combined Multi-Source Data Brief",
        "generated_at": now_iso(),
        "mode": "deterministic-local",
        "paragraphs": paragraphs,
        "bullets": bullets,
        "kpis": o.get("kpis", []),
    }


@app.get("/api/ai/brief")
def ai_brief() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = oc().connectors()
        return _build_brief(o, connectors)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


@app.post("/api/ai/chat")
def ai_chat(req: ChatRequest) -> dict[str, Any]:
    status = _ai_status()
    if not status["configured"]:
        raise HTTPException(
            status_code=503,
            detail="Local AI model is not configured yet. Set OLLAMA_URL and THREATLENS_AI_MODEL for the backend service to enable the local assistant.",
        )
    # Optional local Ollama proxy (only used when explicitly configured).
    import urllib.request

    try:
        overview_snip = json.dumps(oc().overview(), ensure_ascii=False)[:12000]
        prompt = (
            "You are the ThreatLens local CTI assistant. Use only the platform context below. "
            "Be concise, factual and mention when data is missing.\n\n"
            f"PLATFORM CONTEXT:\n{overview_snip}\n\nQUESTION:\n{req.message}\n"
        )
        payload = json.dumps({"model": status["model"], "prompt": prompt, "stream": False}).encode()
        request = urllib.request.Request(
            f"{status['endpoint']}/api/generate", data=payload,
            headers={"Content-Type": "application/json"}, method="POST",
        )
        with urllib.request.urlopen(request, timeout=120) as resp:
            body = json.loads(resp.read().decode())
        return {"reply": body.get("response", ""), "model": status["model"], "mode": "local-ollama"}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Local model call failed: {exc}") from exc


# ------------------------------------------------------------------ SPA hosting
if (STATIC_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(STATIC_DIR / "assets")), name="assets")


@app.get("/{full_path:path}")
def spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    index = STATIC_DIR / "index.html"
    if index.is_file():
        candidate = (STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(STATIC_DIR.resolve())):
            return FileResponse(candidate)
        return FileResponse(index)
    return JSONResponse({
        "message": "ThreatLens API is running, but frontend/dist has not been built.",
        "api": ["/api/health", "/api/auth/login", "/api/overview", "/api/entities/reports", "/api/sources", "/api/dashboards"],
    })
