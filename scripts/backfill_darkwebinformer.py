"""Resumeable, rate-limited historical collection through X's signed-in search UI.

Walks bounded date windows with overlap; imports each completed window through
the existing SSH path. Stops on login/rate-limit errors, never invents posts.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import sync_playwright

from collect_darkwebinformer import extract_page

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SYNC = Path(__file__).with_name("sync_darkwebinformer.py")


def save_state(path: Path, until: dt.date, seen: set[str]) -> None:
    temporary = path.with_suffix(".new")
    temporary.write_text(
        json.dumps({"next_until": until.isoformat(), "seen_ids": sorted(seen)}),
        encoding="utf-8",
    )
    temporary.replace(path)


def search_window(page, since: dt.date, until: dt.date, max_scrolls: int) -> list[dict]:
    query = f"from:DarkWebInformer since:{since.isoformat()} until:{until.isoformat()}"
    url = "https://x.com/search?q=" + quote(query) + "&src=typed_query&f=live"
    blocked: list[bool] = []

    def on_response(resp) -> None:
        if "/i/api/" not in resp.url or resp.status != 403:
            return
        try:
            if "suspended" in resp.text().lower() or '"code":64' in resp.text():
                blocked.append(True)
        except Exception:
            pass

    page.on("response", on_response)
    try:
        response = page.goto(url, wait_until="domcontentloaded", timeout=30000)
        if not response or response.status >= 400:
            raise RuntimeError(f"X search returned HTTP {response.status if response else 'no response'}")
        page.wait_for_timeout(2500)
        posts: dict[str, dict] = {}
        stalled = 0
        for index in range(max_scrolls):
            body = page.locator("body").inner_text()[:6000].lower()
            if blocked or "account is suspended" in body or "not permitted to access this feature" in body:
                raise RuntimeError(
                    "The X account signed into the dedicated browser profile is suspended; "
                    "backfill checkpoint retained. Sign in with an active account and rerun."
                )
            if "rate limit exceeded" in body or "try again later" in body or "something went wrong" in body:
                raise RuntimeError("X search unavailable or rate-limited; backfill checkpoint retained")
            before = len(posts)
            for post in extract_page(page):
                posts[post["id"]] = post
            stalled = stalled + 1 if before == len(posts) else 0
            if stalled >= 10:
                break
            page.mouse.wheel(0, 1400)
            page.wait_for_timeout(1500)
        if not posts and "no results" not in page.locator("body").inner_text().lower():
            raise RuntimeError(f"No readable X posts for {since}..{until}; not advancing checkpoint")
        if index == max_scrolls - 1 and stalled < 10:
            raise RuntimeError(
                f"Window {since}..{until} still had posts after {max_scrolls} scrolls; "
                "reduce --window-days to avoid missing history"
            )
        return list(posts.values())
    finally:
        page.remove_listener("response", on_response)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--start-until", type=dt.date.fromisoformat, default=dt.date(2026, 12, 15))
    parser.add_argument("--oldest-date", type=dt.date.fromisoformat, default=dt.date(2024, 1, 1))
    parser.add_argument("--target", type=int, default=5000)
    parser.add_argument("--window-days", type=int, default=6)
    parser.add_argument("--max-scrolls", type=int, default=120)
    args = parser.parse_args()
    if args.window_days < 2 or args.target < 1:
        parser.error("window-days must be at least 2 and target must be positive")
    state = json.loads(args.checkpoint.read_text(encoding="utf-8")) if args.checkpoint.exists() else {}
    until = dt.date.fromisoformat(state.get("next_until", args.start_until.isoformat()))
    seen = set(state.get("seen_ids", []))
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch_persistent_context(
            str(args.profile), executable_path=CHROME, headless=True,
            viewport={"width": 1280, "height": 850},
        )
        try:
            page = browser.pages[0] if browser.pages else browser.new_page()
            while until > args.oldest_date and len(seen) < args.target:
                since = max(args.oldest_date, until - dt.timedelta(days=args.window_days))
                posts = search_window(page, since, until, args.max_scrolls)
                fresh = [post for post in posts if post["id"] not in seen]
                if fresh:
                    with tempfile.TemporaryDirectory(prefix="threatlens-x-history-") as directory:
                        batch = Path(directory) / "posts.json"
                        batch.write_text(json.dumps(fresh, ensure_ascii=False), encoding="utf-8")
                        subprocess.run([sys.executable, str(SYNC), "--input", str(batch)], check=True)
                    seen.update(post["id"] for post in fresh)
                print(f"{since}..{until}: {len(posts)} visible, {len(fresh)} new; "
                      f"backfill unique={len(seen)}", flush=True)
                until = since if since == args.oldest_date else since + dt.timedelta(days=1)
                save_state(args.checkpoint, until, seen)
                page.wait_for_timeout(2500)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
