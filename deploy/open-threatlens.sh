#!/usr/bin/env bash
# Open the ThreatLens Platform (CTI VM port 8080, allowed by the firewall).
set -euo pipefail
URL="${TL_URL:-http://10.100.120.52:8080/}"
echo "ThreatLens Platform: ${URL}"
if command -v xdg-open >/dev/null 2>&1; then xdg-open "${URL}" >/dev/null 2>&1 || true; fi
