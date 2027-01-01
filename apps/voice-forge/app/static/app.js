/* Voice Forge — Thin Client strictly consuming /api/* for 100% UI & REST API Parity */

(() => {
  "use strict";

  const state = {
    defaults: null,
    clips: [],
    presets: [],
    renders: [],
    activeClipId: null,
    activePresetId: null,
    activeRender: null,
    activeCategory: "all",
    params: null,
    rawPeaks: [],
    processedPeaks: [],
    abChannel: "B",
    renderAbort: null,
    debounceTimer: null,
    modalMode: "create", // "create" | "edit"
    audio: {
      ctx: null,
      bufferA: null,
      bufferB: null,
      source: null,
      isPlaying: false,
      startedAt: 0,
      offsetSec: 0,
      rafId: null,
    },
  };

  const els = {
    healthBadge: document.getElementById("healthBadge"),
    dropZone: document.getElementById("dropZone"),
    fileInput: document.getElementById("fileInput"),
    browseBtn: document.getElementById("browseBtn"),
    uploadStatus: document.getElementById("uploadStatus"),
    clipCount: document.getElementById("clipCount"),
    clipList: document.getElementById("clipList"),
    renderCount: document.getElementById("renderCount"),
    renderHistoryList: document.getElementById("renderHistoryList"),
    activeClipTitle: document.getElementById("activeClipTitle"),
    activeClipMeta: document.getElementById("activeClipMeta"),
    activePresetBadge: document.getElementById("activePresetBadge"),
    renderStatusBadge: document.getElementById("renderStatusBadge"),
    waveformCanvas: document.getElementById("waveformCanvas"),
    timeReadout: document.getElementById("timeReadout"),
    playPauseBtn: document.getElementById("playPauseBtn"),
    stopBtn: document.getElementById("stopBtn"),
    abBtnA: document.getElementById("abBtnA"),
    abBtnB: document.getElementById("abBtnB"),
    downloadRawBtn: document.getElementById("downloadRawBtn"),
    downloadWavBtn: document.getElementById("downloadWavBtn"),
    resetNeutralBtn: document.getElementById("resetNeutralBtn"),
    duplicatePresetBtn: document.getElementById("duplicatePresetBtn"),
    saveNewPresetBtn: document.getElementById("saveNewPresetBtn"),
    customPresetBar: document.getElementById("customPresetBar"),
    customPresetLabel: document.getElementById("customPresetLabel"),
    updatePresetBtn: document.getElementById("updatePresetBtn"),
    renamePresetBtn: document.getElementById("renamePresetBtn"),
    deletePresetBtn: document.getElementById("deletePresetBtn"),
    presetGrid: document.getElementById("presetGrid"),
    applyDspBtn: document.getElementById("applyDspBtn"),
    presetModal: document.getElementById("presetModal"),
    presetModalTitle: document.getElementById("presetModalTitle"),
    presetForm: document.getElementById("presetForm"),
    presetNameInput: document.getElementById("presetNameInput"),
    presetDescInput: document.getElementById("presetDescInput"),
    presetFormError: document.getElementById("presetFormError"),
    presetModalCancel: document.getElementById("presetModalCancel"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2800);
  }

  async function apiJson(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body.detail) {
          detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
        }
      } catch (_) {}
      throw new Error(detail);
    }
    return res.json();
  }

  function fmtTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    return `${mins}:${rem < 10 ? "0" : ""}${rem.toFixed(1)}`;
  }

  function formatParamValue(key, val) {
    if (key === "pitch_semitones" || key === "formant_shift_semitones") {
      const n = Number(val);
      return `${n > 0 ? "+" : ""}${n.toFixed(1)} st`;
    }
    if (key === "speed") return `${Number(val).toFixed(2)}x`;
    if (key.endsWith("_db")) {
      const n = Number(val);
      return `${n > 0 ? "+" : ""}${n.toFixed(1)} dB`;
    }
    if (key === "waver_rate_hz") return `${Number(val).toFixed(1)} Hz`;
    if (key.endsWith("_hz")) return `${Math.round(Number(val))} Hz`;
    if (key === "reverb_decay") return `${Number(val).toFixed(1)} s`;
    if (key === "delay_ms") return `${Math.round(Number(val))} ms`;
    if (key === "bitcrush_bits") return `${Math.round(Number(val))} bit`;
    if (["waver_depth", "ring_mod_mix", "am_depth", "drive", "reverb_mix", "shimmer", "delay_feedback", "delay_mix"].includes(key)) {
      return `${Math.round(Number(val) * 100)}%`;
    }
    return String(val);
  }

  function syncControlsFromParams() {
    if (!state.params) return;
    document.querySelectorAll("[data-param]").forEach((el) => {
      const key = el.dataset.param;
      const val = state.params[key];
      if (el.type === "checkbox") {
        el.checked = Boolean(val);
      } else {
        el.value = String(val);
      }
      const badge = document.getElementById(`val_${key}`);
      if (badge) badge.textContent = formatParamValue(key, val);
    });
  }

  function readControlValue(el) {
    if (el.type === "checkbox") return el.checked;
    if (el.tagName === "SELECT") return el.value;
    const key = el.dataset.param;
    return key === "bitcrush_bits" ? parseInt(el.value, 10) : parseFloat(el.value);
  }

  // ------------------------------------------------------------------
  // Web Audio Playback & Instant Sample-Accurate A/B Switcher
  // ------------------------------------------------------------------
  function ensureAudioCtx() {
    if (!state.audio.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      state.audio.ctx = new Ctx();
    }
    if (state.audio.ctx.state === "suspended") {
      state.audio.ctx.resume();
    }
    return state.audio.ctx;
  }

  async function fetchAndDecodeBuffer(url) {
    const ctx = ensureAudioCtx();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch audio (${res.status})`);
    const buf = await res.arrayBuffer();
    return ctx.decodeAudioData(buf);
  }

  function currentBuffer() {
    if (state.abChannel === "A") return state.audio.bufferA;
    return state.audio.bufferB || state.audio.bufferA;
  }

  function getPlayheadSec() {
    const buf = currentBuffer();
    if (!buf) return 0;
    if (!state.audio.isPlaying || !state.audio.ctx) {
      return Math.min(state.audio.offsetSec, buf.duration);
    }
    const elapsed = state.audio.ctx.currentTime - state.audio.startedAt;
    return Math.min(state.audio.offsetSec + elapsed, buf.duration);
  }

  function stopSourceOnly() {
    if (state.audio.source) {
      state.audio.source.onended = null;
      try {
        state.audio.source.stop();
      } catch (_) {}
      state.audio.source.disconnect();
      state.audio.source = null;
    }
  }

  function startPlaybackAt(offsetSec) {
    const buf = currentBuffer();
    if (!buf) return;
    const ctx = ensureAudioCtx();
    stopSourceOnly();

    const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, buf.duration - 0.01)));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => {
      if (state.audio.source === src && state.audio.isPlaying) {
        state.audio.isPlaying = false;
        state.audio.offsetSec = 0;
        state.audio.source = null;
        updateTransportUI();
        drawWaveform();
      }
    };
    state.audio.source = src;
    state.audio.offsetSec = safeOffset;
    state.audio.startedAt = ctx.currentTime;
    state.audio.isPlaying = true;
    src.start(0, safeOffset);
    updateTransportUI();
    startRafLoop();
  }

  function pausePlayback() {
    if (!state.audio.isPlaying) return;
    state.audio.offsetSec = getPlayheadSec();
    stopSourceOnly();
    state.audio.isPlaying = false;
    updateTransportUI();
    drawWaveform();
  }

  function stopPlayback() {
    stopSourceOnly();
    state.audio.isPlaying = false;
    state.audio.offsetSec = 0;
    updateTransportUI();
    drawWaveform();
  }

  function switchAB(channel) {
    if (state.abChannel === channel) return;
    const wasPlaying = state.audio.isPlaying;
    const oldBuf = currentBuffer();
    const pos = getPlayheadSec();
    const ratio = oldBuf && oldBuf.duration > 0 ? pos / oldBuf.duration : 0;

    state.abChannel = channel;
    const newBuf = currentBuffer();
    let targetPos = pos;
    if (oldBuf && newBuf && Math.abs(oldBuf.duration - newBuf.duration) > 0.25) {
      targetPos = ratio * newBuf.duration;
    } else if (newBuf) {
      targetPos = Math.min(pos, Math.max(0, newBuf.duration - 0.01));
    }

    if (wasPlaying && newBuf) {
      startPlaybackAt(targetPos);
    } else {
      state.audio.offsetSec = targetPos;
      updateTransportUI();
      drawWaveform();
    }
  }

  function startRafLoop() {
    cancelAnimationFrame(state.audio.rafId);
    const tick = () => {
      if (!state.audio.isPlaying) return;
      updateTimeReadout();
      drawWaveform();
      state.audio.rafId = requestAnimationFrame(tick);
    };
    state.audio.rafId = requestAnimationFrame(tick);
  }

  function updateTimeReadout() {
    const buf = currentBuffer();
    const total = buf ? buf.duration : 0;
    const cur = getPlayheadSec();
    els.timeReadout.textContent = `${fmtTime(cur)} / ${fmtTime(total)}`;
  }

  function updateTransportUI() {
    const hasA = Boolean(state.audio.bufferA);
    const hasB = Boolean(state.audio.bufferB);
    els.playPauseBtn.disabled = !(hasA || hasB);
    els.stopBtn.disabled = !(hasA || hasB);
    els.playPauseBtn.textContent = state.audio.isPlaying ? "Pause" : "Play";

    els.abBtnA.disabled = !hasA;
    els.abBtnB.disabled = !hasB;
    els.abBtnA.classList.toggle("active", state.abChannel === "A");
    els.abBtnB.classList.toggle("active", state.abChannel === "B");
    updateTimeReadout();
  }

  // ------------------------------------------------------------------
  // Waveform Canvas Drawing (High-Readability Light Theme)
  // ------------------------------------------------------------------
  function drawWaveform() {
    const canvas = els.waveformCanvas;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle horizontal centerline & grid
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const drawSeries = (peaks, color, alpha) => {
      if (!peaks || peaks.length === 0) return;
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      const barW = w / peaks.length;
      const mid = h / 2;
      for (let i = 0; i < peaks.length; i++) {
        const amp = Math.max(0.015, peaks[i]) * (h * 0.44);
        ctx.fillRect(i * barW, mid - amp, Math.max(1, barW - 0.6), amp * 2);
      }
      ctx.restore();
    };

    const showB = state.processedPeaks.length > 0;
    drawSeries(state.rawPeaks, "#94a3b8", state.abChannel === "A" || !showB ? 0.9 : 0.42);
    if (showB) {
      drawSeries(state.processedPeaks, "#1d4ed8", state.abChannel === "B" ? 0.85 : 0.25);
    }

    const buf = currentBuffer();
    if (buf && buf.duration > 0) {
      const progress = Math.max(0, Math.min(1, getPlayheadSec() / buf.duration));
      const x = progress * w;
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }

  // ------------------------------------------------------------------
  // Rendering & API Actions
  // ------------------------------------------------------------------
  function setRenderStatus(text, kind) {
    els.renderStatusBadge.textContent = text;
    els.renderStatusBadge.className = `status-pill ${kind}`;
  }

  async function refreshHealth() {
    try {
      const h = await apiJson("/api/health");
      if (h.ffmpeg_available && h.rubberband_available) {
        els.healthBadge.textContent = "DSP Ready (FFmpeg + Rubberband)";
        els.healthBadge.className = "status-pill status-ok";
      } else {
        els.healthBadge.textContent = "FFmpeg / Rubberband missing";
        els.healthBadge.className = "status-pill status-error";
      }
    } catch (err) {
      els.healthBadge.textContent = "API Offline";
      els.healthBadge.className = "status-pill status-error";
    }
  }

  async function refreshClips() {
    state.clips = await apiJson("/api/audio");
    els.clipCount.textContent = String(state.clips.length);
    if (state.clips.length === 0) {
      els.clipList.innerHTML = '<p class="empty-state">No audio files uploaded yet.</p>';
      return;
    }

    els.clipList.innerHTML = "";
    for (const clip of state.clips) {
      const row = document.createElement("div");
      row.className = `list-item${clip.id === state.activeClipId ? " active" : ""}`;
      row.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title" title="${escapeHtml(clip.filename)}">${escapeHtml(clip.filename)}</div>
          <div class="list-item-meta">${clip.duration_sec.toFixed(1)}s · ${clip.sample_rate} Hz · ${clip.channels}ch</div>
        </div>
        <button type="button" class="btn-icon-del" title="Delete clip">✕</button>
      `;
      row.querySelector(".list-item-main").addEventListener("click", () => selectClip(clip.id));
      row.querySelector(".btn-icon-del").addEventListener("click", async (e) => {
        e.stopPropagation();
        await deleteClip(clip.id);
      });
      els.clipList.appendChild(row);
    }
  }

  async function refreshPresets() {
    state.presets = await apiJson("/api/presets");
    renderPresets();
    updatePresetActionBar();
  }

  function renderPresets() {
    const filtered = state.presets.filter(
      (p) => state.activeCategory === "all" || p.category === state.activeCategory
    );
    if (filtered.length === 0) {
      els.presetGrid.innerHTML = '<p class="empty-state">No presets in this category yet.</p>';
      return;
    }

    els.presetGrid.innerHTML = "";
    for (const p of filtered) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `preset-card${p.id === state.activePresetId ? " active" : ""}`;
      card.innerHTML = `
        <div class="preset-card-top">
          <span class="preset-name">${escapeHtml(p.name)}</span>
          <span class="preset-badge${p.is_builtin ? "" : " preset-badge-custom"}">
            ${p.is_builtin ? escapeHtml(p.category) : "Custom"}
          </span>
        </div>
        <span class="preset-desc">${escapeHtml(p.description || "Custom DSP preset")}</span>
      `;
      card.addEventListener("click", () => applyPreset(p));
      els.presetGrid.appendChild(card);
    }
  }

  function updatePresetActionBar() {
    const active = state.presets.find((p) => p.id === state.activePresetId) || null;
    els.duplicatePresetBtn.disabled = !active;
    if (active) {
      els.activePresetBadge.textContent = active.name;
    } else {
      els.activePresetBadge.textContent = "Custom Tweaks";
    }

    if (active && !active.is_builtin) {
      els.customPresetBar.hidden = false;
      els.customPresetLabel.textContent = `Editing custom preset: ${active.name}`;
    } else {
      els.customPresetBar.hidden = true;
    }
  }

  async function refreshRenderHistory() {
    if (!state.activeClipId) {
      state.renders = [];
      els.renderCount.textContent = "0";
      els.renderHistoryList.innerHTML = '<p class="empty-state">Select a clip to view its deterministic renders.</p>';
      return;
    }

    state.renders = await apiJson(`/api/audio/${state.activeClipId}/renders`);
    els.renderCount.textContent = String(state.renders.length);
    if (state.renders.length === 0) {
      els.renderHistoryList.innerHTML = '<p class="empty-state">No renders generated for this clip yet.</p>';
      return;
    }

    els.renderHistoryList.innerHTML = "";
    for (const r of state.renders) {
      const row = document.createElement("div");
      row.className = `list-item${state.activeRender && state.activeRender.id === r.id ? " active" : ""}`;
      const title = r.preset_name || "Custom DSP";
      row.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(title)}</div>
          <div class="list-item-meta">${r.duration_sec.toFixed(1)}s · ${r.params_hash.slice(0, 8)}</div>
        </div>
        <button type="button" class="btn-icon-del" title="Delete render">✕</button>
      `;
      row.querySelector(".list-item-main").addEventListener("click", () => loadExistingRender(r));
      row.querySelector(".btn-icon-del").addEventListener("click", async (e) => {
        e.stopPropagation();
        await apiJson(`/api/renders/${r.id}`, { method: "DELETE" });
        if (state.activeRender && state.activeRender.id === r.id) {
          state.activeRender = null;
          state.processedPeaks = [];
          state.audio.bufferB = null;
          updateDownloadLinks();
          updateTransportUI();
          drawWaveform();
        }
        await refreshRenderHistory();
        showToast("Render deleted.");
      });
      els.renderHistoryList.appendChild(row);
    }
  }

  function updateDownloadLinks() {
    if (state.activeClipId) {
      els.downloadRawBtn.href = `/api/audio/${state.activeClipId}/file?download=1`;
      els.downloadRawBtn.classList.remove("disabled-link");
      els.downloadRawBtn.setAttribute("aria-disabled", "false");
    } else {
      els.downloadRawBtn.href = "#";
      els.downloadRawBtn.classList.add("disabled-link");
      els.downloadRawBtn.setAttribute("aria-disabled", "true");
    }

    if (state.activeRender) {
      els.downloadWavBtn.href = state.activeRender.download_url;
      els.downloadWavBtn.classList.remove("disabled-link");
      els.downloadWavBtn.setAttribute("aria-disabled", "false");
    } else {
      els.downloadWavBtn.href = "#";
      els.downloadWavBtn.classList.add("disabled-link");
      els.downloadWavBtn.setAttribute("aria-disabled", "true");
    }
  }

  async function selectClip(clipId) {
    stopPlayback();
    state.activeClipId = clipId;
    state.activeRender = null;
    state.processedPeaks = [];
    state.audio.bufferA = null;
    state.audio.bufferB = null;

    const clip = state.clips.find((c) => c.id === clipId);
    if (!clip) return;

    els.activeClipTitle.textContent = clip.filename;
    els.activeClipMeta.textContent = `${clip.duration_sec.toFixed(2)}s · ${clip.sample_rate} Hz · ${clip.channels}ch · ${clip.original_format.toUpperCase()}`;
    els.applyDspBtn.disabled = false;

    await refreshClips();
    const [wf] = await Promise.all([
      apiJson(clip.waveform_url),
      refreshRenderHistory(),
    ]);
    state.rawPeaks = wf.peaks;
    drawWaveform();

    try {
      state.audio.bufferA = await fetchAndDecodeBuffer(clip.file_url);
    } catch (err) {
      showToast(`Audio load warning: ${err.message}`);
    }
    updateDownloadLinks();
    updateTransportUI();
    await triggerProcess();
  }

  async function deleteClip(clipId) {
    await apiJson(`/api/audio/${clipId}`, { method: "DELETE" });
    if (state.activeClipId === clipId) {
      stopPlayback();
      state.activeClipId = null;
      state.activeRender = null;
      state.rawPeaks = [];
      state.processedPeaks = [];
      state.audio.bufferA = null;
      state.audio.bufferB = null;
      els.activeClipTitle.textContent = "No clip selected";
      els.activeClipMeta.textContent = "Upload or select an audio file on the left to begin shaping.";
      els.applyDspBtn.disabled = true;
      updateDownloadLinks();
      updateTransportUI();
      drawWaveform();
    }
    await refreshClips();
    await refreshRenderHistory();
    showToast("Audio clip deleted.");
  }

  async function loadExistingRender(render) {
    const wasPlaying = state.audio.isPlaying;
    const pos = getPlayheadSec();
    state.activeRender = render;
    state.activePresetId = render.preset_id;
    state.params = structuredClone(render.params);
    syncControlsFromParams();
    renderPresets();
    updatePresetActionBar();

    const wf = await apiJson(render.waveform_url);
    state.processedPeaks = wf.peaks;
    state.audio.bufferB = await fetchAndDecodeBuffer(render.file_url);
    state.abChannel = "B";
    updateDownloadLinks();
    updateTransportUI();
    drawWaveform();
    await refreshRenderHistory();
    setRenderStatus("Loaded from history", "status-ok");
    if (wasPlaying) startPlaybackAt(pos);
  }

  async function applyPreset(preset) {
    state.activePresetId = preset.id;
    state.params = structuredClone(preset.params);
    state.abChannel = "B";
    syncControlsFromParams();
    renderPresets();
    updatePresetActionBar();
    updateTransportUI();
    if (state.activeClipId) {
      await triggerProcess();
    }
  }

  async function triggerProcess() {
    if (!state.activeClipId || !state.params) return;

    if (state.renderAbort) {
      state.renderAbort.abort();
    }
    const controller = new AbortController();
    state.renderAbort = controller;
    setRenderStatus("Rendering...", "status-busy");

    try {
      const render = await apiJson(`/api/audio/${state.activeClipId}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          preset_id: state.activePresetId,
          params: state.params,
        }),
      });

      const [wf, bufB] = await Promise.all([
        apiJson(render.waveform_url),
        fetchAndDecodeBuffer(render.file_url),
      ]);
      if (controller.signal.aborted) return;

      const wasPlayingB = state.audio.isPlaying && state.abChannel === "B";
      const pos = getPlayheadSec();
      state.activeRender = render;
      state.processedPeaks = wf.peaks;
      state.audio.bufferB = bufB;

      updateDownloadLinks();
      updateTransportUI();
      drawWaveform();
      await refreshRenderHistory();

      setRenderStatus(
        render.cached ? "Ready (cached · bit-identical)" : `Rendered in ${render.render_ms} ms`,
        "status-ok"
      );
      if (wasPlayingB) startPlaybackAt(pos);
    } catch (err) {
      if (err.name === "AbortError") return;
      setRenderStatus("Render failed", "status-error");
      showToast(err.message);
    }
  }

  function scheduleProcess() {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = setTimeout(() => {
      triggerProcess();
    }, 150);
  }

  // ------------------------------------------------------------------
  // File Upload Handlers
  // ------------------------------------------------------------------
  async function handleFileUpload(file) {
    if (!file) return;
    els.uploadStatus.hidden = false;
    els.uploadStatus.textContent = `Uploading "${file.name}"...`;

    const formData = new FormData();
    formData.append("file", file);

    try {
      const clip = await apiJson("/api/audio", {
        method: "POST",
        body: formData,
      });
      els.uploadStatus.hidden = true;
      await refreshClips();
      await selectClip(clip.id);
      showToast(`Uploaded ${clip.filename}`);
    } catch (err) {
      els.uploadStatus.textContent = `Upload failed: ${err.message}`;
      showToast(err.message);
    } finally {
      els.fileInput.value = "";
    }
  }

  // ------------------------------------------------------------------
  // Preset Modals & CRUD
  // ------------------------------------------------------------------
  function openPresetModal(mode) {
    state.modalMode = mode;
    els.presetFormError.hidden = true;
    const active = state.presets.find((p) => p.id === state.activePresetId);
    if (mode === "edit" && active && !active.is_builtin) {
      els.presetModalTitle.textContent = "Rename / Edit Custom Preset";
      els.presetNameInput.value = active.name;
      els.presetDescInput.value = active.description || "";
    } else {
      els.presetModalTitle.textContent = "Save Custom Preset";
      els.presetNameInput.value = "";
      els.presetDescInput.value = "";
    }
    els.presetModal.showModal();
    els.presetNameInput.focus();
  }

  function escapeHtml(text) {
    return String(text)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function bindEvents() {
    els.browseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      els.fileInput.click();
    });
    els.dropZone.addEventListener("click", () => els.fileInput.click());
    els.dropZone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.fileInput.click();
      }
    });
    els.fileInput.addEventListener("change", (e) => handleFileUpload(e.target.files[0]));

    els.dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      els.dropZone.classList.add("dragover");
    });
    els.dropZone.addEventListener("dragleave", () => els.dropZone.classList.remove("dragover"));
    els.dropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      els.dropZone.classList.remove("dragover");
      if (e.dataTransfer.files.length > 0) {
        handleFileUpload(e.dataTransfer.files[0]);
      }
    });

    els.playPauseBtn.addEventListener("click", () => {
      if (state.audio.isPlaying) pausePlayback();
      else startPlaybackAt(state.audio.offsetSec);
    });
    els.stopBtn.addEventListener("click", stopPlayback);
    els.abBtnA.addEventListener("click", () => switchAB("A"));
    els.abBtnB.addEventListener("click", () => switchAB("B"));

    els.waveformCanvas.addEventListener("click", (e) => {
      const buf = currentBuffer();
      if (!buf || buf.duration <= 0) return;
      const rect = els.waveformCanvas.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const target = ratio * buf.duration;
      if (state.audio.isPlaying) startPlaybackAt(target);
      else {
        state.audio.offsetSec = target;
        updateTimeReadout();
        drawWaveform();
      }
    });

    // Category tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.activeCategory = btn.dataset.category;
        renderPresets();
      });
    });

    // DSP Controls
    document.querySelectorAll("[data-param]").forEach((el) => {
      const key = el.dataset.param;
      el.addEventListener("input", () => {
        if (!state.params) return;
        const val = readControlValue(el);
        state.params[key] = val;
        // Enforce bandpass crossover safety in UI
        if (key === "bandpass_low_hz" && state.params.bandpass_low_hz >= state.params.bandpass_high_hz) {
          state.params.bandpass_high_hz = Math.min(20000, state.params.bandpass_low_hz + 100);
          syncControlsFromParams();
        } else if (key === "bandpass_high_hz" && state.params.bandpass_high_hz <= state.params.bandpass_low_hz) {
          state.params.bandpass_low_hz = Math.max(20, state.params.bandpass_high_hz - 100);
          syncControlsFromParams();
        }
        const badge = document.getElementById(`val_${key}`);
        if (badge) badge.textContent = formatParamValue(key, val);

        // Detach built-in preset highlight when manually modified
        const active = state.presets.find((p) => p.id === state.activePresetId);
        if (active && active.is_builtin) {
          state.activePresetId = null;
          renderPresets();
          updatePresetActionBar();
        }
      });

      el.addEventListener("change", () => {
        if (!state.params) return;
        state.params[key] = readControlValue(el);
        scheduleProcess();
      });
    });

    els.applyDspBtn.addEventListener("click", triggerProcess);

    els.resetNeutralBtn.addEventListener("click", () => {
      state.activePresetId = null;
      state.params = structuredClone(state.defaults);
      syncControlsFromParams();
      renderPresets();
      updatePresetActionBar();
      triggerProcess();
    });

    els.saveNewPresetBtn.addEventListener("click", () => openPresetModal("create"));
    els.renamePresetBtn.addEventListener("click", () => openPresetModal("edit"));
    els.presetModalCancel.addEventListener("click", () => els.presetModal.close());

    els.duplicatePresetBtn.addEventListener("click", async () => {
      if (!state.activePresetId) return;
      try {
        const cloned = await apiJson(`/api/presets/${state.activePresetId}/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        state.activePresetId = cloned.id;
        await refreshPresets();
        showToast(`Duplicated as "${cloned.name}"`);
      } catch (err) {
        showToast(err.message);
      }
    });

    els.updatePresetBtn.addEventListener("click", async () => {
      const active = state.presets.find((p) => p.id === state.activePresetId);
      if (!active || active.is_builtin) return;
      try {
        await apiJson(`/api/presets/${active.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ params: state.params }),
        });
        await refreshPresets();
        showToast(`Updated "${active.name}"`);
      } catch (err) {
        showToast(err.message);
      }
    });

    els.deletePresetBtn.addEventListener("click", async () => {
      const active = state.presets.find((p) => p.id === state.activePresetId);
      if (!active || active.is_builtin) return;
      try {
        await apiJson(`/api/presets/${active.id}`, { method: "DELETE" });
        state.activePresetId = null;
        await refreshPresets();
        showToast(`Deleted "${active.name}"`);
      } catch (err) {
        showToast(err.message);
      }
    });

    els.presetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      els.presetFormError.hidden = true;
      const name = els.presetNameInput.value.trim();
      const description = els.presetDescInput.value.trim();
      try {
        if (state.modalMode === "edit" && state.activePresetId) {
          await apiJson(`/api/presets/${state.activePresetId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, description, params: state.params }),
          });
          showToast(`Saved changes to "${name}"`);
        } else {
          const created = await apiJson("/api/presets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, category: "custom", description, params: state.params }),
          });
          state.activePresetId = created.id;
          showToast(`Saved preset "${created.name}"`);
        }
        els.presetModal.close();
        await refreshPresets();
      } catch (err) {
        els.presetFormError.textContent = err.message;
        els.presetFormError.hidden = false;
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.code !== "Space") return;
      const tag = document.activeElement?.tagName;
      if (["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(tag)) return;
      if (els.presetModal.open || els.playPauseBtn.disabled) return;
      e.preventDefault();
      els.playPauseBtn.click();
    });
  }

  async function init() {
    bindEvents();
    const schemaInfo = await apiJson("/api/schema");
    state.defaults = schemaInfo.defaults;
    state.params = structuredClone(schemaInfo.defaults);
    syncControlsFromParams();

    await Promise.all([refreshHealth(), refreshPresets(), refreshClips()]);
    if (state.clips.length > 0) {
      await selectClip(state.clips[0].id);
    } else {
      drawWaveform();
      updateTransportUI();
    }
  }

  init().catch((err) => {
    setRenderStatus("Init failed", "status-error");
    showToast(err.message);
  });
})();
