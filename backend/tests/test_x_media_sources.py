import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from x_media import cache_image, local_url, media_key, media_path  # noqa: E402
from x_sources import import_source, source_feed  # noqa: E402


class Response:
    headers = {"Content-Type": "image/jpeg", "Content-Length": "7"}

    def __init__(self):
        self.data = io.BytesIO(b"\xff\xd8\xffJPEG")

    def read(self, size):
        return self.data.read(size)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None


class XMediaTests(unittest.TestCase):
    def test_local_media_and_distinct_source(self):
        with tempfile.TemporaryDirectory() as directory:
            db = Path(directory) / "platform.db"
            url = "https://pbs.twimg.com/media/example.jpg"
            self.assertEqual(import_source(db, "vxunderground", [
                {"id": "123", "text": "Research", "media": [{"type": "photo", "url": url}]},
            ])["new"], 1)
            self.assertEqual(import_source(db, "vxunderground", [{"id": "123"}])["new"], 0)
            self.assertIsNone(source_feed(db, "vxunderground")["posts"][0]["media"][0]["local_url"])
            with patch("x_media.urllib.request.build_opener") as opener:
                opener.return_value.open.return_value = Response()
                self.assertTrue(cache_image(db.parent / "x-media", url))
            post = source_feed(db, "vxunderground")["posts"][0]
            self.assertEqual(post["url"], "https://x.com/vxunderground/status/123")
            self.assertEqual(post["text"], "Research")
            self.assertEqual(post["media"][0]["local_url"], f"/api/x/media/{media_key(url)}")
            self.assertTrue(media_path(db.parent / "x-media", media_key(url)).is_file())
            self.assertIsNone(media_path(db.parent / "x-media", "../../etc/passwd"))

    def test_rejects_arbitrary_media_hosts(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertFalse(cache_image(Path(directory), "https://evil.example/photo.jpg"))
            self.assertFalse(cache_image(Path(directory), "https://pbs.twimg.com:444/media/x.jpg"))
            self.assertIsNone(local_url(Path(directory), "https://pbs.twimg.com/media/missing.jpg"))
            with self.assertRaises(ValueError):
                import_source(Path(directory) / "db", "not-allowlisted", [])


if __name__ == "__main__":
    unittest.main()
