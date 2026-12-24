import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class ProfileTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        password = root / "password"
        password.write_text("profile-tests-only-password", encoding="utf-8")
        with patch.dict(os.environ, THREATLENS_DATA_DIR=str(root),
                        THREATLENS_AUTH_PASSWORD_FILE=str(password), THREATLENS_DB_PATH=str(root / "test.db")):
            import app
        self.app = app
        db = patch.object(app, "DB_PATH", root / "account.db")
        db.start()
        self.addCleanup(db.stop)
        self.request = Request({"type": "http", "headers": []})

    def test_profile_and_theme_are_independent(self):
        a = self.app
        self.assertIsNone(a.get_profile()["theme"])
        a.update_theme(a.ThemeUpdate(theme="dark"), self.request)
        details = a.ProfileDetails(first_name=" Ada ", last_name="L", email="a@example.org", description="Analyst")
        a.update_profile(details, self.request)
        self.assertEqual(a.get_profile()["theme"], "dark")
        a.update_theme(a.ThemeUpdate(theme="system"), self.request)
        self.assertEqual(a.get_profile()["first_name"], "Ada")
        with patch.object(a, "AUTH_USER", "different-user"):
            self.assertEqual(a.get_profile()["email"], "")

    def test_reject_invalid_and_cross_site_changes(self):
        a = self.app
        with self.assertRaises(ValidationError):
            a.ThemeUpdate(theme="unknown")
        with self.assertRaises(ValidationError):
            a.ProfileDetails(first_name="", last_name="", email="invalid", description="")
        request = Request({"type": "http", "headers": [(b"sec-fetch-site", b"cross-site")]})
        with self.assertRaises(HTTPException) as error:
            a.update_theme(a.ThemeUpdate(theme="light"), request)
        self.assertEqual(error.exception.status_code, 403)
