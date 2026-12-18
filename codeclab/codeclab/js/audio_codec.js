const AudioCodec = (() => {
  const FRAME_SIZE = 512;
  const MAGIC = "CLBA";
  const VERSION = 1;
  const HEADER_SIZE = 14;

  function toMono(audioBuffer, targetRate = 16000) {
    const srcRate = audioBuffer.sampleRate;
    const chCount = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;
    const monoSrc = new Float32Array(length);

    for (let c = 0; c < chCount; c++) {
      const chData = audioBuffer.getChannelData(c);
      for (let i = 0; i < length; i++) {
        monoSrc[i] += chData[i] / chCount;
      }
    }

    if (srcRate === targetRate) {
      return { samples: monoSrc, sampleRate: targetRate };
    }

    const ratio = srcRate / targetRate;
    const outLen = Math.max(1, Math.floor(length / ratio));
    const out = new Float32Array(outLen);

    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = monoSrc[idx] || 0;
      const s1 = monoSrc[Math.min(idx + 1, length - 1)] || 0;
      out[i] = s0 + (s1 - s0) * frac;
    }

    return { samples: out, sampleRate: targetRate };
  }

  function compressAdaptiveDelta(samples, q = 50) {
    const validQ = Math.max(1, Math.min(100, Math.round(q)));
    const stepBase = Math.max(0.0015, (101 - validQ) * 0.0008);
    const frames = Math.ceil(samples.length / FRAME_SIZE);
    const out = [];
    let prev = 0;
    let silentFrames = 0;

    for (let f = 0; f < frames; f++) {
      const start = f * FRAME_SIZE;
      const end = Math.min(samples.length, start + FRAME_SIZE);
      let energySq = 0;

      for (let i = start; i < end; i++) {
        energySq += samples[i] * samples[i];
      }
      const rms = Math.sqrt(energySq / Math.max(1, end - start));

      if (rms < stepBase * 0.65) {
        out.push(0); // frame senyap (silence gate)
        silentFrames++;
        continue;
      }

      out.push(1); // frame delta adaptif
      const step = Math.max(stepBase, rms * 0.18);
      const stepQ = Math.min(65535, Math.max(1, Math.round(step * 1e6)));
      out.push(stepQ & 0xff, (stepQ >>> 8) & 0xff);

      for (let i = start; i < end; i++) {
        const diff = samples[i] - prev;
        const qVal = Math.max(-127, Math.min(127, Math.round(diff / step)));
        prev += qVal * step;
        out.push(qVal + 128);
      }
    }

    return {
      payload: new Uint8Array(out),
      frames,
      silentFrames,
    };
  }

  function decompressAdaptiveDelta(payload, totalSamples) {
    const recon = new Float32Array(totalSamples);
    let offset = 0;
    let outIdx = 0;
    let prev = 0;

    while (offset < payload.length && outIdx < totalSamples) {
      const flag = payload[offset++];
      const count = Math.min(FRAME_SIZE, totalSamples - outIdx);

      if (flag === 0) {
        outIdx += count;
        prev *= 0.4;
        continue;
      }

      if (offset + 1 >= payload.length) break;
      const stepQ = payload[offset] | (payload[offset + 1] << 8);
      offset += 2;
      const step = Math.max(1e-6, stepQ / 1e6);

      for (let i = 0; i < count && offset < payload.length; i++) {
        const qVal = payload[offset++] - 128;
        prev += qVal * step;
        recon[outIdx++] = Math.max(-1, Math.min(1, prev));
      }
    }

    return recon;
  }

  function packClaba(sampleRate, q, totalSamples, payloadBytes) {
    const checksum = Entropy.computeAdler32(payloadBytes);
    const buffer = new ArrayBuffer(HEADER_SIZE + payloadBytes.length);
    const view = new DataView(buffer);
    const out = new Uint8Array(buffer);

    for (let i = 0; i < 4; i++) out[i] = MAGIC.charCodeAt(i);
    view.setUint8(4, VERSION);
    view.setUint16(5, sampleRate, true);
    view.setUint8(7, q);
    view.setUint32(8, totalSamples, true);
    view.setUint32(12, checksum, false); // big-endian Adler-32

    out.set(payloadBytes, HEADER_SIZE);
    return { fileBytes: out, checksum };
  }

  function unpackClaba(arrayBuffer) {
    if (arrayBuffer.byteLength < HEADER_SIZE) {
      throw new Error("Berkas .claba terlalu pendek.");
    }
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== MAGIC) {
      throw new Error(`Magic .claba tidak valid: ${magic}`);
    }
    const version = view.getUint8(4);
    if (version !== VERSION) {
      throw new Error(`Versi .claba tidak didukung: ${version}`);
    }
    const sampleRate = view.getUint16(5, true);
    const q = view.getUint8(7);
    const totalSamples = view.getUint32(8, true);
    const expectedChecksum = view.getUint32(12, false);
    const payload = bytes.slice(HEADER_SIZE);
    const actualChecksum = Entropy.computeAdler32(payload);

    if (actualChecksum !== expectedChecksum) {
      throw new Error("Checksum Adler-32 .claba tidak cocok (berkas rusak).");
    }

    return { sampleRate, q, totalSamples, payload, checksum: actualChecksum, totalBytes: bytes.length };
  }

  function computeSnrDb(orig, recon) {
    let sig = 0;
    let noise = 0;
    const n = Math.min(orig.length, recon.length);
    for (let i = 0; i < n; i++) {
      const d = orig[i] - recon[i];
      sig += orig[i] * orig[i];
      noise += d * d;
    }
    if (noise === 0) return Infinity;
    return 10 * Math.log10(Math.max(1e-12, sig) / Math.max(1e-12, noise));
  }

  function samplesToWavBlob(samples, sampleRate) {
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numSamples * 2, true);

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    return new Blob([buffer], { type: "audio/wav" });
  }

  return {
    FRAME_SIZE,
    toMono,
    compressAdaptiveDelta,
    decompressAdaptiveDelta,
    packClaba,
    unpackClaba,
    computeSnrDb,
    samplesToWavBlob,
  };
})();
