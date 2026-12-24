"""Collect visible public posts from a user-authorized X browser session.

Requires Playwright and a dedicated signed-in Chrome profile. No passwords or
cookies are copied into ThreatLens. Runs at most one bounded scroll pass.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

PROFILE_URL = "https://x.com/DarkWebInformer"


def extract_page(page, account: str = "DarkWebInformer") -> list[dict]:
    return page.locator("article[data-testid='tweet']").evaluate_all(
        """(articles, account) => articles.flatMap(article => {
          const time = article.querySelector('time');
          const link = time?.closest('a')?.getAttribute('href') || '';
          const match = link.match(/^\\/([^/]+)\\/status\\/([0-9]+)$/i);
          if (!match || match[1].toLowerCase() !== account.toLowerCase()) return [];
          const text = article.querySelector('[data-testid="tweetText"]')?.innerText || '';
          const media = [];
          for (const image of article.querySelectorAll('img[src*="pbs.twimg.com/media/"]')) {
            media.push({ type: 'photo', url: image.src, alt: image.alt || '' });
          }
          for (const video of article.querySelectorAll('video[poster]')) {
            media.push({ type: 'video', url: video.poster, alt: 'Video preview' });
          }
          return [{
            id: match[2], text, created_at: time?.getAttribute('datetime') || null,
            media: media.slice(0, 12),
          }];
        })""", account
    )


def collect(profile: Path, max_posts: int = 80, scrolls: int = 10, headless: bool = False,
            checkpoint: Path | None = None) -> list[dict]:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch_persistent_context(
            str(profile), executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            headless=headless, viewport={"width": 1280, "height": 850},
        )
        try:
            page = browser.pages[0] if browser.pages else browser.new_page()
            suspended = []

            def on_response(resp) -> None:
                if "/i/api/" not in resp.url or resp.status != 403:
                    return
                try:
                    if "suspended" in resp.text().lower() or '"code":64' in resp.text():
                        suspended.append(True)
                except Exception:
                    pass

            page.on("response", on_response)
            response = page.goto(PROFILE_URL, wait_until="domcontentloaded", timeout=30000)
            if response and response.status >= 400:
                raise RuntimeError(f"X profile returned HTTP {response.status}; not collecting")
            try:
                page.locator("article[data-testid='tweet']").first.wait_for(timeout=25000)
            except Exception as exc:
                body = page.locator("body").inner_text().lower()
                if suspended or "account is suspended" in body or "not permitted to access" in body:
                    raise RuntimeError(
                        "The X account signed into the dedicated browser profile is suspended. "
                        "Sign in with an active account, then rerun collection."
                    ) from exc
                raise RuntimeError("No X posts visible. Sign in to the dedicated browser and retry.") from exc
            posts: dict[str, dict] = {}
            if checkpoint and checkpoint.is_file():
                posts = {post["id"]: post for post in json.loads(checkpoint.read_text(encoding="utf-8"))}
            stalled = 0
            for index in range(scrolls):
                before = len(posts)
                for post in extract_page(page):
                    posts[post["id"]] = post
                if len(posts) >= max_posts:
                    break
                stalled = stalled + 1 if len(posts) == before else 0
                if stalled >= 12:
                    print(f"Timeline stopped yielding posts after {index + 1} scrolls", flush=True)
                    break
                if checkpoint and index % 20 == 0 and posts:
                    checkpoint.write_text(json.dumps(list(posts.values()), ensure_ascii=False), encoding="utf-8")
                    print(f"scroll={index + 1} unique_posts={len(posts)}", flush=True)
                page.mouse.wheel(0, 1400)
                page.wait_for_timeout(1500)
            if checkpoint and posts:
                checkpoint.write_text(json.dumps(list(posts.values()), ensure_ascii=False), encoding="utf-8")
            return sorted(posts.values(), key=lambda post: int(post["id"]), reverse=True)[:max_posts]
        finally:
            browser.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--headless", action="store_true")
    parser.add_argument("--max-posts", type=int, default=80)
    parser.add_argument("--scrolls", type=int, default=10)
    parser.add_argument("--checkpoint", type=Path)
    args = parser.parse_args()
    posts = collect(args.profile, max_posts=args.max_posts, scrolls=args.scrolls,
                    headless=args.headless, checkpoint=args.checkpoint)
    if not posts:
        raise SystemExit("No posts collected; existing records unchanged")
    args.output.write_text(json.dumps(posts, ensure_ascii=False), encoding="utf-8")
    print(f"Collected {len(posts)} visible posts into {args.output}")


if __name__ == "__main__":
    main()
