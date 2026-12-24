"""Collected X posts stay source-attributed and separate from OpenCTI counts."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from x_posts import clean_post, connect, feed, import_posts  # noqa: E402


class XPostsTests(unittest.TestCase):
    def test_deduplicated_import_and_media(self):
        with tempfile.TemporaryDirectory() as directory:
            db = Path(directory) / "posts.db"
            self.assertEqual(feed(db)["status"], "awaiting_browser_session")
            post = {"id": "1234567890", "text": "Public alert",
                    "created_at": "2026-12-24T09:00:00Z",
                    "media": [{"type": "photo", "url": "https://pbs.twimg.com/media/example.jpg"},
                              {"type": "video", "url": "https://evil.example/media.mp4"}]}
            self.assertEqual(import_posts(db, [post])["new"], 1)
            self.assertEqual(import_posts(db, [post])["new"], 0)
            result = feed(db)
            self.assertEqual(result["count"], 1)
            self.assertEqual(result["posts"][0]["text"], "Public alert")
            self.assertEqual(len(result["posts"][0]["media"]), 1)
            self.assertEqual(result["posts"][0]["url"], "https://x.com/DarkWebInformer/status/1234567890")
            with connect(db) as conn:
                conn.execute("UPDATE x_collection_state SET last_checked_at=1")
            self.assertEqual(feed(db)["status"], "stale")

    def test_rejects_untrusted_ids(self):
        self.assertIsNone(clean_post({"id": "123/bad", "text": "bad"}))

    def test_paginated_history(self):
        with tempfile.TemporaryDirectory() as directory:
            db = Path(directory) / "posts.db"
            result = import_posts(db, [{"id": str(i), "text": f"post {i}"} for i in range(1, 221)])
            self.assertEqual(result["new"], 220)
            page = feed(db, limit=50, offset=100)
            self.assertEqual(page["count"], 220)
            self.assertEqual(len(page["posts"]), 50)
            self.assertEqual(page["posts"][0]["id"], "120")


if __name__ == "__main__":
    unittest.main()
