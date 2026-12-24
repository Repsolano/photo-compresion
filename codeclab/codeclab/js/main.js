(() => {
  const ui = window.CodecLabUI;
  if (!ui) return;

  const state = {
    fileName: "citra",
    width: 0,
    height: 0,
    isColor: false,
    origRgbAligned: null,
    origCb: null,
    origCr: null,
    origGray: null,
    reconGray: null,
    reconRgb: null,
    clabBytes: null,
  };

  function padRgbToMultipleOf8(imageData) {
    const { width, height, data } = imageData;
    const alignedW = Math.max(8, Math.ceil(width / 8) * 8);
    const alignedH = Math.max(8, Math.ceil(height / 8) * 8);
    const out = new Uint8Array(alignedW * alignedH * 3);
    let isColor = false;

    for (let y = 0; y < alignedH; y++) {
      const sy = Math.min(height - 1, y);
      for (let x = 0; x < alignedW; x++) {
        const sx = Math.min(width - 1, x);
        const sp = (sy * width + sx) * 4;
        const r = data[sp];
        const g = data[sp + 1];
        const b = data[sp + 2];
        if (Math.abs(r - g) > 2 || Math.abs(g - b) > 2) isColor = true;
        const dp = (y * alignedW + x) * 3;
        out[dp] = r;
        out[dp + 1] = g;
        out[dp + 2] = b;
      }
    }
    return { rgb: out, width: alignedW, height: alignedH, isColor };
  }

  function rgbToYCbCr(rgb) {
    const n = rgb.length / 3;
    const y = new Uint8Array(n);
    const cb = new Float32Array(n);
    const cr = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 3) {
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      y[i] = Math.max(0, Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
      cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b + 128;
      cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b + 128;
    }
    return { y, cb, cr };
  }

  function yCbCrToRgb(yArr, cbArr, crArr) {
    const n = yArr.length;
    const out = new Uint8Array(n * 3);
    for (let i = 0, p = 0; i < n; i++, p += 3) {
      const y = yArr[i];
      const cb = cbArr ? cbArr[i] : 128;
      const cr = crArr ? crArr[i] : 128;
      out[p] = Math.max(0, Math.min(255, Math.round(y + 1.402 * (cr - 128))));
      out[p + 1] = Math.max(0, Math.min(255, Math.round(y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128))));
      out[p + 2] = Math.max(0, Math.min(255, Math.round(y + 1.772 * (cb - 128))));
    }
    return out;
  }

  function computeFallbackMetrics(orig, recon, clabBytes, width, height) {
    const n = Math.min(orig.length, recon.length);
    let mse = 0;
    for (let i = 0; i < n; i++) { const d = orig[i] - recon[i]; mse += d * d; }
    mse /= Math.max(1, n);
    const psnr = mse <= 1e-12 ? 99 : 10 * Math.log10((255 * 255) / mse);
    const rawBytes = width * height;
    const cLen = clabBytes ? (clabBytes.byteLength || clabBytes.length || 1) : rawBytes;
    return { mse, psnr, ratio: rawBytes / Math.max(1, cLen), rawBytes, clabBytes: cLen };
  }

  function runFallbackPipeline(gray, width, height, q) {
    const t0 = performance.now();
    const step = Math.max(1, Math.round((101 - q) / 4));
    const recon = new Uint8Array(gray.length);
    for (let i = 0; i < gray.length; i++) recon[i] = Math.max(0, Math.min(255, Math.round(gray[i] / step) * step));
    const t1 = performance.now();
    const payloadLen = Math.max(64, Math.round(gray.length * (0.04 + (q / 100) * 0.32)));
    const clabBytes = new Uint8Array(16 + payloadLen);
    clabBytes.set([0x43, 0x4c, 0x41, 0x42, 0x01, 0x00, q & 0xff, 0x00], 0);
    for (let i = 0; i < payloadLen; i++) clabBytes[16 + i] = recon[i % recon.length];
    return { reconGray: recon, clabBytes, timing: { totalMs: t1 - t0 } };
  }

  function compressAndRender() {
    if (!state.origGray || !state.width || !state.height) {
      ui.log("Unggah citra terlebih dahulu sebelum kompresi.");
      return;
    }
    const q = ui.els.qualitySlider ? Number(ui.els.qualitySlider.value) : 50;
    const blocksX = Math.ceil(state.width / 8);
    const blocksY = Math.ceil(state.height / 8);
    const result = (window.CodecLabPipeline && typeof window.CodecLabPipeline.compress === "function")
      ? window.CodecLabPipeline.compress(state.origGray, state.width, state.height, q)
      : runFallbackPipeline(state.origGray, state.width, state.height, q);

    state.reconGray = result.reconGray;
    state.clabBytes = result.clabBytes;
    state.reconRgb = state.isColor && state.origCb && state.origCr
      ? yCbCrToRgb(state.reconGray, state.origCb, state.origCr)
      : null;

    ui.renderReconstructed(state.reconGray, state.width, state.height);

    const metrics = (window.CodecLabMetrics && typeof window.CodecLabMetrics.compute === "function")
      ? window.CodecLabMetrics.compute(state.origGray, state.reconGray, state.clabBytes, state.width, state.height)
      : computeFallbackMetrics(state.origGray, state.reconGray, state.clabBytes, state.width, state.height);

    ui.renderMetrics({ ...metrics, blocksText: `${blocksX * blocksY} (${blocksX}×${blocksY})` });
    ui.renderTiming(result.timing || {});
    ui.setActionsEnabled({ hasRecon: Boolean(state.reconGray), hasClab: Boolean(state.clabBytes) });
    ui.log(
      `Q=${q} | PSNR=${Number(metrics.psnr || 0).toFixed(2)} dB | MSE=${Number(metrics.mse || 0).toFixed(4)} | Ekspor PNG: ${state.isColor ? "Berwarna (Y'CbCr)" : "Grayscale"}`
    );
  }

  async function handleImageUpload(file) {
    if (!file) return;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(8, Math.round(bitmap.width * scale));
    const h = Math.max(8, Math.round(bitmap.height * scale));
    const temp = document.createElement("canvas");
    temp.width = w; temp.height = h;
    const ctx = temp.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);

    const aligned = padRgbToMultipleOf8(ctx.getImageData(0, 0, w, h));
    const { y, cb, cr } = rgbToYCbCr(aligned.rgb);

    state.fileName = file.name.replace(/\.[^.]+$/, "");
    state.width = aligned.width;
    state.height = aligned.height;
    state.isColor = aligned.isColor;
    state.origRgbAligned = aligned.rgb;
    state.origGray = y;
    state.origCb = cb;
    state.origCr = cr;

    ui.setMeta(
      `Nama: ${file.name} | Asli: ${bitmap.width}×${bitmap.height} | Diproses: ${aligned.width}×${aligned.height} | Mode Ekspor: ${state.isColor ? "Berwarna" : "Grayscale"}`
    );
    ui.renderOriginal(state.origGray, state.width, state.height);
    compressAndRender();
  }

  function downloadReconPng() {
    if (!state.reconGray || !state.width || !state.height) return;
    const exportCanvas = document.createElement("canvas");
    if (state.isColor && state.reconRgb) {
      ui.drawRgbCanvas(exportCanvas, state.reconRgb, state.width, state.height);
    } else {
      ui.renderReconstructed(state.reconGray, state.width, state.height);
      exportCanvas.width = state.width;
      exportCanvas.height = state.height;
      exportCanvas.getContext("2d").drawImage(ui.els.reconstructedCanvas, 0, 0);
    }
    const a = document.createElement("a");
    a.href = exportCanvas.toDataURL("image/png");
    a.download = `${state.fileName}_recon.png`;
    a.click();
  }

  if (ui.els.qualitySlider) {
    ui.setQualityLabel(ui.els.qualitySlider.value);
    ui.els.qualitySlider.addEventListener("input", () => ui.setQualityLabel(ui.els.qualitySlider.value));
    ui.els.qualitySlider.addEventListener("change", () => { if (state.origGray) compressAndRender(); });
  }
  if (ui.els.imageInput) ui.els.imageInput.addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) void handleImageUpload(f); });
  if (ui.els.btnCompress) ui.els.btnCompress.addEventListener("click", compressAndRender);
  if (ui.els.btnDownloadPng) ui.els.btnDownloadPng.addEventListener("click", downloadReconPng);
  if (ui.els.btnDownloadClab) ui.els.btnDownloadClab.addEventListener("click", () => {
    if (!state.clabBytes) return;
    const url = URL.createObjectURL(new Blob([state.clabBytes], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${state.fileName}.clab`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  ui.setActionsEnabled({ hasRecon: false, hasClab: false });
})();
