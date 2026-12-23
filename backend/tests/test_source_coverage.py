"""Regression tests for source attribution and imported-vs-upstream totals."""

import os
import sys
import tempfile
import unittest
from pathlib import Path

_temp_dir = Path(tempfile.mkdtemp(prefix="threatlens-audit-tests-"))
os.environ["THREATLENS_DATA_DIR"] = str(_temp_dir)
_password_file = _temp_dir / "password"
_password_file.write_text("audit-only-password-not-for-deployment", encoding="utf-8")
os.environ["THREATLENS_AUTH_PASSWORD_FILE"] = str(_password_file)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import _integration_rows  # noqa: E402


class SourceCoverageTests(unittest.TestCase):
    def test_circl_coverage_matches_integration_key(self):
        rows = _integration_rows(
            [],
            [{"name": "ESET", "value": 1}],
            [{"name": "MISP Feed · CIRCL OSINT", "total_records": 1,
              "object_totals": {"reports": 1}}],
        )
        feed = next(row for row in rows if row["key"] == "misp-feed")
        self.assertEqual(feed["total_records"], 1)
        self.assertEqual(feed["object_totals"], {"reports": 1})

    def test_upstream_feed_entries_remain_separate(self):
        rows = _integration_rows(
            [], [],
            [{"name": "OpenPhish Public Feed", "total_records": 300,
              "object_totals": {"feed_entries": 300}}],
        )
        feed = next(row for row in rows if row["key"] == "openphish")
        self.assertFalse(feed["active"])
        self.assertEqual(feed["status"], "not_configured")
        self.assertNotIn("indicators", feed["object_totals"])


if __name__ == "__main__":
    unittest.main()
