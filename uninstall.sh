#!/usr/bin/env bash
set -euo pipefail

WEB_ROOT="${JELLYFIN_WEB_ROOT:-/usr/share/jellyfin/web}"
INDEX_FILE="$WEB_ROOT/index.html"

if [[ ! -f "$INDEX_FILE" ]]; then
  echo "Could not find Jellyfin Web index.html at: $INDEX_FILE" >&2
  echo "Set JELLYFIN_WEB_ROOT=/path/to/jellyfin/web and try again." >&2
  exit 1
fi

perl -0pi -e 's#<link href="dcom-overlay/dcom-overlay\.css\?v=[^"]+" rel="stylesheet">##g; s#<script defer="defer" src="dcom-overlay/dcom-overlay\.js\?v=[^"]+"></script>##g' "$INDEX_FILE"

echo "Removed jellyfin-dcom-overlay script and stylesheet tags from: $INDEX_FILE"
echo "Assets and backups were left in place."
