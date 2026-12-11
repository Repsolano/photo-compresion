const ClabFormat = (() => {
  const HEADER_SIZE = 14;
  const MAGIC = "CLAB";
  const VERSION = 1;

  /**
   * Mengemas header 14 byte + payload ke dalam satu Uint8Array berkas .clab.
   */
  function pack(width, height, q, payloadBytes) {
    const checksum = Entropy.computeAdler32(payloadBytes);
    const buffer = new ArrayBuffer(HEADER_SIZE + payloadBytes.length);
    const view = new DataView(buffer);
    const out = new Uint8Array(buffer);

    // Offset 0..3: "CLAB"
    for (let i = 0; i < 4; i++) {
      out[i] = MAGIC.charCodeAt(i);
    }
    // Offset 4: Versi = 1
    view.setUint8(4, VERSION);
    // Offset 5..6: Lebar W (uint16 little-endian)
    view.setUint16(5, width, true);
    // Offset 7..8: Tinggi H (uint16 little-endian)
    view.setUint16(7, height, true);
    // Offset 9: Faktor kualitas Q (1..100)
    view.setUint8(9, q);
    // Offset 10..13: Checksum Adler-32 payload (uint32 little-endian)
    view.setUint32(10, checksum, true);

    // Offset 14+: Payload
    out.set(payloadBytes, HEADER_SIZE);

    return { fileBytes: out, checksum };
  }

  /**
   * Mem-parsing & memverifikasi berkas .clab (header + checksum Adler-32).
   */
  function unpack(arrayBuffer) {
    if (arrayBuffer.byteLength < HEADER_SIZE) {
      throw new Error("Berkas terlalu pendek (< 14 byte header).");
    }

    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    const magicStr = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magicStr !== MAGIC) {
      throw new Error(`Tanda format salah: "${magicStr}" (seharusnya "CLAB").`);
    }

    const version = view.getUint8(4);
    if (version !== VERSION) {
      throw new Error(`Versi format tidak didukung: ${version}.`);
    }

    const width = view.getUint16(5, true);
    const height = view.getUint16(7, true);
    const q = view.getUint8(9);
    const expectedChecksum = view.getUint32(10, true);

    const payloadBytes = bytes.slice(HEADER_SIZE);
    const actualChecksum = Entropy.computeAdler32(payloadBytes);

    if (actualChecksum !== expectedChecksum) {
      throw new Error(
        `Checksum tidak cocok! Header: 0x${expectedChecksum.toString(16).padStart(8, "0")}, Terhitung: 0x${actualChecksum.toString(16).padStart(8, "0")}.`
      );
    }

    return {
      version,
      width,
      height,
      q,
      checksum: actualChecksum,
      payloadBytes,
      totalBytes: bytes.length,
    };
  }

  return { HEADER_SIZE, MAGIC, VERSION, pack, unpack };
})();