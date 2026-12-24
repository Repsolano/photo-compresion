// js/quant.js

// Tabel JPEG standar Luminance (8x8)
export const QUANT_LUMA_BASE = new Uint8Array([
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
]);

// Tabel JPEG standar Chrominance (8x8) - lebih agresif untuk Cb & Cr
export const QUANT_CHROMA_BASE = new Uint8Array([
  17, 18, 24, 47, 99, 99, 99, 99,
  18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99,
  47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
]);

export function scaleQuantTable(baseTable, quality) {
  const q = Math.max(1, Math.min(100, quality));
  const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  const out = new Int32Array(64);

  for (let i = 0; i < 64; i++) {
    const val = Math.floor((baseTable[i] * scale + 50) / 100);
    out[i] = Math.max(1, Math.min(255, val));
  }
  return out;
}

export function getQuantTables(quality) {
  return {
    luma: scaleQuantTable(QUANT_LUMA_BASE, quality),
    chroma: scaleQuantTable(QUANT_CHROMA_BASE, quality),
  };
}

export function quantizeBlock(dctBlock, qTable) {
  const out = new Int16Array(64);
  for (let i = 0; i < 64; i++) {
    out[i] = Math.round(dctBlock[i] / qTable[i]);
  }
  return out;
}

export function dequantizeBlock(qBlock, qTable) {
  const out = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    out[i] = qBlock[i] * qTable[i];
  }
  return out;
}
