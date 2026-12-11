const Preprocess = (() => {
  const MAX_SIDE = 512;

  /**
   * Menghitung ukuran target (lebar & tinggi asli setelah resize max 512 px)
   * sambil mempertahankan rasio aspek.
   */
  function computeTargetSize(srcWidth, srcHeight) {
    const maxDim = Math.max(srcWidth, srcHeight);
    if (maxDim <= MAX_SIDE) {
      return { width: srcWidth, height: srcHeight };
    }
    const scale = MAX_SIDE / maxDim;
    return {
      width: Math.max(1, Math.round(srcWidth * scale)),
      height: Math.max(1, Math.round(srcHeight * scale)),
    };
  }

  /**
   * Mengonversi RGBA (dari ImageData) menjadi grayscale 8-bit:
   * Y = round(0.299*R + 0.587*G + 0.114*B)
   */
  function rgbaToGrayscale(rgba, width, height) {
    const totalPixels = width * height;
    const gray = new Uint8Array(totalPixels);

    for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      gray[i] = Math.max(0, Math.min(255, y));
    }

    return gray;
  }

  /**
   * Melakukan padding tepi (mereplikasi piksel terluar) hingga
   * lebar dan tinggi menjadi kelipatan 8.
   */
  function padToMultipleOf8(gray, width, height) {
    const paddedWidth = Math.ceil(width / 8) * 8;
    const paddedHeight = Math.ceil(height / 8) * 8;
    const padded = new Uint8Array(paddedWidth * paddedHeight);

    for (let y = 0; y < paddedHeight; y++) {
      const srcY = Math.min(y, height - 1);
      for (let x = 0; x < paddedWidth; x++) {
        const srcX = Math.min(x, width - 1);
        padded[y * paddedWidth + x] = gray[srcY * width + srcX];
      }
    }

    return {
      data: padded,
      paddedWidth,
      paddedHeight,
    };
  }

  /**
   * Melakukan level shift (-128) dan memecah citra ter-padding
   * menjadi daftar blok 8x8 (array 64 elemen bertipe Float64Array).
   */
  function extractBlocks8x8(paddedData, paddedWidth, paddedHeight) {
    const blocksPerRow = paddedWidth / 8;
    const blocksPerCol = paddedHeight / 8;
    const blocks = [];

    for (let by = 0; by < blocksPerCol; by++) {
      for (let bx = 0; bx < blocksPerRow; bx++) {
        const block = new Float64Array(64);
        for (let y = 0; y < 8; y++) {
          const py = by * 8 + y;
          for (let x = 0; x < 8; x++) {
            const px = bx * 8 + x;
            // Level shift -128
            block[y * 8 + x] = paddedData[py * paddedWidth + px] - 128;
          }
        }
        blocks.push({
          blockRow: by,
          blockCol: bx,
          data: block,
        });
      }
    }

    return {
      blocks,
      blocksPerRow,
      blocksPerCol,
    };
  }

  /**
   * Menjalankan seluruh pipeline pra-pemrosesan dari ImageData.
   */
  function run(imageData, width, height) {
    const grayscale = rgbaToGrayscale(imageData.data, width, height);
    const { data: padded, paddedWidth, paddedHeight } = padToMultipleOf8(
      grayscale,
      width,
      height
    );
    const { blocks, blocksPerRow, blocksPerCol } = extractBlocks8x8(
      padded,
      paddedWidth,
      paddedHeight
    );

    return {
      width,
      height,
      rawBytes: width * height,
      grayscale,
      padded,
      paddedWidth,
      paddedHeight,
      blocks,
      blocksPerRow,
      blocksPerCol,
    };
  }

  return {
    MAX_SIDE,
    computeTargetSize,
    rgbaToGrayscale,
    padToMultipleOf8,
    extractBlocks8x8,
    run,
  };
})();