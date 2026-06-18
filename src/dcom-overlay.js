(() => {
  const CONFIG = Object.assign({
    buttonLabel: "Commentary",
    panelTitle: "Commentary"
  }, window.JellyfinCommentaryOverlay || {});
  const SCRIPT_URL = document.currentScript?.src || new URL("web/dcom-overlay/dcom-overlay.js", location.origin).toString();
  const WEB_BASE_URL = new URL("../", SCRIPT_URL);
  const MANIFEST_URL = new URL("dcom-overlay/manifest.json", WEB_BASE_URL).toString();
  const AUDIO_BASE_URL = new URL("dcom-audio/", WEB_BASE_URL).toString();
  const SYNC_DRIFT_SECONDS = 0.35;
  const SCAN_INTERVAL_MS = 1200;
  const OFFSET_MIN_SECONDS = -180;
  const OFFSET_MAX_SECONDS = 180;

  const state = {
    manifest: [],
    video: null,
    audio: null,
    match: null,
    panel: null,
    button: null,
    panelOpen: false,
    enabled: localStorage.getItem("dcom.enabled") !== "false",
    movieVolume: localStorage.getItem("dcom.movieVolume") === null
      ? null
      : Number(localStorage.getItem("dcom.movieVolume")),
    commentaryVolume: Number(localStorage.getItem("dcom.commentaryVolume") || "0.75"),
    audioOffsetSeconds: 0,
    syncTimer: null
  };

  const normalize = (value) => (value || "")
    .toLowerCase()
    .replace(/\bv\d+\b/g, "")
    .replace(/\(\d{4}\)/g, "")
    .replace(/[^a-z0-9]/g, "");

  const clampVolume = (value) => Math.max(0, Math.min(1, Number(value) || 0));
  const clampOffset = (value) => Math.max(
    OFFSET_MIN_SECONDS,
    Math.min(OFFSET_MAX_SECONDS, Number(value) || 0)
  );
  const offsetKey = (match) => `dcom.offset.${match?.file || "unknown"}`;

  function getStoredOffset(match) {
    const stored = localStorage.getItem(offsetKey(match));
    if (stored !== null) return clampOffset(stored);
    return clampOffset(match?.offsetSeconds || 0);
  }

  function setStoredOffset(value) {
    state.audioOffsetSeconds = clampOffset(value);
    if (state.match) localStorage.setItem(offsetKey(state.match), String(state.audioOffsetSeconds));
  }

  function formatOffset(value) {
    const rounded = Math.round(value * 10) / 10;
    return `${rounded >= 0 ? "+" : ""}${rounded}s`;
  }

  async function loadManifest() {
    try {
      const res = await fetch(`${MANIFEST_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
      state.manifest = await res.json();
    } catch (err) {
      console.warn("[DCOM] Could not load commentary manifest", err);
      state.manifest = [];
    }
  }

  function pageTextCandidates() {
    const candidates = new Set();
    const title = document.title.replace(/\s*-\s*Jellyfin\s*$/i, "");
    if (title) candidates.add(title);

    [
      ".videoOsdTitle",
      ".itemName",
      ".detailPagePrimaryContainer h1",
      "h1",
      "[data-testid='item-title']"
    ].forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => {
        const text = (el.textContent || "").trim();
        if (text) candidates.add(text);
      });
    });

    decodeURIComponent(location.href).split(/[/?#=&]/).forEach((bit) => {
      if (bit && bit.length > 3) candidates.add(bit);
    });

    return [...candidates];
  }

  function findMatch() {
    const candidates = pageTextCandidates().map(normalize).filter(Boolean);
    return state.manifest.find((entry) => {
      const names = [entry.title, entry.file, ...(entry.aliases || [])].map(normalize);
      return names.some((name) => candidates.some((candidate) => (
        candidate === name || candidate.includes(name) || name.includes(candidate)
      )));
    }) || null;
  }

  function buildPanel() {
    const button = document.createElement("button");
    button.className = "dcom-fab";
    button.type = "button";
    button.hidden = true;
    button.textContent = CONFIG.buttonLabel;
    button.setAttribute("aria-label", "Show commentary controls");
    button.addEventListener("click", () => {
      state.panelOpen = !state.panelOpen;
      updatePanel();
    });
    document.body.appendChild(button);

    const panel = document.createElement("section");
    panel.className = "dcom-panel";
    panel.hidden = true;
    panel.innerHTML = `
      <div class="dcom-header">
        <div class="dcom-title-wrap">
          <div class="dcom-title">${CONFIG.panelTitle}</div>
          <div class="dcom-subtitle"></div>
        </div>
        <div class="dcom-actions">
          <button class="dcom-toggle" type="button"></button>
          <button class="dcom-hide" type="button" aria-label="Hide commentary controls">Hide</button>
        </div>
      </div>
      <div class="dcom-row">
        <label>Movie</label>
        <input class="dcom-movie-volume" type="range" min="0" max="1" step="0.01">
        <output class="dcom-movie-output"></output>
      </div>
      <div class="dcom-row">
        <label>Commentary</label>
        <input class="dcom-commentary-volume" type="range" min="0" max="1" step="0.01">
        <output class="dcom-commentary-output"></output>
      </div>
      <div class="dcom-row dcom-offset-row">
        <label>Offset</label>
        <input class="dcom-offset" type="range" min="-180" max="180" step="0.25">
        <output class="dcom-offset-output"></output>
      </div>
      <div class="dcom-offset-actions">
        <button class="dcom-offset-nudge" type="button" data-nudge="-5">-5s</button>
        <button class="dcom-offset-nudge" type="button" data-nudge="-1">-1s</button>
        <button class="dcom-offset-reset" type="button">Reset</button>
        <button class="dcom-offset-nudge" type="button" data-nudge="1">+1s</button>
        <button class="dcom-offset-nudge" type="button" data-nudge="5">+5s</button>
      </div>
      <div class="dcom-status">Waiting for playback...</div>
    `;
    document.body.appendChild(panel);

    panel.querySelector(".dcom-toggle").addEventListener("click", () => {
      state.enabled = !state.enabled;
      localStorage.setItem("dcom.enabled", String(state.enabled));
      updatePanel();
      syncPlayback(true);
    });

    panel.querySelector(".dcom-hide").addEventListener("click", () => {
      state.panelOpen = false;
      updatePanel();
    });

    panel.querySelector(".dcom-movie-volume").addEventListener("input", (event) => {
      state.movieVolume = clampVolume(event.target.value);
      localStorage.setItem("dcom.movieVolume", String(state.movieVolume));
      applyVolumes();
      updatePanel();
    });

    panel.querySelector(".dcom-commentary-volume").addEventListener("input", (event) => {
      state.commentaryVolume = clampVolume(event.target.value);
      localStorage.setItem("dcom.commentaryVolume", String(state.commentaryVolume));
      applyVolumes();
      updatePanel();
    });

    panel.querySelector(".dcom-offset").addEventListener("input", (event) => {
      setStoredOffset(event.target.value);
      syncPlayback(true);
      updatePanel();
    });

    panel.querySelectorAll(".dcom-offset-nudge").forEach((button) => {
      button.addEventListener("click", () => {
        setStoredOffset(state.audioOffsetSeconds + Number(button.dataset.nudge || 0));
        syncPlayback(true);
        updatePanel();
      });
    });

    panel.querySelector(".dcom-offset-reset").addEventListener("click", () => {
      setStoredOffset(state.match?.offsetSeconds || 0);
      syncPlayback(true);
      updatePanel();
    });

    state.button = button;
    state.panel = panel;
  }

  function updatePanel() {
    if (!state.panel || !state.button) return;
    const hasCommentary = Boolean(state.match && state.video);

    state.button.hidden = !hasCommentary;
    state.button.classList.toggle("is-open", state.panelOpen);
    state.button.setAttribute("aria-expanded", String(state.panelOpen));
    state.button.setAttribute(
      "aria-label",
      state.panelOpen ? "Hide commentary controls" : "Show commentary controls"
    );

    state.panel.hidden = !hasCommentary || !state.panelOpen;
    if (state.panel.hidden) return;

    state.panel.querySelector(".dcom-subtitle").textContent = state.match.title || state.match.file;
    const toggle = state.panel.querySelector(".dcom-toggle");
    toggle.textContent = state.enabled ? "On" : "Off";
    toggle.classList.toggle("is-off", !state.enabled);

    const movieSlider = state.panel.querySelector(".dcom-movie-volume");
    const commentarySlider = state.panel.querySelector(".dcom-commentary-volume");
    const offsetSlider = state.panel.querySelector(".dcom-offset");
    movieSlider.value = String(state.movieVolume);
    commentarySlider.value = String(state.commentaryVolume);
    offsetSlider.value = String(state.audioOffsetSeconds);
    state.panel.querySelector(".dcom-movie-output").textContent = `${Math.round(state.movieVolume * 100)}%`;
    state.panel.querySelector(".dcom-commentary-output").textContent = `${Math.round(state.commentaryVolume * 100)}%`;
    state.panel.querySelector(".dcom-offset-output").textContent = formatOffset(state.audioOffsetSeconds);

    let status = "Loading commentary audio...";
    if (state.audio) {
      status = state.enabled
        ? `Synced with ${formatOffset(state.audioOffsetSeconds)} audio offset`
        : "Commentary disabled";
    }
    state.panel.querySelector(".dcom-status").textContent = status;
  }

  function applyVolumes() {
    if (state.video && state.movieVolume !== null) state.video.volume = state.movieVolume;
    if (state.audio) state.audio.volume = state.commentaryVolume;
  }

  function cleanupAudio() {
    if (state.audio) {
      state.audio.pause();
      state.audio.removeAttribute("src");
      state.audio.load();
    }
    state.audio = null;
    clearInterval(state.syncTimer);
    state.syncTimer = null;
  }

  function createAudio(match) {
    cleanupAudio();
    const audio = new Audio(`${AUDIO_BASE_URL}${encodeURIComponent(match.file)}`);
    audio.preload = "auto";
    audio.volume = state.commentaryVolume;
    audio.playbackRate = state.video?.playbackRate || 1;
    audio.addEventListener("error", () => {
      console.warn("[DCOM] Commentary audio failed to load", match.file, audio.error);
      updatePanel();
    });
    state.audio = audio;
  }

  function syncPlayback(force = false) {
    if (!state.video || !state.audio) return;

    state.audio.playbackRate = state.video.playbackRate || 1;
    const targetTime = (state.video.currentTime || 0) + state.audioOffsetSeconds;
    const audioDuration = Number.isFinite(state.audio.duration) ? state.audio.duration : null;

    if (targetTime < 0 || (audioDuration !== null && targetTime > audioDuration)) {
      state.audio.pause();
      return;
    }

    const drift = Math.abs((state.audio.currentTime || 0) - targetTime);
    if (force || drift > SYNC_DRIFT_SECONDS) {
      try {
        state.audio.currentTime = targetTime;
      } catch (err) {
        console.warn("[DCOM] Could not seek commentary audio", err);
      }
    }

    if (!state.enabled || state.video.paused || state.video.ended) {
      state.audio.pause();
      return;
    }

    const playResult = state.audio.play();
    if (playResult?.catch) {
      playResult.catch((err) => console.warn("[DCOM] Commentary play was blocked", err));
    }
  }

  function attachVideo(video, match) {
    state.video = video;
    state.match = match;
    state.audioOffsetSeconds = getStoredOffset(match);
    if (state.movieVolume === null) state.movieVolume = video.volume;
    applyVolumes();
    createAudio(match);

    ["play", "pause", "seeking", "seeked", "ratechange", "timeupdate", "ended"].forEach((eventName) => {
      video.addEventListener(eventName, () => syncPlayback(eventName !== "timeupdate"));
    });

    clearInterval(state.syncTimer);
    state.syncTimer = setInterval(() => syncPlayback(false), 1000);
    updatePanel();
    syncPlayback(true);
  }

  function scan() {
    const video = document.querySelector("video");
    const match = video ? findMatch() : null;
    const sameVideo = video && video === state.video;
    const sameMatch = match && state.match && match.file === state.match.file;

    if (!video || !match) {
      if (state.video || state.match) {
        cleanupAudio();
        state.video = null;
        state.match = null;
        state.panelOpen = false;
        updatePanel();
      }
      return;
    }

    if (!sameVideo || !sameMatch) {
      attachVideo(video, match);
    }
  }

  async function init() {
    await loadManifest();
    buildPanel();
    scan();
    setInterval(scan, SCAN_INTERVAL_MS);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
