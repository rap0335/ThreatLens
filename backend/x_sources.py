"""Separate, attributed collections of complementary X intelligence sources."""
from __future__ import annotations

import json
import re
import sqlite3
import time
from pathlib import Path
from typing import Any

from x_media import local_url
from x_posts import clean_post, connect

SOURCES = {
    "vxunderground": {"name": "vx-underground", "focus": "Malware research and incident reporting"},
    "BleepinComputer": {"name": "BleepingComputer", "focus": "Cybersecurity news and active incidents"},
    "TheDFIRReport": {"name": "The DFIR Report", "focus": "Intrusion investigations and attacker tradecraft"},
    "abuse_ch": {"name": "abuse.ch", "focus": "Malware, C2 and abuse intelligence"},
}
POST_ID = re.compile(r"^[0-9]{1,20}$")


def _schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        "CREATE TABLE IF NOT EXISTS x_source_posts ("
        "account TEXT NOT NULL, id TEXT NOT NULL, text TEXT NOT NULL, "
        "created_at TEXT, media_json TEXT NOT NULL, collected_at INTEGER NOT NULL, "
        "PRIMARY KEY(account,id))"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS x_source_state ("
        "account TEXT PRIMARY KEY, last_checked_at INTEGER NOT NULL, last_new_count INTEGER NOT NULL)"
    )


def import_source(database: Path, account: str, payload: list[dict[str, Any]]) -> dict[str, int]:
    if account not in SOURCES or not isinstance(payload, list) or len(payload) > 200:
        raise ValueError("Unknown source or invalid batch")
    now = int(time.time())
    new = 0
    with connect(database) as conn:
        _schema(conn)
        for raw in payload:
            if not isinstance(raw, dict):
                continue
            post = clean_post(raw)
            if not post or not POST_ID.fullmatch(post["id"]):
                continue
            found = conn.execute(
                "SELECT 1 FROM x_source_posts WHERE account=? AND id=?", (account, post["id"])
            ).fetchone()
            conn.execute(
                "INSERT INTO x_source_posts (account,id,text,created_at,media_json,collected_at) "
                "VALUES (?,?,?,?,?,?) ON CONFLICT(account,id) DO UPDATE SET "
                "text=CASE WHEN excluded.text='' THEN x_source_posts.text ELSE excluded.text END, "
                "created_at=COALESCE(excluded.created_at,x_source_posts.created_at), "
                "media_json=CASE WHEN excluded.media_json='[]' THEN x_source_posts.media_json "
                "ELSE excluded.media_json END, collected_at=excluded.collected_at",
                (account, post["id"], post["text"], post["created_at"], json.dumps(post["media"]), now),
            )
            new += not bool(found)
        conn.execute(
            "INSERT INTO x_source_state VALUES (?,?,?) ON CONFLICT(account) DO UPDATE SET "
            "last_checked_at=excluded.last_checked_at,last_new_count=excluded.last_new_count",
            (account, now, new),
        )
    return {"new": new}


def source_feed(database: Path, account: str, limit: int = 50, offset: int = 0) -> dict[str, Any]:
    if account not in SOURCES:
        raise ValueError("Unknown X source")
    with connect(database) as conn:
        _schema(conn)
        rows = conn.execute(
            "SELECT id,text,created_at,media_json FROM x_source_posts WHERE account=? "
            "ORDER BY CAST(id AS INTEGER) DESC LIMIT ? OFFSET ?",
            (account, min(max(limit, 1), 100), max(offset, 0)),
        ).fetchall()
        count = conn.execute(
            "SELECT COUNT(*) FROM x_source_posts WHERE account=?", (account,)
        ).fetchone()[0]
        state = conn.execute(
            "SELECT last_checked_at FROM x_source_state WHERE account=?", (account,)
        ).fetchone()
    checked = state["last_checked_at"] if state else None
    return {
        "account": account, "name": SOURCES[account]["name"], "focus": SOURCES[account]["focus"],
        "profile_url": f"https://x.com/{account}", "count": count, "offset": offset,
        "last_checked_at": checked,
        "status": ("awaiting_browser_session" if not checked else
                   "stale" if int(time.time()) - checked > 3600 else "collected"),
        "posts": [
            {
                "id": row["id"], "text": row["text"], "created_at": row["created_at"],
                "url": f"https://x.com/{account}/status/{row['id']}",
                "media": [
                    {"type": media["type"], "alt": media.get("alt", ""),
                     "local_url": local_url(database.parent / "x-media", media["url"])}
                    for media in json.loads(row["media_json"])
                ],
            } for row in rows
        ],
    }


def sources(database: Path) -> list[dict[str, Any]]:
    return [{key: value for key, value in source_feed(database, account, 1).items() if key != "posts"}
            for account in SOURCES]


if __name__ == "__main__":
    import os
    import sys
    if len(sys.argv) != 4 or sys.argv[1] != "import":
        raise SystemExit("Usage: x_sources.py import <account> <json-file>")
    db = Path(os.environ.get("THREATLENS_DB_PATH",
              str(Path(__file__).resolve().parents[1] / "data" / "platform.db")))
    with open(sys.argv[3], encoding="utf-8") as source:
        print(json.dumps(import_source(db, sys.argv[2], json.load(source))))
