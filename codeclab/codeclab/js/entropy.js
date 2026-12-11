const Entropy = (() => {
  // 1. Pembangkitan tabel zig-zag 8x8 (64 indeks) secara diagonal
  const ZIGZAG_ORDER = (() => {
    const order = new Uint8Array(64);
    let idx = 0;
    for (let sum = 0; sum <= 14; sum++) {
      if (sum % 2 === 0) {
        // Arah diagonal ke atas-kanan
        for (let r = Math.min(sum, 7); r >= Math.max(0, sum - 7); r--) {
          const c = sum - r;
          order[idx++] = r * 8 + c;
        }
      } else {
        // Arah diagonal ke bawah-kiri
        for (let r = Math.max(0, sum - 7); r <= Math.min(sum, 7); r++) {
          const c = sum - r;
          order[idx++] = r * 8 + c;
        }
      }
    }
    return order;
  })();

  const EOB = 0xff; // Penanda akhir blok (End of Block)

  /**
   * Mengubah blok 8x8 terkuantisasi menjadi vektor 1D 64 elemen berurutan zig-zag.
   */
  function blockToZigzag(quantBlock64) {
    const zz = new Int32Array(64);
    for (let i = 0; i < 64; i++) {
      zz[i] = quantBlock64[ZIGZAG_ORDER[i]];
    }
    return zz;
  }

  /**
   * Mengembalikan vektor zig-zag 64 elemen ke matriks blok 8x8.
   */
  function zigzagToBlock(zz64) {
    const block = new Int32Array(64);
    for (let i = 0; i < 64; i++) {
      block[ZIGZAG_ORDER[i]] = zz64[i];
    }
    return block;
  }

  /**
   * Menulis bilangan bulat bertanda (signed int32) sebagai varint ke array byte.
   */
  function writeSignedVarint(value, outBytes) {
    // Zig-zag bit mapping: 0->0, -1->1, 1->2, -2->3, dst.
    let unsigned = ((value << 1) ^ (value >> 31)) >>> 0;
    while (unsigned >= 0x80) {
      outBytes.push((unsigned & 0x7f) | 0x80);
      unsigned >>>= 7;
    }
    outBytes.push(unsigned & 0x7f);
  }

  /**
   * Membaca varint bertanda dari Uint8Array pada posisi offset tertentu.
   */
  function readSignedVarint(bytes, stateObj) {
    let unsigned = 0;
    let shift = 0;
    while (stateObj.offset < bytes.length) {
      const b = bytes[stateObj.offset++];
      unsigned |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    // Invers zig-zag bit mapping
    const signed = (unsigned >>> 1) ^ -(unsigned & 1);
    return signed;
  }

  /**
   * Encode seluruh daftar blok terkuantisasi (Int32Array[64]) menjadi Uint8Array payload.
   */
  function encodeBlocks(quantBlocks) {
    const outBytes = [];
    let prevDc = 0;

    for (let b = 0; b < quantBlocks.length; b++) {
      const zz = blockToZigzag(quantBlocks[b]);

      // DPCM untuk koefisien DC (indeks 0)
      const dcDiff = zz[0] - prevDc;
      prevDc = zz[0];
      writeSignedVarint(dcDiff, outBytes);

      // RLE untuk 63 koefisien AC (indeks 1..63)
      let zeroRun = 0;
      for (let i = 1; i < 64; i++) {
        const ac = zz[i];
        if (ac === 0) {
          zeroRun++;
        } else {
          outBytes.push(zeroRun); // Maksimal 62, aman dari 0xFF
          writeSignedVarint(ac, outBytes);
          zeroRun = 0;
        }
      }

      // Akhiri blok dengan EOB (0xFF)
      outBytes.push(EOB);
    }

    return new Uint8Array(outBytes);
  }

  /**
   * Decode Uint8Array payload kembali menjadi daftar blok terkuantisasi (Int32Array[64]).
   */
  function decodeBlocks(payloadBytes, totalBlocks) {
    const blocks = [];
    const reader = { offset: 0 };
    let prevDc = 0;

    for (let b = 0; b < totalBlocks; b++) {
      const zz = new Int32Array(64);

      // Baca DPCM DC
      const dcDiff = readSignedVarint(payloadBytes, reader);
      const dcVal = prevDc + dcDiff;
      prevDc = dcVal;
      zz[0] = dcVal;

      // Baca pasangan RLE hingga ketemu EOB (0xFF)
      let idx = 1;
      while (reader.offset < payloadBytes.length) {
        const marker = payloadBytes[reader.offset++];
        if (marker === EOB) {
          break;
        }
        const zeroRun = marker;
        idx += zeroRun;
        const acVal = readSignedVarint(payloadBytes, reader);
        if (idx < 64) {
          zz[idx++] = acVal;
        }
      }

      blocks.push(zigzagToBlock(zz));
    }

    return blocks;
  }

  /**
   * Menghitung checksum Adler-32 atas Uint8Array payload.
   */
  function computeAdler32(bytes) {
    const MOD_ADLER = 65521;
    let a = 1;
    let b = 0;

    for (let i = 0; i < bytes.length; i++) {
      a = (a + bytes[i]) % MOD_ADLER;
      b = (b + a) % MOD_ADLER;
    }

    return ((b << 16) | a) >>> 0;
  }

  return {
    ZIGZAG_ORDER,
    EOB,
    blockToZigzag,
    zigzagToBlock,
    encodeBlocks,
    decodeBlocks,
    computeAdler32,
  };
})();