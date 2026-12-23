"""ThreatLens Platform control API (clean-room implementation).

FastAPI service that provides unified, interactive, multi-source CTI data to
the ThreatLens SPA. OpenCTI is used only as an internal data engine via its
server-side GraphQL API during the transition phase.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from opencti import OpenCTIClient, OpenCTIError

APP_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("THREATLENS_DATA_DIR", str(APP_DIR / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = Path(os.environ.get("THREATLENS_DB_PATH", str(DATA_DIR / "platform.db")))
STATIC_DIR = APP_DIR / "frontend" / "dist"

app = FastAPI(title="ThreatLens Platform API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_client: OpenCTIClient | None = None


def oc() -> OpenCTIClient:
    global _client
    if _client is None:
        _client = OpenCTIClient()
    return _client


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
class DashboardCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class DashboardUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    widgets: list[dict[str, Any]] | None = None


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


# ------------------------------------------------------------------ API core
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
        return oc().overview()
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/entities/{entity_type}")
def entities(
    entity_type: str,
    search: str = Query(default="", max_length=200),
    limit: int = Query(default=40, ge=1, le=200),
    after: str | None = Query(default=None),
) -> dict[str, Any]:
    try:
        return oc().entities(entity_type, search=search, limit=limit, after=after)
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/sources")
def sources() -> dict[str, Any]:
    try:
        o = oc().overview()
        connectors = oc().connectors()
        authors = o.get("sources", [])
    except OpenCTIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    pending = [
        {
            "name": "MISP server",
            "type": "external-import",
            "active": False,
            "status": "pending_credentials",
            "note": "Set MISP_URL and MISP_KEY in /home/cti/opencti/.env, then enable the misp-server profile.",
        },
        {
            "name": "MalwareBazaar Recent Additions",
            "type": "external-import",
            "active": False,
            "status": "pending_credentials",
            "note": "Set MALWAREBAZAAR_AUTH_KEY (abuse.ch Auth-Key), then enable the malwarebazaar profile.",
        },
    ]
    return {
        "connectors": connectors,
        "pending": pending,
        "authors": authors,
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


def _build_brief(o: dict[str, Any]) -> dict[str, Any]:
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
    bullets = [
        f"Top threat: {threats[0]['name']} ({threats[0]['value']} target relationships)" if threats else "No threat relationships yet",
        f"Top target sector: {sectors[0]['name']} ({sectors[0]['value']})" if sectors else "No sector data yet",
        f"Top target country: {countries[0]['name']} ({countries[0]['value']})" if countries else "No country data yet",
        f"Pending integrations: MISP server (credentials) and MalwareBazaar (Auth-Key)",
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
        return _build_brief(oc().overview())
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
        "api": ["/api/health", "/api/overview", "/api/entities/reports", "/api/sources", "/api/dashboards", "/docs"],
    })
