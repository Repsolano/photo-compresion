/**
 * CodecLab - Audio Codec (.claba)
 * Adaptive Delta + Silence Gate + FNV-1a Checksum
 * Mengekspos global window.AudioCodec (serta alias kompatibel).
 */
(() => {
  const MAGIC = [0x43, 0x4c, 0x41, 0x42, 0x41, 0x01, 0x00, 0x00]; // "CLABA\x01\x00\x00"
  const HEADER_SIZE = 24;
  const FRAME_SIZE = 512;
  const HOP_SIZE = 256;
  const SPEC_BINS = 64;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function fnv1a32(bytes) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function computeSpectralFrames(samples, sampleRate = 16000, bins = SPEC_BINS) {
    if (!samples || !samples.length) return [];
    const frames = [];
    const nyquist = sampleRate / 2;

    for (let start = 0; start < samples.length; start += HOP_SIZE) {
      const end = Math.min(samples.length, start + FRAME_SIZE);
      const len = Math.max(1, end - start);
      const row = new Float32Array(bins);

      for (let b = 0; b < bins; b++) {
        const fRatio = (b + 0.5) / bins;
        const freq = Math.max(40, Math.min(nyquist * 0.95, fRatio * nyquist));
        const omega = (2 * Math.PI * freq) / sampleRate;

        let re = 0;
        let im = 0;
        const stride = len > 256 ? 2 : 1;
        let count = 0;

        for (let i = 0; i < len; i += stride) {
          const s = samples[start + i];
          const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, len - 1));
          const x = s * win;
          const phase = omega * i;
          re += x * Math.cos(phase);
          im -= x * Math.sin(phase);
          count++;
        }

        const mag = Math.sqrt(re * re + im * im) / Math.max(1, count);
        const tilt = 0.75 + 0.55 * (1 - fRatio * 0.5);
        row[b] = mag * tilt;
      }

      frames.push(row);
      if (end >= samples.length) break;
    }

    return frames;
  }

  function computeSnrDb(orig, recon) {
    const n = Math.min(orig.length, recon.length);
    if (!n) return 0;
    let sig = 0;
    let err = 0;
    for (let i = 0; i < n; i++) {
      const o = orig[i];
      const r = recon[i];
      sig += o * o;
      const d = o - r;
      err += d * d;
    }
    if (err <= 1e-12) return 60;
    return 10 * Math.log10(Math.max(sig, 1e-12) / err);
  }

  function compress(samples, sampleRate = 16000, quality = 50) {
    const input = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
    const sr = Number(sampleRate) || 16000;
    const q = clamp(Number(quality) || 50, 1, 100);

    const totalFrames = Math.max(1, Math.ceil(input.length / FRAME_SIZE));
    const reconSamples = new Float32Array(input.length);
    const gatedFlags = new Array(totalFrames).fill(false);
    const deltas = new Int8Array(input.length);

    const gateThreshold = 0.004 + ((100 - q) / 100) * 0.022;
    const baseStep = 0.0005 + Math.pow((100 - q) / 100, 1.5) * 0.035;

    let gatedFrames = 0;
    let prev = 0;
    let step = baseStep;

    for (let f = 0; f < totalFrames; f++) {
      const start = f * FRAME_SIZE;
      const end = Math.min(input.length, start + FRAME_SIZE);

      let sumSq = 0;
      for (let i = start; i < end; i++) sumSq += input[i] * input[i];
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));

      if (rms < gateThreshold) {
        gatedFlags[f] = true;
        gatedFrames++;
        for (let i = start; i < end; i++) {
          reconSamples[i] = 0;
          deltas[i] = 0;
        }
        prev = 0;
        step = baseStep;
        continue;
      }

      for (let i = start; i < end; i++) {
        const diff = input[i] - prev;
        const code = clamp(Math.round(diff / Math.max(1e-6, step)), -127, 127);
        deltas[i] = code;

        prev = clamp(prev + code * step, -1, 1);
        reconSamples[i] = prev;

        const mag = Math.abs(code);
        if (mag > 6) {
          step = clamp(step * 1.22, baseStep * 0.25, baseStep * 6);
        } else if (mag <= 1) {
          step = clamp(step * 0.85, baseStep * 0.25, baseStep * 6);
        }
      }
    }

    const clabaBytes = new Uint8Array(HEADER_SIZE + totalFrames + deltas.length);
    clabaBytes.set(MAGIC, 0);

    const view = new DataView(clabaBytes.buffer);
    view.setUint32(8, sr, true);
    view.setUint32(12, input.length, true);
    view.setUint32(16, totalFrames, true);
    view.setUint16(20, q, true);
    view.setUint16(22, FRAME_SIZE, true);

    for (let f = 0; f < totalFrames; f++) {
      clabaBytes[HEADER_SIZE + f] = gatedFlags[f] ? 1 : 0;
    }
    for (let i = 0; i < deltas.length; i++) {
      clabaBytes[HEADER_SIZE + totalFrames + i] = deltas[i] & 0xff;
    }

    const checksum = fnv1a32(clabaBytes);
    const origBytes = Math.max(1, input.length * 2);
    const ratio = origBytes / Math.max(1, clabaBytes.byteLength);
    const snrDb = computeSnrDb(input, reconSamples);

    const origFrames = computeSpectralFrames(input, sr, SPEC_BINS);
    const reconFrames = computeSpectralFrames(reconSamples, sr, SPEC_BINS);

    return {
      sampleRate: sr,
      quality: q,
      reconSamples,
      clabaBytes,
      gatedFlags,
      gatedFrames,
      totalFrames,
      snrDb,
      ratio,
      checksum,
      origFrames,
      reconFrames,
    };
  }

  function decodeClaba(bytes) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (buf.byteLength < HEADER_SIZE) {
      throw new Error("Berkas .claba terlalu pendek atau rusak.");
    }
    for (let i = 0; i < MAGIC.length; i++) {
      if (buf[i] !== MAGIC[i]) {
        throw new Error("Header magic .claba tidak valid.");
      }
    }

    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const sampleRate = view.getUint32(8, true) || 16000;
    const sampleCount = view.getUint32(12, true) || 0;
    const totalFrames = view.getUint32(16, true) || 0;
    const quality = view.getUint16(20, true) || 50;
    const frameSize = view.getUint16(22, true) || FRAME_SIZE;

    const gateOffset = HEADER_SIZE;
    const deltaOffset = gateOffset + totalFrames;
    const reconSamples = new Float32Array(sampleCount);
    const gatedFlags = new Array(totalFrames).fill(false);

    const baseStep = 0.0005 + Math.pow((100 - clamp(quality, 1, 100)) / 100, 1.5) * 0.035;
    let prev = 0;
    let step = baseStep;
    let gatedFrames = 0;

    for (let f = 0; f < totalFrames; f++) {
      const isGated = (buf[gateOffset + f] || 0) === 1;
      gatedFlags[f] = isGated;
      if (isGated) gatedFrames++;

      const start = f * frameSize;
      const end = Math.min(sampleCount, start + frameSize);

      if (isGated) {
        for (let i = start; i < end; i++) reconSamples[i] = 0;
        prev = 0;
        step = baseStep;
        continue;
      }

      for (let i = start; i < end; i++) {
        const raw = buf[deltaOffset + i] ?? 0;
        const code = raw > 127 ? raw - 256 : raw;
        prev = clamp(prev + code * step, -1, 1);
        reconSamples[i] = prev;

        const mag = Math.abs(code);
        if (mag > 6) {
          step = clamp(step * 1.22, baseStep * 0.25, baseStep * 6);
        } else if (mag <= 1) {
          step = clamp(step * 0.85, baseStep * 0.25, baseStep * 6);
        }
      }
    }

    const checksum = fnv1a32(buf);
    const reconFrames = computeSpectralFrames(reconSamples, sampleRate, SPEC_BINS);

    return {
      sampleRate,
      quality,
      reconSamples,
      gatedFlags,
      gatedFrames,
      totalFrames,
      checksum,
      reconFrames,
    };
  }

  const api = {
    compress,
    encode: compress,
    decodeClaba,
    computeSpectralFrames,
  };

  window.AudioCodec = api;
  window.ClabaAudio = api;
  window.AudioLabCodec = api;
})();
