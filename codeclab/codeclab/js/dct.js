const DCT = (() => {
  const N = 8;

  // Matriks C (64 elemen, row-major) dan transposenya CT (64 elemen)
  const C = new Float64Array(64);
  const CT = new Float64Array(64);

  for (let u = 0; u < N; u++) {
    const alpha = u === 0 ? Math.sqrt(1 / 8) : Math.sqrt(2 / 8);
    for (let x = 0; x < N; x++) {
      const val = alpha * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      C[u * N + x] = val;
      CT[x * N + u] = val;
    }
  }

  /**
   * Perkalian dua matriks 8x8 (keduanya array 64 elemen, row-major):
   * out = A * B
   */
  function mul8x8(A, B) {
    const out = new Float64Array(64);
    for (let i = 0; i < N; i++) {
      const rowOffset = i * N;
      for (let j = 0; j < N; j++) {
        let sum = 0;
        for (let k = 0; k < N; k++) {
          sum += A[rowOffset + k] * B[k * N + j];
        }
        out[rowOffset + j] = sum;
      }
    }
    return out;
  }

  /**
   * Forward DCT 2D 8x8 separabel: F = C * block * C^T
   */
  function forward2D(block64) {
    const temp = mul8x8(C, block64);
    return mul8x8(temp, CT);
  }

  /**
   * Inverse DCT 2D 8x8 separabel: B = C^T * coeff * C
   */
  function inverse2D(coeff64) {
    const temp = mul8x8(CT, coeff64);
    return mul8x8(temp, C);
  }

  return {
    N,
    C,
    CT,
    forward2D,
    inverse2D,
  };
})();