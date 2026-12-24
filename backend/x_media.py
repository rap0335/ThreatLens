"""Fetch X CDN images once and serve them from ThreatLens's private data directory."""
from __future__ import annotations

import hashlib
import os
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

KEY = re.compile(r"^[a-f0-9]{64}$")
MAX_BYTES = 8 * 1024 * 1024
MIME_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def media_key(url: str) -> str:
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


def media_path(directory: Path, key: str) -> Path | None:
    if not KEY.fullmatch(key):
        return None
    for extension in MIME_EXT.values():
        path = directory / (key + extension)
        if path.is_file():
            return path
    return None


def local_url(directory: Path, url: str) -> str | None:
    key = media_key(url)
    return f"/api/x/media/{key}" if media_path(directory, key) else None


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        return None


def cache_image(directory: Path, url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        allowed = (parsed.scheme == "https" and parsed.hostname in {"pbs.twimg.com", "video.twimg.com"}
                   and not parsed.username and not parsed.password and parsed.port in {None, 443})
    except ValueError:
        allowed = False
    if not allowed:
        return False
    key = media_key(url)
    if media_path(directory, key):
        return True
    request = urllib.request.Request(url, headers={"User-Agent": "ThreatLens/0.2"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=15) as response:
            mime = response.headers.get("Content-Type", "").split(";")[0].lower()
            if mime not in MIME_EXT:
                return False
            length = response.headers.get("Content-Length")
            if length and int(length) > MAX_BYTES:
                return False
            data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                return False
    except (OSError, ValueError, urllib.error.URLError):
        return False
    if not (
        (mime == "image/jpeg" and data.startswith(b"\xff\xd8\xff")) or
        (mime == "image/png" and data.startswith(b"\x89PNG\r\n\x1a\n")) or
        (mime == "image/gif" and data[:6] in {b"GIF87a", b"GIF89a"}) or
        (mime == "image/webp" and data.startswith(b"RIFF") and data[8:12] == b"WEBP")
    ):
        return False
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    target = directory / (key + MIME_EXT[mime])
    temporary = directory / (key + "." + secrets.token_hex(4) + ".part")
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)
    return True
