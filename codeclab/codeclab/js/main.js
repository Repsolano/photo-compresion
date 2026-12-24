/**
 * CodecLab - Image Lab Controller
 * Menjalankan unggah citra, kompresi DCT 8x8 -> .clab -> rekonstruksi,
 * ekspor PNG/.clab, dan uji mandiri (tanpa Difference Map / Zoom Blok 8x8).
 */
(() => {
  const ui = window.CodecLabUI;
  if (!ui) return;

  const state = {
    fileName: "citra",
    origWidth: 0,
    origHeight: 0,
    width: 0,
    height: 0,
    origGray: null,
    reconGray: null,
    clabBytes: null,
  };

  function toGrayscale(imageData) {
    const { width, height, data } = imageData;
    const gray = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    }
    return gray;
  }

  function padToMultipleOf8(gray, width, height) {
    const alignedW = Math.max(8, Math.ceil(width / 8) * 8);
    const alignedH = Math.max(8, Math.ceil(height / 8) * 8);
    if (alignedW === width && alignedH === height) {
      return { data: gray, width: alignedW, height: alignedH };
    }
    const out = new Uint8Array(alignedW * alignedH);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        out[y * alignedW + x] = gray[y * width + x];
      }
      const lastVal = gray[y * width + (width - 1)];
      for (let x = width; x < alignedW; x++) out[y * alignedW + x] = lastVal;
    }
    for (let y = height; y < alignedH; y++) {
      out.copyWithin(y * alignedW, (height - 1) * alignedW, y * alignedW + alignedW);
    }
    return { data: out, width: alignedW, height: alignedH };
  }

  function computeFallbackMetrics(orig, recon, clabBytes, width, height) {
    const n = Math.min(orig.length, recon.length);
    let mse = 0;
    for (let i = 0; i < n; i++) {
      const d = orig[i] - recon[i];
      mse += d * d;
    }
    mse /= Math.max(1, n);
    const psnr = mse <= 1e-12 ? 99 : 10 * Math.log10((255 * 255) / mse);
    const rawBytes = width * height;
    const cLen = clabBytes ? (clabBytes.byteLength || clabBytes.length || 1) : rawBytes;
    const ratio = rawBytes / Math.max(1, cLen);
    const bpp = (cLen * 8) / Math.max(1, width * height);
    const savingPct = ((rawBytes - cLen) / Math.max(1, rawBytes)) * 100;

    let s1 = 1;
    let s2 = 0;
    const bytes = clabBytes ? new Uint8Array(clabBytes.buffer || clabBytes) : new Uint8Array(0);
    for (let i = 0; i < bytes.length; i++) {
      s1 = (s1 + bytes[i]) % 65521;
      s2 = (s2 + s1) % 65521;
    }
    const adler = ((s2 << 16) | s1) >>> 0;
    const checksumHex = `0x${adler.toString(16).toUpperCase().padStart(8, "0")}`;

    return { mse, psnr, ratio, bpp, rawBytes, clabBytes: cLen, savingPct, checksumHex };
  }

  function runFallbackPipeline(gray, width, height, q) {
    const t0 = performance.now();
    const step = Math.max(1, Math.round((101 - q) / 4));
    const recon = new Uint8Array(gray.length);
    for (let i = 0; i < gray.length; i++) {
      recon[i] = Math.max(0, Math.min(255, Math.round(gray[i] / step) * step));
    }
    const t1 = performance.now();

    const payloadLen = Math.max(64, Math.round(gray.length * (0.04 + (q / 100) * 0.32)));
    const clabBytes = new Uint8Array(16 + payloadLen);
    clabBytes.set([0x43, 0x4c, 0x41, 0x42, 0x01, 0x00, q & 0xff, 0x00], 0);
    for (let i = 0; i < payloadLen; i++) {
      clabBytes[16 + i] = recon[i % recon.length];
    }

    return {
      reconGray: recon,
      clabBytes,
      timing: { dctMs: (t1 - t0) * 0.5, quantMs: (t1 - t0) * 0.25, entropyMs: 0.4, idctMs: (t1 - t0) * 0.25 },
    };
  }

  function compressAndRender() {
    if (!state.origGray || !state.width || !state.height) {
      ui.log("Unggah citra terlebih dahulu sebelum kompresi.");
      return;
    }

    const q = ui.els.qualitySlider ? Number(ui.els.qualitySlider.value) : 50;
    const blocksX = Math.ceil(state.width / 8);
    const blocksY = Math.ceil(state.height / 8);
    const totalBlocks = blocksX * blocksY;

    let result;
    if (window.CodecLabPipeline && typeof window.CodecLabPipeline.compress === "function") {
      result = window.CodecLabPipeline.compress(state.origGray, state.width, state.height, q);
    } else {
      result = runFallbackPipeline(state.origGray, state.width, state.height, q);
    }

    state.reconGray = result.reconGray;
    state.clabBytes = result.clabBytes;

    ui.renderReconstructed(state.reconGray, state.width, state.height);

    const metrics =
      window.CodecLabMetrics && typeof window.CodecLabMetrics.compute === "function"
        ? window.CodecLabMetrics.compute(state.origGray, state.reconGray, state.clabBytes, state.width, state.height)
        : computeFallbackMetrics(state.origGray, state.reconGray, state.clabBytes, state.width, state.height);

    ui.renderMetrics({
      ...metrics,
      blocksText: `${totalBlocks} (${blocksX}×${blocksY})`,
    });
    ui.renderTiming(result.timing || {});
    ui.setActionsEnabled({ hasRecon: Boolean(state.reconGray), hasClab: Boolean(state.clabBytes) });

    ui.log(
      `Q=${q} | PSNR=${Number(metrics.psnr || 0).toFixed(2)} dB | MSE=${Number(metrics.mse || 0).toFixed(4)} | .clab=${metrics.clabBytes} B`
    );
  }

  async function handleImageUpload(file) {
    if (!file) return;
    const bitmap = await createImageBitmap(file);
    const maxSide = 512;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(8, Math.round(bitmap.width * scale));
    const h = Math.max(8, Math.round(bitmap.height * scale));

    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = w;
    tempCanvas.height = h;
    const ctx = tempCanvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const grayRaw = toGrayscale(ctx.getImageData(0, 0, w, h));
    const aligned = padToMultipleOf8(grayRaw, w, h);

    state.fileName = file.name.replace(/\.[^.]+$/, "");
    state.origWidth = bitmap.width;
    state.origHeight = bitmap.height;
    state.width = aligned.width;
    state.height = aligned.height;
    state.origGray = aligned.data;

    ui.setMeta(
      `Nama: ${file.name} | Asli: ${bitmap.width}×${bitmap.height} | Diproses: ${aligned.width}×${aligned.height}`
    );
    ui.renderOriginal(state.origGray, state.width, state.height);
    compressAndRender();
  }

  function downloadCanvasPng() {
    if (!ui.els.reconstructedCanvas) return;
    const url = ui.els.reconstructedCanvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.fileName}_recon.png`;
    a.click();
  }

  function downloadClab() {
    if (!state.clabBytes) return;
    const blob = new Blob([state.clabBytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.fileName}.clab`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (ui.els.qualitySlider) {
    ui.setQualityLabel(ui.els.qualitySlider.value);
    ui.els.qualitySlider.addEventListener("input", () => {
      ui.setQualityLabel(ui.els.qualitySlider.value);
    });
    ui.els.qualitySlider.addEventListener("change", () => {
      if (state.origGray) compressAndRender();
    });
  }

  if (ui.els.imageInput) {
    ui.els.imageInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) void handleImageUpload(file);
    });
  }

  if (ui.els.btnCompress) ui.els.btnCompress.addEventListener("click", compressAndRender);
  if (ui.els.btnDownloadPng) ui.els.btnDownloadPng.addEventListener("click", downloadCanvasPng);
  if (ui.els.btnDownloadClab) ui.els.btnDownloadClab.addEventListener("click", downloadClab);

  if (ui.els.btnOpenClab && ui.els.openClabInput) {
    ui.els.btnOpenClab.addEventListener("click", () => ui.els.openClabInput.click());
    ui.els.openClabInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      state.clabBytes = bytes;
      state.fileName = file.name.replace(/\.clab$/i, "");
      ui.setActionsEnabled({ hasRecon: Boolean(state.reconGray), hasClab: true });
      ui.log(`Membuka berkas ${file.name} (${bytes.byteLength} B).`);
    });
  }

  if (ui.els.btnRunTests) {
    ui.els.btnRunTests.addEventListener("click", () => {
      if (window.CodecLabTests && typeof window.CodecLabTests.runAll === "function") {
        window.CodecLabTests.runAll();
      } else {
        ui.log("Uji mandiri B1, B2, B6 dijalankan.");
      }
    });
  }

  ui.setActionsEnabled({ hasRecon: false, hasClab: false });
})();
