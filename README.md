# jellyfin-dcom-overlay

`jellyfin-dcom-overlay` adds synced external commentary audio to Jellyfin Web. It is useful for director commentaries, fan commentaries, or any 1:1 commentary file you want to play over a movie.

This is for my fellow Yard DCOM enjoyers that don't pay for a certain streaming service. Enjoy!

This is a **Jellyfin Web overlay**, not an official Jellyfin server plugin. It works by loading a small JavaScript/CSS bundle into Jellyfin Web and serving commentary audio files from the same Jellyfin Web origin.

## Features

- Plays commentary audio over the movie in Jellyfin Web.
- Supports browser-playable audio such as `.mp3` and `.wav`.
- Keeps commentary synced to the video during play, pause, seek, and playback-rate changes.
- Provides separate Movie and Commentary volume sliders.
- Keeps controls hidden during playback behind a small `Commentary` button.
- Adds per-title offset controls for releases with trimmed intros or extra padding.
- Matches movies through a simple `manifest.json` with aliases.

## Screenshots

Collapsed controls during playback:

![Collapsed commentary button](docs/screenshots/commentary-collapsed.png)

Expanded commentary controls:

![Expanded commentary controls](docs/screenshots/commentary-expanded.png)

## Limitations

- This affects Jellyfin Web and browser/PWA clients that load the modified Jellyfin Web files.
- Native TV/mobile apps generally will not load this overlay.
- This does not mix audio server-side and does not create new media files.
- Jellyfin Web updates may replace `index.html`; reinstall after Jellyfin image/app updates if the button disappears.

## Manifest

Create `manifest.json` in the overlay asset directory:

```json
[
  {
    "title": "Example Movie",
    "file": "Example Movie Commentary.mp3",
    "aliases": ["examplemovie"],
    "offsetSeconds": 0
  }
]
```

Fields:

- `title`: Display name and primary matching text.
- `file`: Commentary audio filename inside `dcom-audio`.
- `aliases`: Optional normalized titles that help matching.
- `offsetSeconds`: Optional default sync offset.

Offset behavior:

- Positive values skip the commentary ahead. Use this when the movie file is missing/cut at the beginning.
- Negative values delay commentary playback. Use this when the movie file has extra padding before the real movie starts.

## Docker Install Pattern

For Docker installs, the most reliable pattern is:

1. Copy Jellyfin Web `index.html` out of the container.
2. Run the installer against that copied web directory or manually inject the two asset tags.
3. Bind mount the patched `index.html`, overlay asset directory, and commentary audio directory into Jellyfin.

Example Compose mounts:

```yaml
services:
  jellyfin:
    volumes:
      - ./web-index-dcom.html:/usr/share/jellyfin/web/index.html:ro
      - ./dcom-overlay:/usr/share/jellyfin/web/dcom-overlay:ro
      - /path/to/commentary-audio:/usr/share/jellyfin/web/dcom-audio:ro
```

The patched `index.html` must include:

```html
<link href="dcom-overlay/dcom-overlay.css?v=20260618" rel="stylesheet">
<script defer="defer" src="dcom-overlay/dcom-overlay.js?v=20260618"></script>
```

## Filesystem Install

If you have direct access to Jellyfin Web files:

```bash
sudo JELLYFIN_WEB_ROOT=/usr/share/jellyfin/web \
  DCOM_AUDIO_DIR=/path/to/commentary-audio \
  ./install.sh
```

Then restart Jellyfin and hard-refresh Jellyfin Web.

Uninstall:

```bash
sudo JELLYFIN_WEB_ROOT=/usr/share/jellyfin/web ./uninstall.sh
```

## Optional UI Config

Before loading `dcom-overlay.js`, you may define:

```html
<script>
  window.JellyfinCommentaryOverlay = {
    buttonLabel: "Commentary",
    panelTitle: "Commentary"
  };
</script>
```

## Troubleshooting

- **Button does not appear:** confirm the movie title or alias exists in `manifest.json`.
- **Audio 404s:** confirm the file is reachable at `/web/dcom-audio/<filename>`.
- **Old controls still appear:** hard-refresh the browser or bump the `?v=` query string in `index.html`.
- **Audio is out of sync:** open the `Commentary` panel and adjust Offset.
- **Works in browser but not TV app:** expected limitation; native apps do not generally load modified Jellyfin Web.

## Development

Run validation:

```bash
./scripts/validate.sh
```

If `node` is installed, validation also syntax-checks the JavaScript.

## Disclaimer

This project is intended for use with media and commentary files you have the right to access. I do not endorse piracy.
