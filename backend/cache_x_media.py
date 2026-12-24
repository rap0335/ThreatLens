"""Bounded VM-side image cache for already-collected X posts."""
from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path

from x_media import cache_image, media_key, media_path
from x_posts import connect
from x_sources import _schema


def run(database: Path, limit: int = 150) -> dict[str, int]:
    directory = database.parent / "x-media"
    with connect(database) as conn:
        _schema(conn)
        conn.execute(
            "CREATE TABLE IF NOT EXISTS x_media_retries ("
            "media_key TEXT PRIMARY KEY, retry_after INTEGER NOT NULL)"
        )
        rows = list(conn.execute(
            "SELECT media_json FROM x_collected_posts ORDER BY collected_at DESC"
        ).fetchall())
        rows += conn.execute(
            "SELECT media_json FROM x_source_posts ORDER BY collected_at DESC"
        ).fetchall()
        blocked = {row["media_key"] for row in conn.execute(
            "SELECT media_key FROM x_media_retries WHERE retry_after > ?", (int(time.time()),)
        )}
    urls = []
    seen = set()
    for row in rows:
        for media in json.loads(row["media_json"]):
            url = media.get("url")
            if not url:
                continue
            key = media_key(url)
            if key not in seen and key not in blocked and not media_path(directory, key):
                seen.add(key)
                urls.append(url)
    fetched = failed = 0
    for url in urls[:limit]:
        if cache_image(directory, url):
            fetched += 1
        else:
            failed += 1
            with connect(database) as conn:
                conn.execute(
                    "INSERT INTO x_media_retries (media_key,retry_after) VALUES (?,?) "
                    "ON CONFLICT(media_key) DO UPDATE SET retry_after=excluded.retry_after",
                    (media_key(url), int(time.time()) + 3600),
                )
        time.sleep(0.2)
    return {"cached": fetched, "failed": failed, "remaining": max(0, len(urls) - limit)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=150)
    args = parser.parse_args()
    database = Path(os.environ.get("THREATLENS_DB_PATH",
                    str(Path(__file__).resolve().parents[1] / "data" / "platform.db")))
    print(json.dumps(run(database, max(1, min(args.limit, 500)))))
