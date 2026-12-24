/**
 * CodecLab - Audio Lab UI Controller
 * Menghubungkan input audio, AudioCodec, pemutar A/B (Web Audio + WAV Blob fallback),
 * ekspor .claba/WAV, dan renderer Spectrogram vs Pseudo-Hologram.
 */
(() => {
  function findButtonByIdOrText(ids, textRegex, scope = document) {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) return el;
    }
    const buttons = [...scope.querySelectorAll("button")];
    return buttons.find((b) => textRegex.test((b.textContent || "").trim())) || null;
  }

  const origCanvas =
    document.getElementById("origHoloCanvas") ||
    document.getElementById("audioOrigCanvas");
  const reconCanvas =
    document.getElementById("reconHoloCanvas") ||
    document.getElementById("audioReconCanvas");

  const audioScope =
    (origCanvas && origCanvas.closest("section, .card, .panel, .audio-lab, div")) ||
    document;

  const els = {
    fileInput:
      document.getElementById("audioFileInput") ||
      document.getElementById("audioInput") ||
      document.getElementById("uploadAudio") ||
      audioScope.querySelector('input[type="file"][accept*="audio"]') ||
      document.querySelector('input[type="file"][accept*="audio"]'),
    qualitySlider:
      document.getElementById("audioQuality") ||
      document.getElementById("audioQSlider") ||
      document.getElementById("qAudioSlider") ||
      audioScope.querySelector('input[type="range"]') ||
      document.querySelector('input[type="range"]'),
    qualityLabel:
      document.getElementById("audioQualityValue") ||
      document.getElementById("audioQValue") ||
      document.getElementById("qAudioValue"),
    diagramMode:
      document.getElementById("audioDiagramMode") ||
      document.getElementById("holoModeSelect") ||
      document.getElementById("audioModeSelect") ||
      audioScope.querySelector("select") ||
      document.querySelector("select"),
    playOrig: findButtonByIdOrText(
      ["btnPlayAudioOrig", "playAudioOrig", "btnPlayOrig", "playOrigBtn", "audioPlayOrig"],
      /^play\s*asli$/i,
      audioScope
    ),
    playRecon: findButtonByIdOrText(
      ["btnPlayAudioRecon", "playAudioRecon", "btnPlayRecon", "playReconBtn", "audioPlayRecon"],
      /^play\s*terkompresi$/i,
      audioScope
    ),
    stopAudio: findButtonByIdOrText(
      ["btnStopAudio", "stopAudio", "btnStopAudioLab", "audioStopBtn"],
      /^stop$/i,
      audioScope
    ),
    downloadClaba: findButtonByIdOrText(
      ["btnDownloadClaba", "downloadClaba", "btnSaveClaba", "audioDownloadClaba"],
      /unduh\s*\.?claba/i,
      audioScope
    ),
    downloadWav: findButtonByIdOrText(
      ["btnDownloadAudioWav", "downloadAudioWav", "btnDownloadReconWav", "audioDownloadWav"],
      /unduh\s*wav/i,
      audioScope
    ),
    openClaba: findButtonByIdOrText(
      ["btnOpenClaba", "openClaba"],
      /buka\s*\.?claba/i,
      audioScope
    ),
    openClabaInput:
      document.getElementById("openClabaInput") ||
      document.getElementById("clabaFileInput"),
    origCanvas,
    reconCanvas,
    snrVal: document.getElementById("audioSnr"),
    ratioVal: document.getElementById("audioRatio"),
    sizeVal: document.getElementById("audioSize"),
    gateVal: document.getElementById("audioGate"),
    logBox: document.getElementById("audioLog"),
  };

  const state = {
    sampleRate: 16000,
    durationSec: 0,
    origSamples: null,
    reconSamples: null,
    origFrames: null,
    reconFrames: null,
    gatedFlags: [],
    clabaBytes: null,
    fileName: "audio",
    audioCtx: null,
    activeSource: null,
    fallbackAudio: null,
    fallbackUrl: null,
  };

  function log(msg) {
    if (!els.logBox) return;
    const now = new Date().toTimeString().slice(0, 8);
    els.logBox.textContent += `\n[${now}] ${msg}`;
    els.logBox.scrollTop = els.logBox.scrollHeight;
  }

  function setButtonDisabled(btn, disabled) {
    if (!btn) return;
    btn.disabled = Boolean(disabled);
    if (disabled) {
      btn.setAttribute("disabled", "");
    } else {
      btn.removeAttribute("disabled");
    }
  }

  function setControlsEnabled(hasData) {
    const canPlayOrig = Boolean(hasData && state.origSamples && state.origSamples.length);
    const canPlayRecon = Boolean(hasData && state.reconSamples && state.reconSamples.length);
    const clabaLen = state.clabaBytes ? (state.clabaBytes.byteLength || state.clabaBytes.length || 0) : 0;
    const canDownloadClaba = Boolean(hasData && clabaLen > 0);

    setButtonDisabled(els.playOrig, !canPlayOrig);
    setButtonDisabled(els.playRecon, !canPlayRecon);
    setButtonDisabled(els.stopAudio, !(canPlayOrig || canPlayRecon));
    setButtonDisabled(els.downloadWav, !canPlayRecon);
    setButtonDisabled(els.downloadClaba, !canDownloadClaba);
  }

  function stopPlayback() {
    try {
      if (state.activeSource) {
        state.activeSource.onended = null;
        state.activeSource.stop();
        state.activeSource.disconnect();
        state.activeSource = null;
      }
    } catch (_) {}

    if (state.fallbackAudio) {
      try {
        state.fallbackAudio.pause();
        state.fallbackAudio.currentTime = 0;
      } catch (_) {}
      state.fallbackAudio = null;
    }

    if (state.fallbackUrl) {
      URL.revokeObjectURL(state.fallbackUrl);
      state.fallbackUrl = null;
    }
  }

  function toFloat32(samples) {
    if (!samples) return null;
    if (samples instanceof Float32Array) return samples;
    return Float32Array.from(samples);
  }

  function exportWavBlob(samples, sampleRate) {
    const data = toFloat32(samples) || new Float32Array(0);
    const len = data.length;
    const buffer = new ArrayBuffer(44 + len * 2);
    const view = new DataView(buffer);
    const writeStr = (off, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + len * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, len * 2, true);

    let offset = 44;
    for (let i = 0; i < len; i++) {
      const s = Math.max(-1, Math.min(1, Number.isFinite(data[i]) ? data[i] : 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  async function playWithFallbackElement(samples, sr, label) {
    const blob = exportWavBlob(samples, sr);
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    state.fallbackAudio = audio;
    state.fallbackUrl = url;

    audio.onended = () => {
      if (state.fallbackAudio === audio) {
        stopPlayback();
        log(`Selesai memutar ${label}.`);
      }
    };

    await audio.play();
    log(`Memutar audio ${label} (mode WAV fallback).`);
  }

  async function playSamples(rawSamples, label) {
    const samples = toFloat32(rawSamples);
    if (!samples || !samples.length) {
      log(`Data audio ${label} belum tersedia.`);
      return;
    }

    stopPlayback();
    const sr = Number(state.sampleRate) || 16000;
    const dur = samples.length / sr;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        await playWithFallbackElement(samples, sr, label);
        return;
      }

      if (!state.audioCtx || state.audioCtx.state === "closed") {
        state.audioCtx = new AudioCtx();
      }
      if (state.audioCtx.state === "suspended") {
        await state.audioCtx.resume();
      }

      const buf = state.audioCtx.createBuffer(1, samples.length, sr);
      if (typeof buf.copyToChannel === "function") {
        buf.copyToChannel(samples, 0);
      } else {
        buf.getChannelData(0).set(samples);
      }

      const src = state.audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(state.audioCtx.destination);
      src.onended = () => {
        if (state.activeSource === src) {
          state.activeSource = null;
          log(`Selesai memutar ${label}.`);
        }
      };

      src.start(0);
      state.activeSource = src;
      log(`Memutar audio ${label} (${dur.toFixed(1)}s).`);
    } catch (err) {
      console.warn("Web Audio playback fallback:", err);
      try {
        await playWithFallbackElement(samples, sr, label);
      } catch (err2) {
        console.error(err2);
        log(`Gagal memutar audio ${label}: ${err2.message || err2}`);
      }
    }
  }

  function resolveCodec() {
    return window.AudioCodec || window.ClabaAudio || window.AudioLabCodec || null;
  }

  function getDiagramMode() {
    const val = (els.diagramMode && els.diagramMode.value ? els.diagramMode.value : "").toLowerCase();
    return val.includes("spec") ? "spectrogram" : "hologram";
  }

  function updateMetrics(res, q) {
    if (els.snrVal && Number.isFinite(res.snrDb)) {
      els.snrVal.textContent = `${res.snrDb.toFixed(2)} dB`;
    }
    if (els.ratioVal) {
      if (Number.isFinite(res.ratio)) {
        els.ratioVal.textContent = `${res.ratio.toFixed(2)} : 1`;
      } else if (state.origSamples && state.clabaBytes) {
        const bytes = state.clabaBytes.byteLength || state.clabaBytes.length || 1;
        const r = (state.origSamples.length * 2) / bytes;
        els.ratioVal.textContent = `${r.toFixed(2)} : 1`;
      }
    }
    if (els.sizeVal && state.clabaBytes) {
      const bytes = state.clabaBytes.byteLength || state.clabaBytes.length || 0;
      els.sizeVal.textContent = `${bytes.toLocaleString("id-ID")} B`;
    }
    if (els.gateVal) {
      const total = Number.isFinite(res.totalFrames) ? res.totalFrames : state.gatedFlags.length;
      const gated = Number.isFinite(res.gatedFrames)
        ? res.gatedFrames
        : state.gatedFlags.filter(Boolean).length;
      if (total > 0) els.gateVal.textContent = `${gated} / ${total} frame`;
    }
    if (res.checksum !== undefined && q !== undefined) {
      const hex = Number(res.checksum).toString(16).toUpperCase().padStart(8, "0");
      log(`Q=${q} | SNR=${Number(res.snrDb || 0).toFixed(2)} dB | Checksum=0x${hex}`);
    }
  }

  function renderVisuals() {
    const holo = window.AudioHologram;
    if (!holo || typeof holo.render !== "function") return;

    const mode = getDiagramMode();

    holo.render(els.origCanvas, state.origFrames || [], {
      mode,
      variant: "orig",
      durationSec: state.durationSec,
      sampleRate: state.sampleRate,
      gatedFlags: state.gatedFlags,
    });

    holo.render(els.reconCanvas, state.reconFrames || [], {
      mode,
      variant: "recon",
      refFrames: state.origFrames || [],
      durationSec: state.durationSec,
      sampleRate: state.sampleRate,
      gatedFlags: state.gatedFlags,
    });
  }

  function applyCompressResult(res, q) {
    state.reconSamples = toFloat32(res.reconSamples) || state.origSamples;
    state.clabaBytes = res.clabaBytes || null;
    state.gatedFlags = res.gatedFlags || [];
    state.reconFrames = res.reconFrames || [];
    updateMetrics(res, q);
    setControlsEnabled(true);
    renderVisuals();
  }

  async function processFile(file) {
    if (!file) return;
    const codec = resolveCodec();
    if (!codec || typeof codec.compress !== "function") {
      log("Gagal memproses audio: Modul AudioCodec belum termuat.");
      return;
    }

    stopPlayback();

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const tempCtx = new AudioCtx();
      const arrBuf = await file.arrayBuffer();
      const decoded = await tempCtx.decodeAudioData(arrBuf.slice(0));
      if (typeof tempCtx.close === "function") await tempCtx.close();

      state.sampleRate = 16000;
      const rawCh = decoded.getChannelData(0);
      const ratio = decoded.sampleRate / state.sampleRate;
      const targetLen = Math.max(1, Math.floor(rawCh.length / ratio));
      const mono = new Float32Array(targetLen);
      for (let i = 0; i < targetLen; i++) {
        mono[i] = rawCh[Math.min(rawCh.length - 1, Math.floor(i * ratio))];
      }

      state.fileName = file.name.replace(/\.[^.]+$/, "");
      state.origSamples = mono;
      state.durationSec = mono.length / state.sampleRate;
      state.origFrames =
        typeof codec.computeSpectralFrames === "function"
          ? codec.computeSpectralFrames(mono, state.sampleRate)
          : [];

      const q = els.qualitySlider ? Number(els.qualitySlider.value) : 50;
      const res = codec.compress(mono, state.sampleRate, q);
      if (res.origFrames && res.origFrames.length) state.origFrames = res.origFrames;

      applyCompressResult(res, q);
      log(`Selesai memproses "${file.name}" pada Q=${q}.`);
    } catch (err) {
      console.error(err);
      log(`Gagal memproses audio: ${err.message || err}`);
    }
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (els.qualitySlider) {
    if (els.qualityLabel) els.qualityLabel.textContent = els.qualitySlider.value;
    els.qualitySlider.addEventListener("input", () => {
      if (els.qualityLabel) els.qualityLabel.textContent = els.qualitySlider.value;
    });
    els.qualitySlider.addEventListener("change", () => {
      const codec = resolveCodec();
      if (!state.origSamples || !codec) return;
      const q = Number(els.qualitySlider.value);
      const res = codec.compress(state.origSamples, state.sampleRate, q);
      applyCompressResult(res, q);
      log(`Rekalkulasi Q=${q}.`);
    });
  }

  if (els.diagramMode) {
    els.diagramMode.addEventListener("change", () => {
      renderVisuals();
      log(
        getDiagramMode() === "spectrogram"
          ? "Mode diagram: Spectrogram (skala dB & harmonik)."
          : "Mode diagram: Pseudo-Hologram (Silence Gate & Δ energi)."
      );
    });
  }

  if (els.fileInput) {
    els.fileInput.addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) void processFile(f);
    });
  }

  if (els.playOrig) {
    els.playOrig.addEventListener("click", () => {
      void playSamples(state.origSamples, "ASLI");
    });
  }
  if (els.playRecon) {
    els.playRecon.addEventListener("click", () => {
      void playSamples(state.reconSamples, "TERKOMPRESI");
    });
  }
  if (els.stopAudio) {
    els.stopAudio.addEventListener("click", () => {
      stopPlayback();
      log("Pemutaran audio dihentikan.");
    });
  }

  if (els.downloadWav) {
    els.downloadWav.addEventListener("click", () => {
      if (!state.reconSamples) return;
      triggerDownload(exportWavBlob(state.reconSamples, state.sampleRate), `${state.fileName}_recon.wav`);
    });
  }

  if (els.downloadClaba) {
    els.downloadClaba.addEventListener("click", () => {
      if (!state.clabaBytes) return;
      triggerDownload(new Blob([state.clabaBytes], { type: "application/octet-stream" }), `${state.fileName}.claba`);
    });
  }

  if (els.openClaba && els.openClabaInput) {
    els.openClaba.addEventListener("click", () => els.openClabaInput.click());
    els.openClabaInput.addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      const codec = resolveCodec();
      if (!f || !codec || typeof codec.decodeClaba !== "function") return;
      stopPlayback();
      const bytes = new Uint8Array(await f.arrayBuffer());
      const res = codec.decodeClaba(bytes);
      state.sampleRate = res.sampleRate || 16000;
      state.origSamples = null;
      state.origFrames = null;
      state.reconSamples = toFloat32(res.reconSamples);
      state.durationSec = state.reconSamples ? state.reconSamples.length / state.sampleRate : 0;
      state.gatedFlags = res.gatedFlags || [];
      state.reconFrames = res.reconFrames || [];
      state.clabaBytes = bytes;
      setButtonDisabled(els.playOrig, true);
      setButtonDisabled(els.playRecon, !state.reconSamples);
      setButtonDisabled(els.stopAudio, !state.reconSamples);
      setButtonDisabled(els.downloadWav, !state.reconSamples);
      setButtonDisabled(els.downloadClaba, false);
      renderVisuals();
      log(`Membuka ${f.name} (hanya audio rekonstruksi tersedia untuk diputar).`);
    });
  }

  window.addEventListener("resize", () => {
    if (state.origFrames || state.reconFrames) renderVisuals();
  });

  setControlsEnabled(false);
  renderVisuals();
})();
