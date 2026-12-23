"""ThreatLens's single-operator, revocable session authentication.

The existing private password file remains the bootstrap credential. Passwords
changed through the profile are stored as salted scrypt hashes, never plaintext.
Only hashes of random session tokens are persisted in SQLite.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sqlite3
import threading
import time
from pathlib import Path

SESSION_SECONDS = 71 * 60 * 60
COOKIE_NAME = "threatlens_session"


class SessionAuth:
    def __init__(self, password_file: Path, database: Path, username: str = "admin"):
        self.password_file = password_file
        self.database = database
        self.username = username
        self._lock = threading.Lock()
        self._attempts: dict[str, list[float]] = {}
        self._credential = password_file.read_text(encoding="utf-8").strip()
        if not self._credential.startswith("scrypt$") and len(self._credential) < 24:
            raise RuntimeError("ThreatLens bootstrap password must be at least 24 characters")
        if self._credential.startswith("scrypt$") and len(self._credential.split("$")) != 3:
            raise RuntimeError("Invalid ThreatLens password hash")
        with self._connect() as conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS auth_sessions ("
                "token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)"
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.database), timeout=20)

    @staticmethod
    def _token_hash(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def verify(self, username: str, password: str) -> bool:
        credential = self._credential
        if credential.startswith("scrypt$"):
            _, salt, expected = credential.split("$")
            actual = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt),
                                    n=2**14, r=8, p=1).hex()
            correct_password = hmac.compare_digest(actual, expected)
        else:
            correct_password = hmac.compare_digest(password, credential)
        return hmac.compare_digest(username, self.username) and correct_password

    def limited(self, client_ip: str) -> bool:
        now = time.monotonic()
        with self._lock:
            attempts = [t for t in self._attempts.get(client_ip, []) if now - t < 300]
            self._attempts[client_ip] = attempts
            return len(attempts) >= 10

    def failed(self, client_ip: str) -> None:
        with self._lock:
            self._attempts.setdefault(client_ip, []).append(time.monotonic())

    def clear_failures(self, client_ip: str) -> None:
        with self._lock:
            self._attempts.pop(client_ip, None)

    def issue(self) -> str:
        token = secrets.token_urlsafe(48)
        with self._connect() as conn:
            conn.execute("DELETE FROM auth_sessions WHERE expires_at < ?", (int(time.time()),))
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, expires_at) VALUES (?, ?)",
                (self._token_hash(token), int(time.time()) + SESSION_SECONDS),
            )
        return token

    def valid(self, token: str | None) -> bool:
        if not token or len(token) > 200:
            return False
        with self._connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM auth_sessions WHERE token_hash = ? AND expires_at > ?",
                (self._token_hash(token), int(time.time())),
            ).fetchone()
        return row is not None

    def renew(self, token: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ? AND expires_at > ?",
                (int(time.time()) + SESSION_SECONDS, self._token_hash(token), int(time.time())),
            )

    def revoke(self, token: str | None) -> None:
        if not token:
            return
        with self._connect() as conn:
            conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (self._token_hash(token),))

    def change_password(self, old: str, new: str) -> bool:
        if not self.verify(self.username, old):
            return False
        if len(new) < 16 or len(new) > 256 or new == old:
            raise ValueError("Use a different password of 16–256 characters")
        salt = secrets.token_bytes(16)
        digest = hashlib.scrypt(new.encode("utf-8"), salt=salt, n=2**14, r=8, p=1).hex()
        replacement = f"scrypt${salt.hex()}${digest}\n"
        with self._lock:
            temporary = self.password_file.with_name(self.password_file.name + ".new")
            try:
                fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                with os.fdopen(fd, "w", encoding="utf-8") as out:
                    out.write(replacement)
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temporary, self.password_file)
                self._credential = replacement.strip()
                with self._connect() as conn:
                    conn.execute("DELETE FROM auth_sessions")
            finally:
                temporary.unlink(missing_ok=True)
        return True
