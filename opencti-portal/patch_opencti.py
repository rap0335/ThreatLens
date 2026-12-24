"""Build the patched OpenCTI map chunk and index template.

The overlay needs the live MapLibre instance inside OpenCTI's map widget so
animated routes follow pan/zoom. The widget creates its map locally; exposing
it on window.__tlMaps is a one-line, backward-compatible instrumentation hook.

Usage:
  python3 patch_opencti.py <orig-widget-chunk.js> <orig-index.html> <out-dir>
"""
from __future__ import annotations

import sys
from pathlib import Path

HOOK_MARKER = b"u.scrollZoom.setWheelZoomRate(qM);"
HOOK = HOOK_MARKER + b"try{(window.__tlMaps=window.__tlMaps||[]).push(u)}catch(_e){}"
SCRIPT_TAG = b'    <script src="/assets/tl-sim-map.js"></script>\n'


def main() -> None:
    chunk_in = Path(sys.argv[1])
    index_in = Path(sys.argv[2])
    out_dir = Path(sys.argv[3])
    out_dir.mkdir(parents=True, exist_ok=True)

    chunk = chunk_in.read_bytes()
    count = chunk.count(HOOK_MARKER)
    if count != 1:
        raise SystemExit(f"expected exactly 1 map hook marker, found {count}")
    if b"__tlMaps" not in chunk:
        chunk = chunk.replace(HOOK_MARKER, HOOK)
    (out_dir / chunk_in.name).write_bytes(chunk)

    index = index_in.read_bytes()
    if b"/assets/tl-sim-map.js" not in index:
        if b"</body>" not in index:
            raise SystemExit("closing body tag not found in OpenCTI index template")
        index = index.replace(b"</body>", SCRIPT_TAG + b"</body>", 1)
    (out_dir / "index.html").write_bytes(index)
    print(f"patched chunk {chunk_in.name} ({len(chunk)} bytes) and index.html ({len(index)} bytes)")


if __name__ == "__main__":
    main()
