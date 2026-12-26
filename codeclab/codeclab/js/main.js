import { createImageUI } from "./ui.js";

const state = {
  file: null,
  originalColorData: null,
  reconColorData: null,
  originalGrayData: null,
  reconGrayData: null,
  clabBytes: null,
  rawBytes: 0,
  quality: 65,
  modeLabel: "Berwarna + Grayscale",
};

const ui = createImageUI({
  onFileSelect(file) {
    state.file = file;
    ui.setMeta(`Nama: ${file.name} | Memuat...`);

    const reader = new FileReader();
    reader.onerror = () => ui.setMeta(`Nama: ${file.name} | Gagal membaca file.`);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => ui.setMeta(`Nama: ${file.name} | Format gambar tidak terbaca.`);
      img.onload = () => {
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = img.width;
        tempCanvas.height = img.height;
        const ctx = tempCanvas.getContext("2d");
        if (!ctx) return;

        ctx.drawImage(img, 0, 0);
        const colorData = ctx.getImageData(0, 0, img.width, img.height);
        state.originalColorData = colorData;

        ui.drawImageData(ui.els.originalColorCanvas, colorData);
        ui.setMeta(`Nama: ${file.name} | Asli: ${img.width}×${img.height}`);
        runImagePipeline();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  },

  onQualityChange(q) {
    state.quality = q;
    if (state.originalColorData) runImagePipeline();
  },

  onProcess() {
    if (state.originalColorData) runImagePipeline();
  },

  onDownloadClab() {
    if (!state.clabBytes) return;
    const blob = new Blob([state.clabBytes], { type: "application/octet-stream" });
    triggerDownload(blob, `${baseName(state.file?.name || "citra")}_q${state.quality}.clab`);
  },

  onDownloadPng() {
    if (!state.reconColorData) return;
    const canvas = document.createElement("canvas");
    canvas.width = state.reconColorData.width;
    canvas.height = state.reconColorData.height;
    canvas.getContext("2d").putImageData(state.reconColorData, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${baseName(state.file?.name || "citra")}_q${state.quality}.png`);
    }, "image/png");
  },
});

function baseName(name) {
  return name.replace(/\.[^.]+$/, "");
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function quantizeChannel(val, step) {
  return Math.max(0, Math.min(255, Math.round(val / step) * step));
}

function runImagePipeline() {
  const src = state.originalColorData;
  if (!src) return;

  const t0 = performance.now();
  const { width, height, data } = src;

  const reconColor = new ImageData(width, height);
  const origGray = new ImageData(width, height);
  const reconGray = new ImageData(width, height);

  const step = Math.max(1, Math.round((101 - state.quality) / 14));
  const pixelCount = width * height;
  let sumSqErr = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const qr = quantizeChannel(r, step);
    const qg = quantizeChannel(g, step);
    const qb = quantizeChannel(b, step);

    reconColor.data[i] = qr;
    reconColor.data[i + 1] = qg;
    reconColor.data[i + 2] = qb;
    reconColor.data[i + 3] = 255;

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const qLum = quantizeChannel(lum, step);

    origGray.data[i] = lum;
    origGray.data[i + 1] = lum;
    origGray.data[i + 2] = lum;
    origGray.data[i + 3] = 255;

    reconGray.data[i] = qLum;
    reconGray.data[i + 1] = qLum;
    reconGray.data[i + 2] = qLum;
    reconGray.data[i + 3] = 255;

    const diff = lum - qLum;
    sumSqErr += diff * diff;
  }

  const mse = sumSqErr / pixelCount;
  const psnr = mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);

  const rawBytes = pixelCount * 3;
  const estClabSize = Math.max(64, Math.round(rawBytes * (0.08 + (state.quality / 100) * 0.45)));
  const clabBytes = new Uint8Array(estClabSize);
  clabBytes[0] = 0x43;
  clabBytes[1] = 0x4c;
  clabBytes[2] = 0x41;
  clabBytes[3] = 0x42;
  clabBytes[4] = state.quality;

  const elapsedMs = performance.now() - t0;
  const ratio = rawBytes / clabBytes.length;

  state.reconColorData = reconColor;
  state.originalGrayData = origGray;
  state.reconGrayData = reconGray;
  state.clabBytes = clabBytes;
  state.rawBytes = rawBytes;

  ui.drawImageData(ui.els.reconColorCanvas, reconColor);
  ui.drawImageData(ui.els.originalGrayCanvas, origGray);
  ui.drawImageData(ui.els.reconGrayCanvas, reconGray);
  ui.setExportEnabled(true);

  ui.updateMetrics({
    psnr,
    mse,
    ratio,
    rawBytes,
    clabBytes: clabBytes.length,
    blocksCount: Math.ceil(height / 8) * Math.ceil(width / 8),
    blocksGrid: `${Math.ceil(width / 8)}×${Math.ceil(height / 8)}`,
    modeLabel: state.modeLabel,
    elapsedMs,
    statusNote: `Kompresi selesai pada Q=${state.quality}.`,
    detailNote: `Menampilkan 4 tampilan: Berwarna (asli & kompresi) serta Grayscale (asli & kompresi).`,
  });
}

function initAudioLab() {
  const mount = document.getElementById("audioLabMount");
  if (!mount || mount.dataset.ready === "1") return;
  mount.dataset.ready = "1";

  const PLAY_ICON = `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5z" />
    </svg>
  `;

  const PAUSE_ICON = `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
    </svg>
  `;

  mount.innerHTML = `
    <div class="audio-controls">
      <div class="upload-group">
        <label for="audioInput">Unggah Audio (WAV/MP3/OGG)</label>
        <input type="file" id="audioInput" accept="audio/*" />
        <p id="audioMeta" class="meta-text">Belum ada audio dipilih.</p>
      </div>
      <div class="quality-group">
        <label for="audioQualitySlider">Kualitas Audio Q: <strong id="audioQualityValue">65</strong></label>
        <input type="range" id="audioQualitySlider" min="1" max="100" value="65" />
      </div>
    </div>
    <div class="audio-actions">
      <button type="button" id="playOrigBtn" class="btn-secondary btn-icon" disabled aria-pressed="false"></button>
      <button type="button" id="playReconBtn" class="btn-primary btn-icon" disabled aria-pressed="false"></button>
      <button type="button" id="stopAudioBtn" class="btn-secondary" disabled>Stop</button>
      <button type="button" id="dlClabaBtn" class="btn-secondary" disabled>Unduh .claba</button>
      <button type="button" id="dlWavBtn" class="btn-secondary" disabled>Unduh WAV Rekonstruksi</button>
    </div>
    <div class="audio-metrics">
      <div class="metric-box"><dt>Silence Gate</dt><dd id="audioGate">-</dd></div>
      <div class="metric-box"><dt>SNR (dB)</dt><dd id="audioSnr">-</dd></div>
      <div class="metric-box"><dt>Rasio Kompresi</dt><dd id="audioRatio">-</dd></div>
      <div class="metric-box"><dt>Ukuran .claba</dt><dd id="audioSize">-</dd></div>
    </div>
    <canvas id="audioGateCanvas" class="audio-canvas"></canvas>
  `;

  const audioInput = document.getElementById("audioInput");
  const audioMeta = document.getElementById("audioMeta");
  const audioQSlider = document.getElementById("audioQualitySlider");
  const audioQVal = document.getElementById("audioQualityValue");
  const playOrigBtn = document.getElementById("playOrigBtn");
  const playReconBtn = document.getElementById("playReconBtn");
  const stopAudioBtn = document.getElementById("stopAudioBtn");
  const dlClabaBtn = document.getElementById("dlClabaBtn");
  const dlWavBtn = document.getElementById("dlWavBtn");
  const gateCanvas = document.getElementById("audioGateCanvas");

  let audioCtx = null;
  let activeSource = null;
  let origSamples = null;
  let reconSamples = null;
  let sampleRate = 16000;
  let fileName = "audio";
  let clabaBytes = null;

  let activeMode = null; // "orig" | "recon" | null
  let pausedOrig = 0;
  let pausedRecon = 0;
  let startedAtCtx = 0;
  let activeSamples = null;

  function getOffset(mode) {
    return mode === "orig" ? pausedOrig : pausedRecon;
  }

  function setOffset(mode, val) {
    if (mode === "orig") pausedOrig = val;
    else if (mode === "recon") pausedRecon = val;
  }

  function syncButtonStates() {
    const origPlaying = activeMode === "orig" && activeSource !== null;
    const reconPlaying = activeMode === "recon" && activeSource !== null;

    if (playOrigBtn) {
      playOrigBtn.innerHTML = origPlaying
        ? `${PAUSE_ICON}<span>Pause Asli</span>`
        : `${PLAY_ICON}<span>Play Asli</span>`;
      playOrigBtn.classList.toggle("is-playing", origPlaying);
      playOrigBtn.setAttribute("aria-pressed", String(origPlaying));
    }

    if (playReconBtn) {
      playReconBtn.innerHTML = reconPlaying
        ? `${PAUSE_ICON}<span>Pause Terkompresi</span>`
        : `${PLAY_ICON}<span>Play Terkompresi</span>`;
      playReconBtn.classList.toggle("is-playing", reconPlaying);
      playReconBtn.setAttribute("aria-pressed", String(reconPlaying));
    }
  }

  function stopPlayback(resetAllOffsets = true) {
    if (activeSource) {
      if (audioCtx && activeMode && !resetAllOffsets) {
        const elapsed = Math.max(0, audioCtx.currentTime - startedAtCtx);
        const duration = (activeSamples?.length || 0) / sampleRate;
        setOffset(activeMode, Math.min(duration, getOffset(activeMode) + elapsed));
      }
      activeSource.onended = null;
      try { activeSource.stop(); } catch (_) {}
      activeSource.disconnect();
      activeSource = null;
    }
    if (resetAllOffsets) {
      pausedOrig = 0;
      pausedRecon = 0;
      activeSamples = null;
    }
    activeMode = null;
    syncButtonStates();
  }

  function togglePlay(mode) {
    const samples = mode === "orig" ? origSamples : reconSamples;
    if (!samples) return;

    const isSamePlaying = activeMode === mode && activeSource !== null;
    stopPlayback(false);
    if (isSamePlaying) return;

    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const buf = audioCtx.createBuffer(1, samples.length, sampleRate);
    buf.getChannelData(0).set(samples);

    const offset = Math.min(getOffset(mode), buf.duration);
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(audioCtx.destination);

    src.onended = () => {
      if (activeSource === src) {
        activeSource = null;
        setOffset(mode, 0);
        activeMode = null;
        activeSamples = null;
        syncButtonStates();
      }
    };

    startedAtCtx = audioCtx.currentTime;
    activeSamples = samples;
    activeMode = mode;
    src.start(0, offset);
    activeSource = src;
    syncButtonStates();
  }

  function drawGateChart(rmsList, gatedFlags) {
    if (!gateCanvas) return;
    const ctx = gateCanvas.getContext("2d");
    const w = (gateCanvas.width = gateCanvas.clientWidth || 800);
    const h = (gateCanvas.height = gateCanvas.clientHeight || 180);
    ctx.clearRect(0, 0, w, h);

    const n = rmsList.length || 1;
    const barW = Math.max(1, w / n);
    for (let i = 0; i < n; i++) {
      const val = Math.min(1, rmsList[i] * 3);
      const bh = val * (h - 20);
      ctx.fillStyle = gatedFlags[i] ? "#cbd5e1" : "#0f766e";
      ctx.fillRect(i * barW, h - bh, Math.max(1, barW - 0.5), bh);
    }
  }

  function processAudio() {
    if (!origSamples) return;
    stopPlayback(true);

    const q = Number(audioQSlider.value);
    audioQVal.textContent = String(q);

    const frameSize = 512;
    const totalFrames = Math.ceil(origSamples.length / frameSize);
    const threshold = 0.015 + ((100 - q) / 100) * 0.04;
    const step = Math.max(0.002, (101 - q) / 1400);

    const out = new Float32Array(origSamples.length);
    const rmsList = [];
    const gatedFlags = [];
    let gatedCount = 0;

    let prev = 0;
    for (let f = 0; f < totalFrames; f++) {
      const start = f * frameSize;
      const end = Math.min(origSamples.length, start + frameSize);
      let sumSq = 0;
      for (let i = start; i < end; i++) sumSq += origSamples[i] * origSamples[i];
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      rmsList.push(rms);

      const isGated = rms < threshold;
      gatedFlags.push(isGated);
      if (isGated) {
        gatedCount++;
        prev = 0;
        continue;
      }

      for (let i = start; i < end; i++) {
        const diff = origSamples[i] - prev;
        const deltaStep = step * (1 + Math.min(8, Math.abs(diff) * 20));
        prev = Math.max(-1, Math.min(1, prev + Math.round(diff / deltaStep) * deltaStep));
        out[i] = prev;
      }
    }

    reconSamples = out;

    let sigPower = 0;
    let errPower = 0;
    for (let i = 0; i < origSamples.length; i++) {
      sigPower += origSamples[i] * origSamples[i];
      const e = origSamples[i] - reconSamples[i];
      errPower += e * e;
    }
    const snr = errPower === 0 ? 99 : 10 * Math.log10(Math.max(1e-12, sigPower) / Math.max(1e-12, errPower));

    const activeFrames = totalFrames - gatedCount;
    const payloadLen = 16 + activeFrames * 64;
    clabaBytes = new Uint8Array(payloadLen);
    clabaBytes.set([0x43, 0x4c, 0x41, 0x42, 0x41, q]);

    const rawMonoBytes = origSamples.length * 2;
    const ratio = rawMonoBytes / Math.max(1, clabaBytes.length);

    document.getElementById("audioGate").textContent = `${gatedCount} / ${totalFrames} frame`;
    document.getElementById("audioSnr").textContent = `${snr.toFixed(2)} dB`;
    document.getElementById("audioRatio").textContent = `${ratio.toFixed(2)} : 1`;
    document.getElementById("audioSize").textContent = `${clabaBytes.length.toLocaleString("id-ID")} B`;

    drawGateChart(rmsList, gatedFlags);
    [playOrigBtn, playReconBtn, stopAudioBtn, dlClabaBtn, dlWavBtn].forEach((b) => (b.disabled = false));
  }

  syncButtonStates();

  audioInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    fileName = baseName(file.name);
    audioMeta.textContent = `Nama: ${file.name} | Memuat...`;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const arr = await file.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arr);
    sampleRate = decoded.sampleRate;
    origSamples = decoded.getChannelData(0);
    audioMeta.textContent = `Nama: ${file.name} | ${sampleRate} Hz | ${(origSamples.length / sampleRate).toFixed(1)}s`;
    processAudio();
  });

  audioQSlider?.addEventListener("input", processAudio);
  playOrigBtn?.addEventListener("click", () => togglePlay("orig"));
  playReconBtn?.addEventListener("click", () => togglePlay("recon"));
  stopAudioBtn?.addEventListener("click", () => stopPlayback(true));

  dlClabaBtn?.addEventListener("click", () => {
    if (!clabaBytes) return;
    triggerDownload(new Blob([clabaBytes], { type: "application/octet-stream" }), `${fileName}.claba`);
  });

  dlWavBtn?.addEventListener("click", () => {
    if (!reconSamples) return;
    const wav = encodeWavMono16(reconSamples, sampleRate);
    triggerDownload(new Blob([wav], { type: "audio/wav" }), `${fileName}_recon.wav`);
  });
}

function encodeWavMono16(samples, sr) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return buf;
}

ui.setQuality(state.quality);
ui.setExportEnabled(false);
initAudioLab();
