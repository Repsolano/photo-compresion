(() => {
  const els = {
    audioInput: document.getElementById("audioInput"),
    openClabaBtn: document.getElementById("openClabaBtn"),
    clabaInput: document.getElementById("clabaInput"),
    audioQSlider: document.getElementById("audioQSlider"),
    audioQValue: document.getElementById("audioQValue"),
    holoModeSelect: document.getElementById("holoModeSelect"),
    playOrigBtn: document.getElementById("playOrigBtn"),
    playReconBtn: document.getElementById("playReconBtn"),
    stopAudioBtn: document.getElementById("stopAudioBtn"),
    downloadClabaBtn: document.getElementById("downloadClabaBtn"),
    downloadWavBtn: document.getElementById("downloadWavBtn"),
    origHoloCanvas: document.getElementById("origHoloCanvas"),
    reconHoloCanvas: document.getElementById("reconHoloCanvas"),
    audioSnr: document.getElementById("audioSnr"),
    audioCr: document.getElementById("audioCr"),
    audioSize: document.getElementById("audioSize"),
    audioGateInfo: document.getElementById("audioGateInfo"),
    audioLog: document.getElementById("audioLog"),
  };

  if (!els.audioInput) return;

  const state = {
    audioCtx: null,
    sampleRate: 16000,
    origSamples: null,
    reconSamples: null,
    q: 50,
    lastClabaBytes: null,
    fileName: "audio",
    sourceNode: null,
    playingType: null,
    startTime: 0,
    offsetSec: 0,
  };

  function logAudio(msg) {
    const t = new Date().toLocaleTimeString("id-ID");
    els.audioLog.textContent += `\n[${t}] ${msg}`;
    els.audioLog.scrollTop = els.audioLog.scrollHeight;
  }

  function ensureAudioCtx() {
    if (!state.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new AudioCtx();
    }
    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume();
    }
  }

  function stopPlayback(resetOffset = true) {
    if (state.sourceNode) {
      try { state.sourceNode.stop(); } catch (_) {}
      state.sourceNode.disconnect();
      state.sourceNode = null;
    }
    state.playingType = null;
    if (resetOffset) state.offsetSec = 0;
  }

  function playSamples(samples, type) {
    if (!samples || samples.length === 0) return;
    ensureAudioCtx();

    const currentPos = state.playingType
      ? state.offsetSec + (state.audioCtx.currentTime - state.startTime)
      : state.offsetSec;

    stopPlayback(false);

    const duration = samples.length / state.sampleRate;
    const safeOffset = currentPos % Math.max(0.01, duration);

    const buffer = state.audioCtx.createBuffer(1, samples.length, state.sampleRate);
    buffer.copyToChannel(samples, 0);

    const src = state.audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(state.audioCtx.destination);
    src.onended = () => {
      if (state.sourceNode === src) {
        state.sourceNode = null;
        state.playingType = null;
        state.offsetSec = 0;
      }
    };

    state.startTime = state.audioCtx.currentTime;
    state.offsetSec = safeOffset;
    state.playingType = type;
    src.start(0, safeOffset);
    state.sourceNode = src;
    logAudio(`Memutar audio ${type === "orig" ? "ASLI" : "TERKOMPRESI"} (${safeOffset.toFixed(1)}s).`);
  }

  function renderHolograms() {
    const mode = els.holoModeSelect.value;
    AudioHologram.render(els.origHoloCanvas, state.origSamples, mode, "cyan");
    AudioHologram.render(els.reconHoloCanvas, state.reconSamples, mode, "amber");
  }

  function runAudioPipeline() {
    if (!state.origSamples) return;
    const rawBytes = state.origSamples.length * 2; // referensi PCM 16-bit mono
    const { payload, frames, silentFrames } = AudioCodec.compressAdaptiveDelta(
      state.origSamples,
      state.q
    );
    const { fileBytes, checksum } = AudioCodec.packClaba(
      state.sampleRate,
      state.q,
      state.origSamples.length,
      payload
    );
    const recon = AudioCodec.decompressAdaptiveDelta(payload, state.origSamples.length);
    const snr = AudioCodec.computeSnrDb(state.origSamples, recon);

    state.reconSamples = recon;
    state.lastClabaBytes = fileBytes;

    const cr = rawBytes / Math.max(1, fileBytes.length);
    els.audioSnr.textContent = Number.isFinite(snr) ? `${snr.toFixed(2)} dB` : "INF";
    els.audioCr.textContent = `${cr.toFixed(2)} : 1`;
    els.audioSize.textContent = `${fileBytes.length.toLocaleString("id-ID")} B`;
    els.audioGateInfo.textContent = `${silentFrames} / ${frames} frame`;

    els.playOrigBtn.disabled = false;
    els.playReconBtn.disabled = false;
    els.stopAudioBtn.disabled = false;
    els.downloadClabaBtn.disabled = false;
    els.downloadWavBtn.disabled = false;

    renderHolograms();
    logAudio(
      `Q=${state.q} | SNR=${Number.isFinite(snr) ? snr.toFixed(2) + " dB" : "INF"} | .claba=${fileBytes.length} B | Checksum=0x${checksum.toString(16).toUpperCase()}`
    );
  }

  els.audioInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    ensureAudioCtx();
    stopPlayback(true);

    const arrBuf = await file.arrayBuffer();
    const decoded = await state.audioCtx.decodeAudioData(arrBuf);
    const mono = AudioCodec.toMono(decoded, 16000);

    state.origSamples = mono.samples;
    state.sampleRate = mono.sampleRate;
    state.fileName = file.name.replace(/\.[^.]+$/, "");
    logAudio(`Memuat "${file.name}" (${(mono.samples.length / mono.sampleRate).toFixed(2)}s, 16 kHz mono).`);
    runAudioPipeline();
  });

  els.audioQSlider.addEventListener("input", (e) => {
    state.q = Number(e.target.value);
    els.audioQValue.textContent = String(state.q);
    runAudioPipeline();
  });

  els.holoModeSelect.addEventListener("change", renderHolograms);
  els.playOrigBtn.addEventListener("click", () => playSamples(state.origSamples, "orig"));
  els.playReconBtn.addEventListener("click", () => playSamples(state.reconSamples, "recon"));
  els.stopAudioBtn.addEventListener("click", () => {
    stopPlayback(true);
    logAudio("Pemutaran audio dihentikan.");
  });

  els.downloadClabaBtn.addEventListener("click", () => {
    if (!state.lastClabaBytes) return;
    const blob = new Blob([state.lastClabaBytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.fileName}_q${state.q}.claba`;
    a.click();
    URL.revokeObjectURL(url);
  });

  els.downloadWavBtn.addEventListener("click", () => {
    if (!state.reconSamples) return;
    const blob = AudioCodec.samplesToWavBlob(state.reconSamples, state.sampleRate);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.fileName}_recon_q${state.q}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  });

  els.openClabaBtn.addEventListener("click", () => {
    els.clabaInput.value = "";
    els.clabaInput.click();
  });

  els.clabaInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    stopPlayback(true);
    try {
      const parsed = AudioCodec.unpackClaba(await file.arrayBuffer());
      const recon = AudioCodec.decompressAdaptiveDelta(parsed.payload, parsed.totalSamples);
      state.sampleRate = parsed.sampleRate;
      state.q = parsed.q;
      state.reconSamples = recon;
      state.lastClabaBytes = new Uint8Array(await file.arrayBuffer());
      els.audioQValue.textContent = String(parsed.q);
      els.audioQSlider.value = String(parsed.q);
      els.audioSize.textContent = `${parsed.totalBytes.toLocaleString("id-ID")} B`;
      els.audioSnr.textContent = "-- (dari .claba)";
      els.playReconBtn.disabled = false;
      els.stopAudioBtn.disabled = false;
      els.downloadWavBtn.disabled = false;
      AudioHologram.render(els.reconHoloCanvas, recon, els.holoModeSelect.value, "amber");
      logAudio(`Buka "${file.name}" sukses (${parsed.sampleRate} Hz, Q=${parsed.q}, Checksum OK).`);
    } catch (err) {
      logAudio(`[DITOLAK] ${err.message}`);
      alert(err.message);
    }
  });
})();
