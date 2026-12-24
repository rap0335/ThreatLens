"""Local, source-attributed X post store. Collection happens in an authorized browser."""
from __future__ import annotations

import json
import os
import re
import sqlite3
import sys
import time
import urllib.parse
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator
from x_media import local_url

ACCOUNT = "DarkWebInformer"
PROFILE = f"https://x.com/{ACCOUNT}"
POST_ID = re.compile(r"^[0-9]{1,20}$")
MEDIA_HOSTS = {"pbs.twimg.com", "video.twimg.com"}


@contextmanager
def connect(database: Path) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(database), timeout=20)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS x_collected_posts ("
            "id TEXT PRIMARY KEY, account TEXT NOT NULL, text TEXT NOT NULL, "
            "created_at TEXT, media_json TEXT NOT NULL, collected_at INTEGER NOT NULL)"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS x_collection_state ("
            "account TEXT PRIMARY KEY, last_checked_at INTEGER NOT NULL, "
            "last_new_count INTEGER NOT NULL)"
        )
        with conn:
            yield conn
    finally:
        conn.close()


def _safe_media_url(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    try:
        url = urllib.parse.urlparse(raw)
        if (url.scheme == "https" and url.hostname in MEDIA_HOSTS
                and not url.username and not url.password and url.port in {None, 443}):
            return raw
    except ValueError:
        pass
    return None


def clean_post(raw: dict[str, Any]) -> dict[str, Any] | None:
    post_id = str(raw.get("id", ""))
    if not POST_ID.fullmatch(post_id):
        return None
    media = []
    items = raw.get("media")
    for item in (items if isinstance(items, list) else [])[:12]:
        if not isinstance(item, dict):
            continue
        url = _safe_media_url(item.get("url"))
        if url:
            media.append({
                "type": str(item.get("type") or "photo")[:24],
                "url": url,
                "alt": str(item.get("alt") or "")[:300],
            })
    return {
        "id": post_id,
        "text": str(raw.get("text") or "")[:10000],
        "created_at": str(raw.get("created_at") or "")[:40] or None,
        "media": media,
        "url": f"{PROFILE}/status/{post_id}",
    }


def import_posts(database: Path, payload: list[dict[str, Any]]) -> dict[str, int]:
    if not isinstance(payload, list) or len(payload) > 6000:
        raise ValueError("Expected at most 6000 collected posts")
    now = int(time.time())
    count = 0
    with connect(database) as conn:
        for raw in payload:
            if not isinstance(raw, dict):
                continue
            post = clean_post(raw)
            if not post:
                continue
            found = conn.execute("SELECT 1 FROM x_collected_posts WHERE id=?", (post["id"],)).fetchone()
            conn.execute(
                "INSERT INTO x_collected_posts (id, account, text, created_at, media_json, collected_at) "
                "VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET "
                "text=CASE WHEN excluded.text='' THEN x_collected_posts.text ELSE excluded.text END, "
                "created_at=COALESCE(excluded.created_at,x_collected_posts.created_at), "
                "media_json=CASE WHEN excluded.media_json='[]' THEN x_collected_posts.media_json "
                "ELSE excluded.media_json END, "
                "collected_at=excluded.collected_at",
                (post["id"], ACCOUNT, post["text"], post["created_at"],
                 json.dumps(post["media"]), now),
            )
            count += 0 if found else 1
        conn.execute(
            "INSERT INTO x_collection_state (account,last_checked_at,last_new_count) VALUES (?,?,?) "
            "ON CONFLICT(account) DO UPDATE SET last_checked_at=excluded.last_checked_at,"
            "last_new_count=excluded.last_new_count",
            (ACCOUNT, now, count),
        )
    return {"new": count}


def feed(database: Path, limit: int = 50, offset: int = 0) -> dict[str, Any]:
    with connect(database) as conn:
        rows = conn.execute(
            "SELECT id,text,created_at,media_json,collected_at FROM x_collected_posts "
            "WHERE account=? ORDER BY CAST(id AS INTEGER) DESC LIMIT ? OFFSET ?",
            (ACCOUNT, min(max(limit, 1), 100), max(offset, 0)),
        ).fetchall()
        state = conn.execute(
            "SELECT last_checked_at,last_new_count FROM x_collection_state WHERE account=?", (ACCOUNT,)
        ).fetchone()
        total = conn.execute("SELECT COUNT(*) FROM x_collected_posts WHERE account=?", (ACCOUNT,)).fetchone()[0]
    checked_at = state["last_checked_at"] if state else None
    status = ("awaiting_browser_session" if not state else
              "stale" if int(time.time()) - checked_at > 60 * 60 else "collected")
    return {
        "account": ACCOUNT, "profile_url": PROFILE, "count": total, "offset": offset,
        "last_checked_at": checked_at,
        "last_new_count": state["last_new_count"] if state else 0,
        "status": status,
        "posts": [
            {"id": row["id"], "text": row["text"], "created_at": row["created_at"],
              "media": [
                  {"type": media["type"], "alt": media.get("alt", ""),
                   "local_url": local_url(database.parent / "x-media", media["url"])}
                  for media in json.loads(row["media_json"])
              ], "url": f"{PROFILE}/status/{row['id']}"}
            for row in rows
        ],
    }


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "import":
        raise SystemExit("Usage: python x_posts.py import /path/to/posts.json")
    database = Path(os.environ.get("THREATLENS_DB_PATH",
                   str(Path(__file__).resolve().parents[1] / "data" / "platform.db")))
    with open(sys.argv[2], encoding="utf-8") as source:
        result = import_posts(database, json.load(source))
    print(json.dumps(result))
