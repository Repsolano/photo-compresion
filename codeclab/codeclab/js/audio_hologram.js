/**
 * CodecLab - Audio Spectrogram & Pseudo-Hologram Renderer
 * - Spectrogram: skala logaritmik (dB) + smoothing halus untuk membaca harmonik.
 * - Pseudo-Hologram: kontras Asli/Rekonstruksi + penanda Silence Gate + selisih energi (Δ).
 */
var AudioHologram = window.AudioHologram || (() => {
  const PAD_LEFT = 42;
  const PAD_RIGHT = 10;
  const PAD_TOP = 22;
  const PAD_BOTTOM = 22;

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function fitCanvas(canvas, fallbackHeight = 185) {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.floor(rect.width || canvas.clientWidth || 460));
    const height = Math.max(130, Math.floor(rect.height || canvas.clientHeight || fallbackHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  function toMatrix(raw, fallbackBins = 64) {
    if (!raw) return [];
    let src = raw;
    if (!Array.isArray(src) && !ArrayBuffer.isView(src)) {
      src = src.frames || src.spec || src.data || null;
    }
    if (!src) return [];

    if (Array.isArray(src) && src.length > 0 && (Array.isArray(src[0]) || ArrayBuffer.isView(src[0]))) {
      return src.map((row) => Array.from(row, (v) => (Number.isFinite(v) ? v : 0)));
    }

    if (Array.isArray(src) || ArrayBuffer.isView(src)) {
      const arr = Array.from(src, (v) => (Number.isFinite(v) ? v : 0));
      const bins = Math.max(8, fallbackBins);
      const count = Math.floor(arr.length / bins);
      const out = [];
      for (let i = 0; i < count; i++) out.push(arr.slice(i * bins, (i + 1) * bins));
      return out;
    }
    return [];
  }

  function normalizeDbMatrix(matrix) {
    if (!matrix.length) return [];
    let minV = Infinity;
    let maxV = -Infinity;
    for (let f = 0; f < matrix.length; f++) {
      const row = matrix[f];
      for (let b = 0; b < row.length; b++) {
        const v = row[b];
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    if (!Number.isFinite(maxV) || maxV <= minV) {
      return matrix.map((row) => row.map(() => 0));
    }

    if (minV < -1 && maxV <= 6) {
      const floor = Math.min(minV, -75);
      const ceil = Math.max(maxV, 0);
      return matrix.map((row) => row.map((v) => clamp01((v - floor) / (ceil - floor))));
    }

    const useLog = maxV <= 2 && minV >= 0;
    return matrix.map((row) =>
      row.map((v) => {
        const safe = Math.max(0, v);
        if (useLog) {
          const db = 20 * Math.log10(Math.max(safe, 1e-5));
          return clamp01((db + 75) / 75);
        }
        return clamp01((safe - minV) / (maxV - minV));
      })
    );
  }

  function spectrogramRgb(t) {
    const x = clamp01(t);
    const r = Math.round(255 * clamp01(Math.pow(x, 0.62) * 1.15));
    const g = Math.round(255 * clamp01(Math.pow(Math.max(0, x - 0.25) / 0.75, 1.15)));
    const b = Math.round(255 * clamp01(Math.sin(x * Math.PI) * 0.78 + (x > 0.75 ? (x - 0.75) * 2 : 0)));
    return [r, g, b];
  }

  function hologramRgb(t, variant, isGated, delta) {
    if (isGated) return [36, 46, 62];
    const d = clamp01(delta * 2.2);
    if (variant === "recon") {
      return [
        clamp01(0.2 + 0.8 * t + 0.2 * d) * 255 | 0,
        clamp01(0.15 + 0.68 * t - 0.2 * d) * 255 | 0,
        clamp01(0.08 + 0.35 * d) * 255 | 0,
      ];
    }
    return [
      clamp01(0.08 + 0.45 * d) * 255 | 0,
      clamp01(0.22 + 0.72 * t) * 255 | 0,
      clamp01(0.38 + 0.62 * Math.pow(t, 0.7)) * 255 | 0,
    ];
  }

  function drawChrome(ctx, width, height, opts) {
    const plotX = PAD_LEFT;
    const plotY = PAD_TOP;
    const plotW = Math.max(10, width - PAD_LEFT - PAD_RIGHT);
    const plotH = Math.max(10, height - PAD_TOP - PAD_BOTTOM);

    const nyquistKhz = (Number(opts.sampleRate) || 16000) / 2000;
    const dur = Math.max(0, Number(opts.durationSec) || 0);
    const mode = opts.mode === "spectrogram" ? "spectrogram" : "hologram";

    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.fillStyle = "rgba(226,232,240,0.9)";
    ctx.font = "10px system-ui, -apple-system, sans-serif";

    [0, 0.5, 1].forEach((ratio) => {
      const y = plotY + plotH - ratio * plotH;
      ctx.beginPath();
      ctx.moveTo(plotX, y);
      ctx.lineTo(plotX + plotW, y);
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillText(`${(ratio * nyquistKhz).toFixed(1)}k`, 4, y + 3);
    });

    ctx.fillText("0.0s", plotX, height - 6);
    ctx.textAlign = "center";
    ctx.fillText(`${(dur / 2).toFixed(1)}s`, plotX + plotW / 2, height - 6);
    ctx.textAlign = "right";
    ctx.fillText(`${dur.toFixed(1)}s`, plotX + plotW, height - 6);

    const badge = mode === "spectrogram"
      ? "SPECTROGRAM · dB (Harmonik)"
      : "PSEUDO-HOLOGRAM · Gate & Δ";
    ctx.fillStyle = mode === "spectrogram" ? "#93c5fd" : "#fcd34d";
    ctx.fillText(badge, plotX + plotW, 14);
    ctx.restore();
  }

  function render(canvas, rawFrames, opts = {}) {
    if (!canvas) return;
    const { ctx, width, height } = fitCanvas(canvas, opts.fallbackHeight || 185);

    const mode = opts.mode === "spectrogram" ? "spectrogram" : "hologram";
    const variant = opts.variant === "recon" ? "recon" : "orig";
    const gatedFlags = Array.isArray(opts.gatedFlags) ? opts.gatedFlags : [];

    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, width, height);

    const frames = normalizeDbMatrix(toMatrix(rawFrames, opts.bins || 64));
    const refFrames = opts.refFrames ? normalizeDbMatrix(toMatrix(opts.refFrames, opts.bins || 64)) : null;

    const plotX = PAD_LEFT;
    const plotY = PAD_TOP;
    const plotW = Math.max(10, width - PAD_LEFT - PAD_RIGHT);
    const plotH = Math.max(10, height - PAD_TOP - PAD_BOTTOM);

    if (frames.length > 0) {
      const numFrames = frames.length;
      const numBins = Math.max(1, frames[0].length);
      const offW = Math.min(Math.max(numFrames, 64), 420);
      const offH = Math.min(Math.max(numBins, 32), 160);

      const off = document.createElement("canvas");
      off.width = offW;
      off.height = offH;
      const octx = off.getContext("2d");
      const img = octx.createImageData(offW, offH);

      for (let x = 0; x < offW; x++) {
        const fIdx = Math.min(numFrames - 1, Math.floor((x / offW) * numFrames));
        const row = frames[fIdx];
        const refRow = refFrames ? refFrames[Math.min(refFrames.length - 1, fIdx)] : null;
        const isGated = Boolean(gatedFlags[fIdx]);

        for (let y = 0; y < offH; y++) {
          const bIdx = Math.min(numBins - 1, Math.floor(((offH - 1 - y) / offH) * numBins));
          const val = row[bIdx] || 0;
          const delta = refRow ? Math.abs(val - (refRow[bIdx] || 0)) : 0;

          const [r, g, b] = mode === "spectrogram"
            ? spectrogramRgb(val)
            : hologramRgb(val, variant, isGated, delta);

          const p = (y * offW + x) * 4;
          img.data[p] = r;
          img.data[p + 1] = g;
          img.data[p + 2] = b;
          img.data[p + 3] = 255;
        }
      }

      octx.putImageData(img, 0, 0);

      ctx.save();
      ctx.imageSmoothingEnabled = mode === "spectrogram";
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, plotX, plotY, plotW, plotH);

      if (mode === "hologram") {
        ctx.fillStyle = "rgba(255,255,255,0.04)";
        for (let y = plotY; y < plotY + plotH; y += 3) ctx.fillRect(plotX, y, plotW, 1);

        const colW = plotW / numFrames;
        ctx.fillStyle = "rgba(148,163,184,0.22)";
        for (let i = 0; i < numFrames; i++) {
          if (gatedFlags[i]) ctx.fillRect(plotX + i * colW, plotY, Math.max(1, colW), plotH);
        }
      }
      ctx.restore();
    }

    drawChrome(ctx, width, height, opts);
  }

  return { render };
})();
window.AudioHologram = AudioHologram;
