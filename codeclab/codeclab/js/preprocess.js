// js/preprocess.js

const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/**
 * Konversi ImageData (RGBA) menjadi kanal Y, Cb, Cr (ukuran penuh / 4:4:4)
 * Rumus BT.601 standar (centered di 0 untuk DCT jika diperlukan, atau 0..255).
 */
export function rgbaToYCbCr(imageData) {
  const { width, height, data } = imageData;
  const total = width * height;

  const Y = new Float32Array(total);
  const Cb = new Float32Array(total);
  const Cr = new Float32Array(total);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];

    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

    Y[i] = clampByte(y);
    Cb[i] = clampByte(cb);
    Cr[i] = clampByte(cr);
  }

  return { width, height, Y, Cb, Cr };
}

/**
 * Konversi kanal Y, Cb, Cr kembali ke ImageData (RGBA).
 */
export function ycbcrToRgba(width, height, Y, Cb, Cr) {
  const total = width * height;
  const out = new Uint8ClampedArray(total * 4);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const y = Y[i];
    const cb = Cb[i] - 128;
    const cr = Cr[i] - 128;

    const r = y + 1.402 * cr;
    const g = y - 0.344136 * cb - 0.714136 * cr;
    const b = y + 1.772 * cb;

    out[p] = clampByte(r);
    out[p + 1] = clampByte(g);
    out[p + 2] = clampByte(b);
    out[p + 3] = 255;
  }

  return new ImageData(out, width, height);
}

/**
 * Pad 1 kanal (Float32Array) menjadi kelipatan `blockSize` (default 8)
 * menggunakan edge replication agar artefak blok di tepi minimal.
 */
export function padChannel(src, width, height, blockSize = 8) {
  const paddedW = Math.ceil(width / blockSize) * blockSize;
  const paddedH = Math.ceil(height / blockSize) * blockSize;
  const dst = new Float32Array(paddedW * paddedH);

  for (let y = 0; y < paddedH; y++) {
    const sy = y < height ? y : height - 1;
    for (let x = 0; x < paddedW; x++) {
      const sx = x < width ? x : width - 1;
      dst[y * paddedW + x] = src[sy * width + sx];
    }
  }

  return { data: dst, paddedW, paddedH };
}

/**
 * Crop kembali kanal hasil decode ke ukuran asli (width x height).
 */
export function cropChannel(src, paddedW, width, height) {
  const dst = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowSrc = y * paddedW;
    const rowDst = y * width;
    for (let x = 0; x < width; x++) {
      dst[rowDst + x] = src[rowSrc + x];
    }
  }
  return dst;
}
