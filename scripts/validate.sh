#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

python3 -m json.tool "$ROOT_DIR/examples/manifest.json" >/dev/null
bash -n "$ROOT_DIR/install.sh"
bash -n "$ROOT_DIR/uninstall.sh"

if command -v node >/dev/null 2>&1; then
  node --check "$ROOT_DIR/src/dcom-overlay.js"
fi

echo "Validation passed."
