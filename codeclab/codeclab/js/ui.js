/**
 * CodecLab - Image Lab UI Renderer & Helpers
 * Versi bersih: tanpa Difference Map, Zoom Blok 8x8, maupun Inspeksi Blok.
 */
(() => {
  const els = {
    imageInput: document.getElementById("imageInput"),
    imageMeta: document.getElementById("imageMeta"),
    qualitySlider: document.getElementById("qualitySlider"),
    qualityValue: document.getElementById("qualityValue"),
    btnCompress: document.getElementById("btnCompress"),
    btnDownloadClab: document.getElementById("btnDownloadClab"),
    btnDownloadPng: document.getElementById("btnDownloadPng"),
    btnOpenClab: document.getElementById("btnOpenClab"),
    openClabInput: document.getElementById("openClabInput"),
    btnRunTests: document.getElementById("btnRunTests"),
    originalCanvas: document.getElementById("originalCanvas"),
    reconstructedCanvas: document.getElementById("reconstructedCanvas"),
    timingSummary: document.getElementById("timingSummary"),
    logBox: document.getElementById("imageLog"),
    metrics: {
      psnr: document.getElementById("metricPsnr"),
      mse: document.getElementById("metricMse"),
      ratio: document.getElementById("metricRatio"),
      bpp: document.getElementById("metricBpp"),
      rawSize: document.getElementById("metricRawSize"),
      clabSize: document.getElementById("metricClabSize"),
      saving: document.getElementById("metricSaving"),
      blocks: document.getElementById("metricBlocks"),
      checksum: document.getElementById("metricChecksum"),
    },
  };

  function log(msg) {
    if (!els.logBox) return;
    const now = new Date().toTimeString().slice(0, 8);
    els.logBox.textContent += `\n[${now}] ${msg}`;
    els.logBox.scrollTop = els.logBox.scrollHeight;
  }

  function setQualityLabel(q) {
    if (els.qualityValue) els.qualityValue.textContent = String(q);
  }

  function setMeta(text) {
    if (els.imageMeta) els.imageMeta.textContent = text;
  }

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

  function renderOriginal(grayData, width, height) {
    drawGrayscaleCanvas(els.originalCanvas, grayData, width, height);
  }

  function renderReconstructed(grayData, width, height) {
    drawGrayscaleCanvas(els.reconstructedCanvas, grayData, width, height);
  }

  function renderMetrics(stats = {}) {
    const m = els.metrics;
    if (m.psnr) m.psnr.textContent = Number.isFinite(stats.psnr) ? `${stats.psnr.toFixed(2)} dB` : "--";
    if (m.mse) m.mse.textContent = Number.isFinite(stats.mse) ? stats.mse.toFixed(4) : "--";
    if (m.ratio) m.ratio.textContent = Number.isFinite(stats.ratio) ? `${stats.ratio.toFixed(2)} : 1` : "--";
    if (m.bpp) m.bpp.textContent = Number.isFinite(stats.bpp) ? `${stats.bpp.toFixed(3)} bpp` : "--";
    if (m.rawSize) m.rawSize.textContent = Number.isFinite(stats.rawBytes) ? `${stats.rawBytes.toLocaleString("id-ID")} B` : "-- B";
    if (m.clabSize) m.clabSize.textContent = Number.isFinite(stats.clabBytes) ? `${stats.clabBytes.toLocaleString("id-ID")} B` : "-- B";
    if (m.saving) m.saving.textContent = Number.isFinite(stats.savingPct) ? `${stats.savingPct.toFixed(1)} %` : "--";
    if (m.blocks && stats.blocksText) m.blocks.textContent = stats.blocksText;
    if (m.checksum && stats.checksumHex) m.checksum.textContent = stats.checksumHex;
  }

  function renderTiming(timing = {}) {
    if (!els.timingSummary) return;
    const parts = [];
    if (Number.isFinite(timing.dctMs)) parts.push(`DCT: ${timing.dctMs.toFixed(1)} ms`);
    if (Number.isFinite(timing.quantMs)) parts.push(`kuant: ${timing.quantMs.toFixed(1)} ms`);
    if (Number.isFinite(timing.entropyMs)) parts.push(`entropy: ${timing.entropyMs.toFixed(1)} ms`);
    if (Number.isFinite(timing.idctMs)) parts.push(`IDCT: ${timing.idctMs.toFixed(1)} ms`);
    els.timingSummary.textContent = parts.length ? `Waktu (ms): ${parts.join(" | ")}` : "Waktu (ms): --";
  }

  window.CodecLabUI = {
    els,
    log,
    setQualityLabel,
    setMeta,
    setActionsEnabled,
    renderOriginal,
    renderReconstructed,
    renderMetrics,
    renderTiming,
  };
})();
