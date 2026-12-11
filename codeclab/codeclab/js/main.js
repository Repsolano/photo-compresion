(() => {
  const state = {
    currentImage: null,
    fileName: "",
    q: 50,
    preprocessed: null,
    dctCache: null,
    lastDctMs: 0,
    lastQuantBlocks: null,
    lastReconIdctBlocks: null,
    lastClabBytes: null,
  };

  function formatMatrix8x8(arr, digits = 0) {
    const lines = [];
    for (let r = 0; r < 8; r++) {
      const row = [];
      for (let c = 0; c < 8; c++) {
        const val = arr[r * 8 + c];
        row.push((digits > 0 ? val.toFixed(digits) : String(Math.round(val))).padStart(6, " "));
      }
      lines.push(row.join(" "));
    }
    return lines.join("\n");
  }

  function loadImageFile(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const target = Preprocess.computeTargetSize(img.width, img.height);
        state.currentImage = img;
        state.fileName = file.name.replace(/\.[^.]+$/, "");
        state.dctCache = null;

        UI.setFileInfo(
          `Nama: ${file.name} | Asli: ${img.width}×${img.height} | Diproses: ${target.width}×${target.height}`
        );
        UI.log(`Citra "${file.name}" dimuat (${target.width}×${target.height} px).`);
        runFullPipeline(true);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }

  function runFullPipeline(recomputeDct = true) {
    if (!state.currentImage) return;

    let preprocessMs = 0;

    if (recomputeDct || !state.preprocessed || !state.dctCache) {
      const target = Preprocess.computeTargetSize(
        state.currentImage.width,
        state.currentImage.height
      );

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = target.width;
      tempCanvas.height = target.height;
      const ctx = tempCanvas.getContext("2d");
      ctx.drawImage(state.currentImage, 0, 0, target.width, target.height);
      const imageData = ctx.getImageData(0, 0, target.width, target.height);

      const tPre0 = performance.now();
      state.preprocessed = Preprocess.run(imageData, target.width, target.height);
      preprocessMs = performance.now() - tPre0;

      UI.drawGrayscaleToCanvas(
        UI.els.originalCanvas,
        state.preprocessed.grayscale,
        state.preprocessed.width,
        state.preprocessed.height
      );
      UI.updatePreprocessMetrics(state.preprocessed);

      const tDct0 = performance.now();
      state.dctCache = state.preprocessed.blocks.map((b) => DCT.forward2D(b.data));
      state.lastDctMs = performance.now() - tDct0;
    }

    const { width, height, blocksPerRow, blocksPerCol, grayscale, rawBytes } = state.preprocessed;
    const qMatrix = Quant.buildQuantMatrix(state.q);

    // 1. Kuantisasi
    const tQuant0 = performance.now();
    const quantBlocks = state.dctCache.map((dctBlock) =>
      Quant.quantizeBlock(dctBlock, qMatrix)
    );
    const quantMs = performance.now() - tQuant0;

    // 2. Entropy coding & pengemasan .clab
    const tEnt0 = performance.now();
    const payloadBytes = Entropy.encodeBlocks(quantBlocks);
    const { fileBytes, checksum } = ClabFormat.pack(width, height, state.q, payloadBytes);
    const decodedQuantBlocks = Entropy.decodeBlocks(payloadBytes, quantBlocks.length);
    const entropyMs = performance.now() - tEnt0;

    // 3. Dekuantisasi & IDCT
    const dequantBlocks = decodedQuantBlocks.map((qBlock) =>
      Quant.dequantizeBlock(qBlock, qMatrix)
    );

    const tIdct0 = performance.now();
    const idctBlocks = dequantBlocks.map((dqBlock) => DCT.inverse2D(dqBlock));
    const idctMs = performance.now() - tIdct0;

    // 4. Rekonstruksi & Metrik
    const reconGray = Metrics.reconstructImage(
      idctBlocks,
      blocksPerRow,
      blocksPerCol,
      width,
      height
    );
    const { mse, psnr } = Metrics.computeMsePsnr(grayscale, reconGray);
    const diffMap = Metrics.computeDifferenceMap(grayscale, reconGray, 6);

    state.lastQuantBlocks = quantBlocks;
    state.lastReconIdctBlocks = idctBlocks;
    state.lastClabBytes = fileBytes;

    UI.drawGrayscaleToCanvas(UI.els.reconstructedCanvas, reconGray, width, height);
    UI.drawGrayscaleToCanvas(UI.els.diffCanvas, diffMap, width, height);
    UI.updateQualityMetrics(mse, psnr);
    UI.updateCompressionMetrics(rawBytes, fileBytes.length, width, height, checksum);
    UI.setControlsEnabled(true, true, true);
    UI.setStageTimings({
      preprocess: recomputeDct ? preprocessMs : null,
      dct: state.lastDctMs,
      quant: quantMs,
      entropy: entropyMs,
      idct: idctMs,
    });

    // Update zoom blok aktif
    updateBlockZoomAndInspect(false);

    const psnrText = Number.isFinite(psnr) ? `${psnr.toFixed(2)} dB` : "INF";
    UI.log(
      `Q=${state.q} | PSNR=${psnrText} | MSE=${mse.toFixed(2)} | .clab=${fileBytes.length} B (${(rawBytes / fileBytes.length).toFixed(2)}:1)`
    );
  }

  function updateBlockZoomAndInspect(openPanel = true) {
    if (!state.preprocessed || !state.lastReconIdctBlocks) return;
    const { blocksPerRow, blocksPerCol, blocks } = state.preprocessed;

    const row = Math.max(0, Math.min(blocksPerCol - 1, Number(UI.els.blockRowInput.value) || 0));
    const col = Math.max(0, Math.min(blocksPerRow - 1, Number(UI.els.blockColInput.value) || 0));
    UI.els.blockRowInput.value = String(row);
    UI.els.blockColInput.value = String(col);

    const idx = row * blocksPerRow + col;
    const shiftedOrig = blocks[idx].data;
    const idctRecon = state.lastReconIdctBlocks[idx];

    const orig8x8 = new Uint8Array(64);
    const recon8x8 = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      orig8x8[i] = Math.max(0, Math.min(255, Math.round(shiftedOrig[i] + 128)));
      recon8x8[i] = Math.max(0, Math.min(255, Math.round(idctRecon[i] + 128)));
    }

    UI.drawZoomComparison(orig8x8, recon8x8, row, col);

    if (openPanel) {
      const dctBlock = state.dctCache[idx];
      const quantBlock = state.lastQuantBlocks[idx];
      const prevDc = idx > 0 ? state.lastQuantBlocks[idx - 1][0] : 0;
      const { bytes, zigzag } = Entropy.encodeSingleBlock(quantBlock, prevDc);
      const hexBytes = Array.from(bytes)
        .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
        .join(" ");

      const report = [
        `[1] Piksel Asli (0..255):\n${formatMatrix8x8(orig8x8, 0)}`,
        `\n[2] Koefisien DCT 2D:\n${formatMatrix8x8(dctBlock, 1)}`,
        `\n[3] Koefisien Terkuantisasi (Q=${state.q}):\n${formatMatrix8x8(quantBlock, 0)}`,
        `\n[4] Urutan Zig-zag (64 elemen):\n${Array.from(zigzag).join(", ")}`,
        `\n[5] Byte Payload Blok (${bytes.length} byte, DC_sebelumnya=${prevDc}):\n${hexBytes}`,
      ].join("\n");

      UI.showBlockInspection(`Inspeksi Blok [Baris ${row}, Kolom ${col}] (Indeks #${idx})`, report);
    }
  }

  function downloadClabFile() {
    if (!state.lastClabBytes) return;
    const blob = new Blob([state.lastClabBytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const outName = `${state.fileName || "citra"}_q${state.q}.clab`;
    a.href = url;
    a.download = outName;
    a.click();
    URL.revokeObjectURL(url);
    UI.log(`Berkas "${outName}" diunduh (${state.lastClabBytes.length} byte).`);
  }

  function downloadReconstructedPng() {
    if (!UI.els.reconstructedCanvas || UI.els.reconstructedCanvas.width === 0) return;
    const dataUrl = UI.els.reconstructedCanvas.toDataURL("image/png");
    const a = document.createElement("a");
    const outName = `${state.fileName || "citra"}_recon_q${state.q}.png`;
    a.href = dataUrl;
    a.download = outName;
    a.click();
    UI.log(`Citra rekonstruksi "${outName}" diunduh.`);
  }

  function openClabFile(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = ClabFormat.unpack(event.target.result);
        const blocksPerRow = Math.ceil(parsed.width / 8);
        const blocksPerCol = Math.ceil(parsed.height / 8);
        const totalBlocks = blocksPerRow * blocksPerCol;

        const quantBlocks = Entropy.decodeBlocks(parsed.payloadBytes, totalBlocks);
        const qMatrix = Quant.buildQuantMatrix(parsed.q);
        const idctBlocks = quantBlocks.map((qb) =>
          DCT.inverse2D(Quant.dequantizeBlock(qb, qMatrix))
        );
        const reconGray = Metrics.reconstructImage(
          idctBlocks,
          blocksPerRow,
          blocksPerCol,
          parsed.width,
          parsed.height
        );

        state.q = parsed.q;
        state.fileName = file.name.replace(/\.[^.]+$/, "");
        UI.setQDisplay(parsed.q);
        UI.setFileInfo(
          `Berkas .clab: ${file.name} | Resolusi: ${parsed.width}×${parsed.height} | Q=${parsed.q}`
        );
        UI.drawGrayscaleToCanvas(UI.els.reconstructedCanvas, reconGray, parsed.width, parsed.height);
        UI.updateCompressionMetrics(
          parsed.width * parsed.height,
          parsed.totalBytes,
          parsed.width,
          parsed.height,
          parsed.checksum
        );
        UI.els.metricBlocks.textContent = `${totalBlocks} (${blocksPerRow}×${blocksPerCol})`;
        UI.setControlsEnabled(Boolean(state.currentImage), false, true);

        // Jika citra asli yang sama masih dimuat, hitung PSNR perbandingan (Bukti B5)
        if (
          state.preprocessed &&
          state.preprocessed.width === parsed.width &&
          state.preprocessed.height === parsed.height
        ) {
          const { mse, psnr } = Metrics.computeMsePsnr(state.preprocessed.grayscale, reconGray);
          UI.updateQualityMetrics(mse, psnr);
          UI.log(
            `[B5] Buka "${file.name}" sukses | Checksum OK | PSNR vs citra asli = ${psnr.toFixed(2)} dB`
          );
        } else {
          UI.updateQualityMetrics(null, null);
          UI.log(
            `Buka "${file.name}" sukses (${parsed.width}×${parsed.height}, Q=${parsed.q}, Checksum OK).`
          );
        }
      } catch (err) {
        UI.log(`[DITOLAK] Gagal membuka "${file.name}": ${err.message}`);
        alert(`Berkas .clab ditolak:\n${err.message}`);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  // Event Listeners
  UI.els.imageInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) loadImageFile(file);
  });

  UI.els.qSlider.addEventListener("input", (e) => {
    state.q = Number(e.target.value);
    UI.setQDisplay(state.q);
    runFullPipeline(false);
  });

  UI.els.processBtn.addEventListener("click", () => runFullPipeline(true));
  UI.els.downloadClabBtn.addEventListener("click", downloadClabFile);
  UI.els.downloadPngBtn.addEventListener("click", downloadReconstructedPng);

  UI.els.openClabBtn.addEventListener("click", () => {
    UI.els.clabFileInput.value = "";
    UI.els.clabFileInput.click();
  });

  UI.els.clabFileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) openClabFile(file);
  });

  UI.els.inspectBlockBtn.addEventListener("click", () => updateBlockZoomAndInspect(true));
  UI.els.closeInspectBtn.addEventListener("click", () => {
    UI.els.inspectPanel.classList.add("hidden");
  });

  UI.els.runTestsBtn.addEventListener("click", () => {
    const results = SelfTests.runAll();
    results.forEach((r) => {
      UI.log(`[UJI ${r.passed ? "PASS" : "FAIL"}] ${r.name} -> ${r.detail}`);
    });
  });
})();