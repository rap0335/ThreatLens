"""Regression tests for revocable operator sessions and password rotation."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from auth import SessionAuth  # noqa: E402


class SessionAuthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="threatlens-auth-test-")
        root = Path(self.temp.name)
        self.password_file = root / "password"
        self.password_file.write_text("original-secret-for-auth-tests-only", encoding="utf-8")
        self.database = root / "sessions.db"
        self.auth = SessionAuth(self.password_file, self.database)

    def tearDown(self):
        self.temp.cleanup()

    def test_login_logout_and_persistent_session(self):
        self.assertTrue(self.auth.verify("admin", "original-secret-for-auth-tests-only"))
        self.assertFalse(self.auth.verify("other", "original-secret-for-auth-tests-only"))
        token = self.auth.issue()
        self.assertTrue(SessionAuth(self.password_file, self.database).valid(token))
        self.auth.revoke(token)
        self.assertFalse(self.auth.valid(token))

    def test_password_change_hashes_credential_and_revokes_every_session(self):
        token_a = self.auth.issue()
        token_b = self.auth.issue()
        self.assertFalse(self.auth.change_password("wrong-password", "new-strong-password-for-tests"))
        self.assertTrue(self.auth.valid(token_a))
        self.assertTrue(self.auth.change_password(
            "original-secret-for-auth-tests-only", "new-strong-password-for-tests"))
        self.assertTrue(self.password_file.read_text().startswith("scrypt$"))
        self.assertFalse(self.auth.valid(token_a))
        self.assertFalse(self.auth.valid(token_b))
        restarted = SessionAuth(self.password_file, self.database)
        self.assertFalse(restarted.verify("admin", "original-secret-for-auth-tests-only"))
        self.assertTrue(restarted.verify("admin", "new-strong-password-for-tests"))

    def test_login_attempt_limit(self):
        for _ in range(10):
            self.auth.failed("192.0.2.4")
        self.assertTrue(self.auth.limited("192.0.2.4"))
        self.assertFalse(self.auth.limited("192.0.2.5"))
        self.auth.clear_failures("192.0.2.4")
        self.assertFalse(self.auth.limited("192.0.2.4"))


if __name__ == "__main__":
    unittest.main()
