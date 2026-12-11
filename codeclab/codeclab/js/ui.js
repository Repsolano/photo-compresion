const UI = (() => {
  const els = {
    imageInput: document.getElementById("imageInput"),
    fileInfo: document.getElementById("fileInfo"),
    qSlider: document.getElementById("qSlider"),
    qValue: document.getElementById("qValue"),
    processBtn: document.getElementById("processBtn"),
    downloadClabBtn: document.getElementById("downloadClabBtn"),
    openClabBtn: document.getElementById("openClabBtn"),
    clabFileInput: document.getElementById("clabFileInput"),
    runTestsBtn: document.getElementById("runTestsBtn"),
    blockRowInput: document.getElementById("blockRowInput"),
    blockColInput: document.getElementById("blockColInput"),
    inspectBlockBtn: document.getElementById("inspectBlockBtn"),
    originalCanvas: document.getElementById("originalCanvas"),
    reconstructedCanvas: document.getElementById("reconstructedCanvas"),
    diffCanvas: document.getElementById("diffCanvas"),
    zoomCanvas: document.getElementById("zoomCanvas"),
    zoomCaption: document.getElementById("zoomCaption"),
    metricPsnr: document.getElementById("metricPsnr"),
    metricMse: document.getElementById("metricMse"),
    metricCr: document.getElementById("metricCr"),
    metricBpp: document.getElementById("metricBpp"),
    metricRawSize: document.getElementById("metricRawSize"),
    metricClabSize: document.getElementById("metricClabSize"),
    metricSaving: document.getElementById("metricSaving"),
    metricBlocks: document.getElementById("metricBlocks"),
    metricChecksum: document.getElementById("metricChecksum"),
    inspectPanel: document.getElementById("inspectPanel"),
    inspectTitle: document.getElementById("inspectTitle"),
    inspectOutput: document.getElementById("inspectOutput"),
    closeInspectBtn: document.getElementById("closeInspectBtn"),
    timingInfo: document.getElementById("timingInfo"),
    logOutput: document.getElementById("logOutput"),
    downloadPngBtn: document.getElementById("downloadPngBtn"),
  };

  function log(message) {
    const time = new Date().toLocaleTimeString("id-ID");
    els.logOutput.textContent += `\n[${time}] ${message}`;
    els.logOutput.scrollTop = els.logOutput.scrollHeight;
  }

  function setQDisplay(q) {
    els.qValue.textContent = String(q);
    els.qSlider.value = String(q);
  }

  function setFileInfo(text) {
    els.fileInfo.textContent = text;
  }

  function setControlsEnabled(hasImage, hasClab, hasRecon = false) {
  els.processBtn.disabled = !hasImage;
  els.downloadClabBtn.disabled = !hasClab;
  els.downloadPngBtn.disabled = !hasRecon;
  els.inspectBlockBtn.disabled = !hasImage;
}

  function setStageTimings(timings) {
    const parts = [];
    if (timings.preprocess != null) parts.push(`pra: ${timings.preprocess.toFixed(1)} ms`);
    if (timings.dct != null) parts.push(`DCT: ${timings.dct.toFixed(1)} ms`);
    if (timings.quant != null) parts.push(`kuant: ${timings.quant.toFixed(1)} ms`);
    if (timings.entropy != null) parts.push(`entropy: ${timings.entropy.toFixed(1)} ms`);
    if (timings.idct != null) parts.push(`IDCT: ${timings.idct.toFixed(1)} ms`);
    els.timingInfo.textContent = `Waktu (ms): ${parts.join(" | ")}`;
  }

  function updatePreprocessMetrics(result) {
    const totalBlocks = result.blocksPerRow * result.blocksPerCol;
    els.metricRawSize.textContent = `${result.rawBytes.toLocaleString("id-ID")} B`;
    els.metricBlocks.textContent = `${totalBlocks} (${result.blocksPerRow}×${result.blocksPerCol})`;
    els.blockRowInput.max = String(Math.max(0, result.blocksPerCol - 1));
    els.blockColInput.max = String(Math.max(0, result.blocksPerRow - 1));
  }

  function updateQualityMetrics(mse, psnr) {
    if (mse == null) {
      els.metricMse.textContent = "-- (dari .clab)";
      els.metricPsnr.textContent = "-- (dari .clab)";
      return;
    }
    els.metricMse.textContent = mse.toFixed(4);
    els.metricPsnr.textContent = Number.isFinite(psnr)
      ? `${psnr.toFixed(2)} dB`
      : "Tak hingga (identik)";
  }

  function updateCompressionMetrics(rawBytes, clabBytes, width, height, checksum) {
    const cr = clabBytes > 0 ? rawBytes / clabBytes : 0;
    const bpp = width * height > 0 ? (clabBytes * 8) / (width * height) : 0;
    const saving = rawBytes > 0 ? ((rawBytes - clabBytes) / rawBytes) * 100 : 0;

    els.metricRawSize.textContent = `${rawBytes.toLocaleString("id-ID")} B`;
    els.metricClabSize.textContent = `${clabBytes.toLocaleString("id-ID")} B`;
    els.metricCr.textContent = `${cr.toFixed(2)} : 1`;
    els.metricBpp.textContent = `${bpp.toFixed(3)} bpp`;
    els.metricSaving.textContent = `${saving.toFixed(1)} %`;
    if (checksum != null) {
      els.metricChecksum.textContent = `0x${checksum.toString(16).toUpperCase().padStart(8, "0")}`;
    }
  }

  function drawGrayscaleToCanvas(canvas, grayData, width, height) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(width, height);
    const dst = imgData.data;

    for (let i = 0, p = 0; i < grayData.length; i++, p += 4) {
      const v = grayData[i];
      dst[p] = v;
      dst[p + 1] = v;
      dst[p + 2] = v;
      dst[p + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  /**
   * Menggambar perbandingan Zoom 8x8 (kiri: asli, kanan: rekonstruksi).
   */
  function drawZoomComparison(origBlock8x8, reconBlock8x8, row, col) {
    els.zoomCaption.textContent = `Zoom Blok 8×8 (Baris ${row}, Kolom ${col}) — Kiri: Asli | Kanan: Rekonstruksi`;
    const canvas = els.zoomCanvas;
    canvas.width = 17; // 8 piksel asli + 1 pemisah + 8 piksel rekonstruksi
    canvas.height = 8;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(17, 8);
    const dst = imgData.data;

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        // Kiri: Asli
        const v1 = origBlock8x8[y * 8 + x];
        const p1 = (y * 17 + x) * 4;
        dst[p1] = dst[p1 + 1] = dst[p1 + 2] = v1;
        dst[p1 + 3] = 255;

        // Garis pemisah tengah (teal)
        const pm = (y * 17 + 8) * 4;
        dst[pm] = 15;
        dst[pm + 1] = 118;
        dst[pm + 2] = 110;
        dst[pm + 3] = 255;

        // Kanan: Rekonstruksi
        const v2 = reconBlock8x8[y * 8 + x];
        const p2 = (y * 17 + 9 + x) * 4;
        dst[p2] = dst[p2 + 1] = dst[p2 + 2] = v2;
        dst[p2 + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function showBlockInspection(title, text) {
    els.inspectTitle.textContent = title;
    els.inspectOutput.textContent = text;
    els.inspectPanel.classList.remove("hidden");
  }

  return {
    els,
    log,
    setQDisplay,
    setFileInfo,
    setControlsEnabled,
    setStageTimings,
    updatePreprocessMetrics,
    updateQualityMetrics,
    updateCompressionMetrics,
    drawGrayscaleToCanvas,
    drawZoomComparison,
    showBlockInspection,
  };
})();