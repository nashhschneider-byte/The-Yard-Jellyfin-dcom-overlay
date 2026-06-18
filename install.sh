#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_ROOT="${JELLYFIN_WEB_ROOT:-/usr/share/jellyfin/web}"
INDEX_FILE="$WEB_ROOT/index.html"
ASSET_DIR="$WEB_ROOT/dcom-overlay"
AUDIO_LINK="$WEB_ROOT/dcom-audio"
VERSION="${DCOM_OVERLAY_VERSION:-$(date +%Y%m%d%H%M%S)}"
MANIFEST_SOURCE="${DCOM_MANIFEST:-$ROOT_DIR/examples/manifest.json}"

if [[ ! -f "$INDEX_FILE" ]]; then
  echo "Could not find Jellyfin Web index.html at: $INDEX_FILE" >&2
  echo "Set JELLYFIN_WEB_ROOT=/path/to/jellyfin/web and try again." >&2
  exit 1
fi

mkdir -p "$ASSET_DIR"
cp "$ROOT_DIR/src/dcom-overlay.js" "$ASSET_DIR/dcom-overlay.js"
cp "$ROOT_DIR/src/dcom-overlay.css" "$ASSET_DIR/dcom-overlay.css"

if [[ ! -f "$ASSET_DIR/manifest.json" ]]; then
  cp "$MANIFEST_SOURCE" "$ASSET_DIR/manifest.json"
fi

if [[ -n "${DCOM_AUDIO_DIR:-}" ]]; then
  if [[ ! -d "$DCOM_AUDIO_DIR" ]]; then
    echo "DCOM_AUDIO_DIR does not exist or is not a directory: $DCOM_AUDIO_DIR" >&2
    exit 1
  fi
  rm -f "$AUDIO_LINK"
  ln -s "$DCOM_AUDIO_DIR" "$AUDIO_LINK"
fi

BACKUP_FILE="$INDEX_FILE.dcom-backup.$(date +%Y%m%d%H%M%S)"
cp "$INDEX_FILE" "$BACKUP_FILE"

perl -0pi -e 's#<link href="dcom-overlay/dcom-overlay\.css\?v=[^"]+" rel="stylesheet">##g; s#<script defer="defer" src="dcom-overlay/dcom-overlay\.js\?v=[^"]+"></script>##g' "$INDEX_FILE"
perl -0pi -e "s#</head>#<link href=\"dcom-overlay/dcom-overlay.css?v=$VERSION\" rel=\"stylesheet\"></head>#" "$INDEX_FILE"
perl -0pi -e "s#</body>#<script defer=\"defer\" src=\"dcom-overlay/dcom-overlay.js?v=$VERSION\"></script></body>#" "$INDEX_FILE"

echo "Installed jellyfin-dcom-overlay."
echo "Backup created: $BACKUP_FILE"
echo "Assets copied to: $ASSET_DIR"
echo "Manifest: $ASSET_DIR/manifest.json"
if [[ -n "${DCOM_AUDIO_DIR:-}" ]]; then
  echo "Audio symlink: $AUDIO_LINK -> $DCOM_AUDIO_DIR"
fi
