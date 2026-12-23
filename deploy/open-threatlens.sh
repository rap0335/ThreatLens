#!/usr/bin/env bash
# Open ThreatLens Platform through an SSH tunnel (for networks that only allow
# ports 22 and 8080 to the CTI VM).
set -euo pipefail
LOCAL_PORT="${TL_LOCAL_PORT:-8095}"
SSH_TARGET="${TL_SSH_TARGET:-cti}"
URL="http://127.0.0.1:${LOCAL_PORT}/"

if ! (exec 3<>"/dev/tcp/127.0.0.1/${LOCAL_PORT}") 2>/dev/null; then
  echo "Starting SSH tunnel to ${SSH_TARGET} ..."
  ssh -N -f -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
    -L "${LOCAL_PORT}:127.0.0.1:8095" "${SSH_TARGET}"
fi
echo "ThreatLens Platform: ${URL}"
if command -v xdg-open >/dev/null 2>&1; then xdg-open "${URL}" >/dev/null 2>&1 || true; fi
