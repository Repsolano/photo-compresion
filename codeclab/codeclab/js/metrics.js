const Metrics = (() => {
  function clampByte(val) {
    return Math.max(0, Math.min(255, Math.round(val)));
  }

  /**
   * Menggabungkan blok 8x8 hasil IDCT menjadi citra grayscale 8-bit berukuran asli (W x H),
   * dengan menambah +128, membulatkan, membatasi 0..255, dan memotong padding.
   */
  function reconstructImage(idctBlocks, blocksPerRow, blocksPerCol, origWidth, origHeight) {
    const recon = new Uint8Array(origWidth * origHeight);

    for (let by = 0; by < blocksPerCol; by++) {
      for (let bx = 0; bx < blocksPerRow; bx++) {
        // WAJIB dikali blocksPerRow (bukan blocksPerCol)
        const block = idctBlocks[by * blocksPerRow + bx];
        for (let y = 0; y < 8; y++) {
          const py = by * 8 + y;
          if (py >= origHeight) continue;
          for (let x = 0; x < 8; x++) {
            const px = bx * 8 + x;
            if (px >= origWidth) continue;

            const pixelVal = clampByte(block[y * 8 + x] + 128);
            recon[py * origWidth + px] = pixelVal;
          }
        }
      }
    }

    return recon;
  }
  /**
   * Menghitung MSE dan PSNR (dB) pada area citra asli (W x H).
   */
  function computeMsePsnr(originalGray, reconGray) {
    const n = originalGray.length;
    if (n === 0) return { mse: 0, psnr: Infinity };

    let sumSqError = 0;
    for (let i = 0; i < n; i++) {
      const diff = originalGray[i] - reconGray[i];
      sumSqError += diff * diff;
    }

    const mse = sumSqError / n;
    if (mse === 0) {
      return { mse: 0, psnr: Infinity };
    }

    const psnr = 10 * Math.log10((255 * 255) / mse);
    return { mse, psnr };
  }

  /**
   * Membuat difference map: min(255, k * |asli - rekonstruksi|)
   */
  function computeDifferenceMap(originalGray, reconGray, k = 6) {
    const diffMap = new Uint8Array(originalGray.length);
    for (let i = 0; i < originalGray.length; i++) {
      const absDiff = Math.abs(originalGray[i] - reconGray[i]);
      diffMap[i] = Math.min(255, Math.round(k * absDiff));
    }
    return diffMap;
  }

  return {
    reconstructImage,
    computeMsePsnr,
    computeDifferenceMap,
  };
})();