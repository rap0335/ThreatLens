"""Collect via the dedicated signed-in browser and import via SSH into ThreatLens.

Run only after the account owner has signed in and closed the dedicated browser.
This does not copy passwords or cookies to the VM.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("collect_darkwebinformer.py")
REMOTE_FILE = "/tmp/threatlens-x-posts-import.json"
REMOTE_HOST = "infosec"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", type=Path)
    parser.add_argument("--input", type=Path, help="Import a completed collector JSON file without opening X")
    parser.add_argument("--headless", action="store_true")
    args = parser.parse_args()
    if not args.input and not args.profile:
        parser.error("--profile or --input is required")
    with tempfile.TemporaryDirectory(prefix="threatlens-x-") as directory:
        output = Path(directory) / "posts.json"
        if args.input:
            shutil.copyfile(args.input, output)
        else:
            command = [sys.executable, str(SCRIPT), "--profile", str(args.profile),
                       "--output", str(output)]
            if args.headless:
                command.append("--headless")
            subprocess.run(command, check=True)
        subprocess.run(["scp", "-o", "BatchMode=yes", str(output),
                        f"{REMOTE_HOST}:{REMOTE_FILE}"], check=True)
        try:
            subprocess.run([
                "ssh", "-o", "BatchMode=yes", REMOTE_HOST,
                "runuser -u cti -- /usr/bin/python3 "
                "/home/cti/threatlens-platform/backend/x_posts.py import "
                f"{REMOTE_FILE}",
            ], check=True)
        finally:
            subprocess.run(["ssh", "-o", "BatchMode=yes", REMOTE_HOST,
                            f"rm -f {REMOTE_FILE}"], check=True)


if __name__ == "__main__":
    main()
