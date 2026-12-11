const SelfTests = (() => {
  /**
   * B1: Kebenaran DCT/IDCT (blok acak tanpa kuantisasi & blok konstan 200 -> shift 72).
   */
  function testB1() {
    // 1) Blok acak
    const randomBlock = new Float64Array(64);
    for (let i = 0; i < 64; i++) {
      randomBlock[i] = Math.floor(Math.random() * 256) - 128;
    }
    const dctRand = DCT.forward2D(randomBlock);
    const idctRand = DCT.inverse2D(dctRand);

    let maxErr = 0;
    for (let i = 0; i < 64; i++) {
      const err = Math.abs(randomBlock[i] - idctRand[i]);
      if (err > maxErr) maxErr = err;
    }

    // 2) Blok konstan bernilai 200 -> setelah level shift -128 menjadi 72 -> DC = 8 * 72 = 576
    const constBlock = new Float64Array(64).fill(72);
    const dctConst = DCT.forward2D(constBlock);
    const dcErr = Math.abs(dctConst[0] - 576);
    let maxAc = 0;
    for (let i = 1; i < 64; i++) {
      if (Math.abs(dctConst[i]) > maxAc) maxAc = Math.abs(dctConst[i]);
    }

    const passed = maxErr < 1e-6 && dcErr < 1e-6 && maxAc < 1e-6;
    return {
      name: "B1 (DCT-IDCT & Blok Konstan 200)",
      passed,
      detail: `maxErr=${maxErr.toExponential(2)}, DC_const=${dctConst[0].toFixed(2)}, maxAC=${maxAc.toExponential(2)}`,
    };
  }

  /**
   * B2: Round-trip entropy coding lossless pada Q = 10, 50, 90.
   */
  function testB2() {
    const testQs = [10, 50, 90];
    const sampleBlocks = [];
    for (let b = 0; b < 16; b++) {
      const blk = new Float64Array(64);
      for (let i = 0; i < 64; i++) {
        blk[i] = Math.sin(b * 7 + i * 3) * 120;
      }
      sampleBlocks.push(DCT.forward2D(blk));
    }

    let totalMismatches = 0;
    for (const q of testQs) {
      const qMat = Quant.buildQuantMatrix(q);
      const quantBlocks = sampleBlocks.map((b) => Quant.quantizeBlock(b, qMat));
      const payload = Entropy.encodeBlocks(quantBlocks);
      const decoded = Entropy.decodeBlocks(payload, quantBlocks.length);

      for (let b = 0; b < quantBlocks.length; b++) {
        for (let i = 0; i < 64; i++) {
          if (quantBlocks[b][i] !== decoded[b][i]) totalMismatches++;
        }
      }
    }

    return {
      name: "B2 (Round-trip Entropy Q=10,50,90)",
      passed: totalMismatches === 0,
      detail: `selisih_koefisien=${totalMismatches}`,
    };
  }

  /**
   * B6: Verifikasi integritas checksum Adler-32 saat 1 byte payload diubah.
   */
  function testB6() {
    const dummyPayload = new Uint8Array([12, 34, 56, 78, 0xff]);
    const { fileBytes } = ClabFormat.pack(8, 8, 50, dummyPayload);

    // Ubah 1 byte pada payload (offset 15)
    const corrupted = new Uint8Array(fileBytes);
    corrupted[15] ^= 0x01;

    let rejected = false;
    try {
      ClabFormat.unpack(corrupted.buffer);
    } catch (e) {
      rejected = true;
    }

    return {
      name: "B6 (Integritas Checksum .clab)",
      passed: rejected,
      detail: rejected ? "Berkas rusak ditolak decoder" : "GAGAL mendeteksi kerusakan",
    };
  }

  function runAll() {
    return [testB1(), testB2(), testB6()];
  }

  return { runAll };
})();