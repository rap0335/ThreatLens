"""Collect a small allowlist of related X sources using the same authorized profile."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from collect_darkwebinformer import extract_page

ACCOUNTS = ("vxunderground", "BleepinComputer", "TheDFIRReport", "abuse_ch")
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def collect(page, account: str) -> list[dict]:
    response = page.goto(f"https://x.com/{account}", wait_until="domcontentloaded", timeout=30000)
    if not response or response.status >= 400:
        raise RuntimeError(f"{account}: profile HTTP {response.status if response else 'unknown'}")
    page.locator("article[data-testid='tweet']").first.wait_for(timeout=25000)
    posts: dict[str, dict] = {}
    for _ in range(15):
        for post in extract_page(page, account):
            posts[post["id"]] = post
        if len(posts) >= 50:
            break
        page.mouse.wheel(0, 1400)
        page.wait_for_timeout(1400)
    if not posts:
        raise RuntimeError(f"{account}: no authored posts visible; no import")
    return sorted(posts.values(), key=lambda p: int(p["id"]), reverse=True)[:80]


def main() -> None:
    profile = Path(sys.argv[1])
    successful = 0
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch_persistent_context(
            str(profile), executable_path=CHROME, headless=True,
            viewport={"width": 1280, "height": 850},
        )
        try:
            page = browser.pages[0] if browser.pages else browser.new_page()
            for account in ACCOUNTS:
                try:
                    posts = collect(page, account)
                    with tempfile.TemporaryDirectory(prefix="threatlens-x-source-") as directory:
                        batch = Path(directory) / "posts.json"
                        batch.write_text(json.dumps(posts, ensure_ascii=False), encoding="utf-8")
                        remote = f"/tmp/threatlens-x-{account}.json"
                        subprocess.run(["scp", "-o", "BatchMode=yes", str(batch),
                                        f"infosec:{remote}"], check=True)
                        try:
                            subprocess.run([
                                "ssh", "-o", "BatchMode=yes", "infosec",
                                "runuser -u cti -- /usr/bin/python3 "
                                "/home/cti/threatlens-platform/backend/x_sources.py import "
                                f"{account} {remote}",
                            ], check=True)
                        finally:
                            subprocess.run(["ssh", "-o", "BatchMode=yes", "infosec",
                                            f"rm -f {remote}"], check=True)
                    print(f"{account}: {len(posts)} collected", flush=True)
                    successful += 1
                except Exception as exc:
                    print(f"{account}: {exc}", file=sys.stderr, flush=True)
                page.wait_for_timeout(2500)
        finally:
            browser.close()
    if not successful:
        raise SystemExit("No X sources collected; check the browser session")


if __name__ == "__main__":
    main()
