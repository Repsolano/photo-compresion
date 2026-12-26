function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  return `${bytes.toLocaleString("id-ID")} B`;
}

export function createImageUI(callbacks = {}) {
  const els = {
    imageInput: document.getElementById("imageInput"),
    imageMeta: document.getElementById("imageMeta"),
    qualitySlider: document.getElementById("qualitySlider"),
    qualityValue: document.getElementById("qualityValue"),
    processBtn: document.getElementById("processBtn"),
    downloadClabBtn: document.getElementById("downloadClabBtn"),
    downloadPngBtn: document.getElementById("downloadPngBtn"),
    originalColorCanvas: document.getElementById("originalColorCanvas"),
    reconColorCanvas: document.getElementById("reconColorCanvas"),
    originalGrayCanvas: document.getElementById("originalGrayCanvas"),
    reconGrayCanvas: document.getElementById("reconGrayCanvas"),
    totalTimeBadge: document.getElementById("totalTimeBadge"),
    exportModeLabel: document.getElementById("exportModeLabel"),
    metricPsnr: document.getElementById("metricPsnr"),
    metricMse: document.getElementById("metricMse"),
    metricRatio: document.getElementById("metricRatio"),
    metricRaw: document.getElementById("metricRaw"),
    metricClab: document.getElementById("metricClab"),
    metricBlocks: document.getElementById("metricBlocks"),
    metricStatusNote: document.getElementById("metricStatusNote"),
    metricDetailNote: document.getElementById("metricDetailNote"),
  };

  function setText(el, text) {
    if (el) el.textContent = text;
  }

  function setQuality(q) {
    const clamped = Math.max(1, Math.min(100, Number(q) || 65));
    if (els.qualitySlider) els.qualitySlider.value = String(clamped);
    setText(els.qualityValue, String(clamped));
  }

  function setMeta(text) {
    setText(els.imageMeta, text);
  }

  function setExportEnabled(hasResult) {
    if (els.downloadClabBtn) els.downloadClabBtn.disabled = !hasResult;
    if (els.downloadPngBtn) els.downloadPngBtn.disabled = !hasResult;
  }

  function drawImageData(canvas, imageData) {
    if (!canvas || !imageData) return;
    canvas.width = imageData.width;
    canvas.height = imageData.height;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.putImageData(imageData, 0, 0);
  }

  function updateMetrics(summary = {}) {
    const {
      psnr,
      mse,
      ratio,
      rawBytes,
      clabBytes,
      blocksCount = 0,
      blocksGrid = "0×0",
      modeLabel = "Berwarna + Grayscale",
      elapsedMs,
      statusNote,
      detailNote,
    } = summary;

    setText(els.exportModeLabel, `Mode: ${modeLabel}`);
    setText(els.metricPsnr, Number.isFinite(psnr) ? `${psnr.toFixed(2)} dB` : "-");
    setText(els.metricMse, Number.isFinite(mse) ? mse.toFixed(4) : "-");
    setText(els.metricRatio, Number.isFinite(ratio) && ratio > 0 ? `${ratio.toFixed(2)}:1` : "-");
    setText(els.metricRaw, rawBytes != null ? formatBytes(rawBytes) : "-");
    setText(els.metricClab, clabBytes != null ? formatBytes(clabBytes) : "-");
    setText(els.metricBlocks, `${blocksCount} (${blocksGrid})`);

    if (Number.isFinite(elapsedMs)) {
      setText(els.totalTimeBadge, `Waktu total: ${elapsedMs.toFixed(1)} ms`);
    }
    if (statusNote) setText(els.metricStatusNote, statusNote);
    if (detailNote) setText(els.metricDetailNote, detailNote);
  }

  function appendLog() {}

  els.imageInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file && callbacks.onFileSelect) callbacks.onFileSelect(file);
  });

  els.qualitySlider?.addEventListener("input", (e) => {
    const q = Number(e.target.value);
    setQuality(q);
    if (callbacks.onQualityChange) callbacks.onQualityChange(q);
  });

  els.processBtn?.addEventListener("click", () => {
    if (callbacks.onProcess) callbacks.onProcess();
  });

  els.downloadClabBtn?.addEventListener("click", () => {
    if (callbacks.onDownloadClab) callbacks.onDownloadClab();
  });

  els.downloadPngBtn?.addEventListener("click", () => {
    if (callbacks.onDownloadPng) callbacks.onDownloadPng();
  });

  return {
    els,
    setQuality,
    setMeta,
    setExportEnabled,
    drawImageData,
    updateMetrics,
    appendLog,
  };
}
