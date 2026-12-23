#!/usr/bin/env bash
# ThreatLens Platform installer for the CTI VM (run as the cti user).
# Idempotent: safe to re-run after copying new sources.
set -euo pipefail

REPO_DIR="${REPO_DIR:-/home/cti/threatlens-platform}"
PY="${REPO_DIR}/backend/.venv/bin/python"
PIP="${REPO_DIR}/backend/.venv/bin/pip"

cd "$REPO_DIR"

if [ ! -x "$PY" ]; then
  python3 -m venv "${REPO_DIR}/backend/.venv"
fi
"$PIP" install --quiet --disable-pip-version-check -r backend/requirements.txt

if [ ! -f frontend/dist/index.html ]; then
  echo "frontend/dist missing: build the SPA locally (npm run build) and copy it, or run npm ci && npm run build here." >&2
  exit 1
fi

mkdir -p "${REPO_DIR}/data"
chmod 700 "${REPO_DIR}/data"

mkdir -p "${HOME}/.config/systemd/user"
install -m 644 "${REPO_DIR}/deploy/threatlens-platform.service" "${HOME}/.config/systemd/user/threatlens-platform.service"

export XDG_RUNTIME_DIR="/run/user/$(id -u)"
export DBUS_SESSION_BUS_ADDRESS="unix:path=${XDG_RUNTIME_DIR}/bus"
systemctl --user daemon-reload
systemctl --user enable threatlens-platform.service >/dev/null 2>&1 || true
systemctl --user restart threatlens-platform.service
sleep 2
systemctl --user --no-pager --lines=5 status threatlens-platform.service || true
