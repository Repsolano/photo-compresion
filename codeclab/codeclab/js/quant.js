const Quant = (() => {
  // Matriks kuantisasi luminans standar 8x8
  const BASE_LUMA = new Uint8Array([
    16, 11, 10, 16, 24, 40, 51, 61,
    12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56,
    14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77,
    24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101,
    72, 92, 95, 98, 112, 100, 103, 99,
  ]);

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  /**
   * Membangun matriks kuantisasi Qs (64 elemen) berdasarkan faktor kualitas Q (1..100).
   * S = 5000 / Q untuk Q < 50; S = 200 - 2*Q untuk Q >= 50.
   * Qs[i] = clamp(floor((BASE_LUMA[i] * S + 50) / 100), 1, 255).
   */
  function buildQuantMatrix(q) {
    const validQ = clamp(Math.round(q), 1, 100);
    const scale = validQ < 50 ? 5000 / validQ : 200 - 2 * validQ;
    const qMatrix = new Uint8Array(64);

    for (let i = 0; i < 64; i++) {
      const scaled = Math.floor((BASE_LUMA[i] * scale + 50) / 100);
      qMatrix[i] = clamp(scaled, 1, 255);
    }

    return qMatrix;
  }

  /**
   * Kuantisasi koefisien DCT: q = round(F / Qs)
   */
  function quantizeBlock(dct64, qMatrix) {
    const quantized = new Int32Array(64);
    for (let i = 0; i < 64; i++) {
      quantized[i] = Math.round(dct64[i] / qMatrix[i]);
    }
    return quantized;
  }

  /**
   * Dekuantisasi koefisien: F_hat = q * Qs
   */
  function dequantizeBlock(quant64, qMatrix) {
    const dequantized = new Float64Array(64);
    for (let i = 0; i < 64; i++) {
      dequantized[i] = quant64[i] * qMatrix[i];
    }
    return dequantized;
  }

  return {
    BASE_LUMA,
    buildQuantMatrix,
    quantizeBlock,
    dequantizeBlock,
  };
})();