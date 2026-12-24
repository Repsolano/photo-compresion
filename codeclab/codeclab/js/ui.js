(() => {
  const els = {
    imageInput: document.getElementById("imageInput"),
    imageMeta: document.getElementById("imageMeta"),
    qualitySlider: document.getElementById("qualitySlider"),
    qualityValue: document.getElementById("qualityValue"),
    btnCompress: document.getElementById("btnCompress"),
    btnDownloadClab: document.getElementById("btnDownloadClab"),
    btnDownloadPng: document.getElementById("btnDownloadPng"),
    originalCanvas: document.getElementById("originalCanvas"),
    reconstructedCanvas: document.getElementById("reconstructedCanvas"),
    timingSummary: document.getElementById("timingSummary"),
    logBox: document.getElementById("imageLog"),
    metrics: {
      psnr: document.getElementById("metricPsnr"),
      mse: document.getElementById("metricMse"),
      ratio: document.getElementById("metricRatio"),
      rawSize: document.getElementById("metricRawSize"),
      clabSize: document.getElementById("metricClabSize"),
      blocks: document.getElementById("metricBlocks"),
    },
  };

  function log(msg) {
    if (!els.logBox) return;
    const now = new Date().toTimeString().slice(0, 8);
    els.logBox.textContent += `\n[${now}] ${msg}`;
    els.logBox.scrollTop = els.logBox.scrollHeight;
  }

  function setQualityLabel(q) { if (els.qualityValue) els.qualityValue.textContent = String(q); }
  function setMeta(text) { if (els.imageMeta) els.imageMeta.textContent = text; }

  function setActionsEnabled({ hasRecon = false, hasClab = false } = {}) {
    if (els.btnDownloadPng) els.btnDownloadPng.disabled = !hasRecon;
    if (els.btnDownloadClab) els.btnDownloadClab.disabled = !hasClab;
  }

  function drawGrayscaleCanvas(canvas, grayData, width, height) {
    if (!canvas || !grayData || !width || !height) return;
    const ctx = canvas.getContext("2d");
    canvas.width = width;
    canvas.height = height;
    const img = ctx.createImageData(width, height);
    const total = Math.min(width * height, grayData.length);
    for (let i = 0; i < total; i++) {
      const v = Math.max(0, Math.min(255, Math.round(grayData[i])));
      const p = i * 4;
      img.data[p] = v;
      img.data[p + 1] = v;
      img.data[p + 2] = v;
      img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  function drawRgbCanvas(canvas, rgbData, width, height) {
    if (!canvas || !rgbData || !width || !height) return;
    const ctx = canvas.getContext("2d");
    canvas.width = width;
    canvas.height = height;
    const img = ctx.createImageData(width, height);
    const pixels = width * height;
    for (let i = 0, p = 0; i < pixels; i++, p += 4) {
      const r = i * 3;
      img.data[p] = Math.max(0, Math.min(255, Math.round(rgbData[r])));
      img.data[p + 1] = Math.max(0, Math.min(255, Math.round(rgbData[r + 1])));
      img.data[p + 2] = Math.max(0, Math.min(255, Math.round(rgbData[r + 2])));
      img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  function renderOriginal(grayData, width, height) { drawGrayscaleCanvas(els.originalCanvas, grayData, width, height); }
  function renderReconstructed(grayData, width, height) { drawGrayscaleCanvas(els.reconstructedCanvas, grayData, width, height); }

  function renderMetrics(stats = {}) {
    const m = els.metrics;
    if (m.psnr) m.psnr.textContent = Number.isFinite(stats.psnr) ? `${stats.psnr.toFixed(2)} dB` : "--";
    if (m.mse) m.mse.textContent = Number.isFinite(stats.mse) ? stats.mse.toFixed(4) : "--";
    if (m.ratio) m.ratio.textContent = Number.isFinite(stats.ratio) ? `${stats.ratio.toFixed(2)}:1` : "--";
    if (m.rawSize) m.rawSize.textContent = Number.isFinite(stats.rawBytes) ? `${stats.rawBytes.toLocaleString("id-ID")} B` : "-- B";
    if (m.clabSize) m.clabSize.textContent = Number.isFinite(stats.clabBytes) ? `${stats.clabBytes.toLocaleString("id-ID")} B` : "-- B";
    if (m.blocks && stats.blocksText) m.blocks.textContent = stats.blocksText;
  }

  function renderTiming(timing = {}) {
    if (!els.timingSummary) return;
    const stages = [timing.dctMs, timing.quantMs, timing.entropyMs, timing.idctMs].filter(Number.isFinite);
    const totalMs = Number.isFinite(timing.totalMs) ? timing.totalMs : stages.reduce((a, b) => a + b, 0);
    els.timingSummary.textContent = stages.length || Number.isFinite(timing.totalMs)
      ? `Waktu total: ${totalMs.toFixed(1)} ms`
      : "Waktu total: --";
  }

  window.CodecLabUI = {
    els,
    log,
    setQualityLabel,
    setMeta,
    setActionsEnabled,
    renderOriginal,
    renderReconstructed,
    drawRgbCanvas,
    renderMetrics,
    renderTiming,
  };
})();
