const AudioHologram = (() => {
  const BINS = 64;

  function computeFrameMagnitudes(samples, start, frameLen) {
    const mags = new Float32Array(BINS);
    const n = Math.min(frameLen, samples.length - start);
    if (n <= 8) return mags;

    for (let k = 0; k < BINS; k++) {
      // Pemetaan frekuensi log-spaced agar vokal & harmonik terlihat jelas
      const normFreq = 0.015 + (k / (BINS - 1)) * 0.45;
      const omega = 2 * Math.PI * normFreq;
      const coeff = 2 * Math.cos(omega);
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;

      for (let i = 0; i < n; i++) {
        const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, n - 1));
        s0 = samples[start + i] * win + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }

      const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
      mags[k] = Math.log10(1 + Math.max(0, power) * 25);
    }

    return mags;
  }

  function render(canvas, samples, mode = "hologram", accent = "cyan") {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width || 480;
    const h = canvas.height || 170;
    canvas.width = w;
    canvas.height = h;

    ctx.fillStyle = "#060b16";
    ctx.fillRect(0, 0, w, h);

    if (!samples || samples.length === 0) return;

    const cols = 140;
    const stepSamples = Math.max(1, Math.floor(samples.length / cols));
    const colW = w / cols;
    const rowH = h / BINS;

    for (let c = 0; c < cols; c++) {
      const start = c * stepSamples;
      const mags = computeFrameMagnitudes(samples, start, 512);
      const tilt = mode === "hologram" ? Math.sin(c * 0.08) * 3 : 0;

      for (let b = 0; b < BINS; b++) {
        const v = Math.min(1, mags[b] / 2.2);
        if (v < 0.04) continue;

        const x = c * colW + (mode === "hologram" ? (b / BINS) * tilt : 0);
        const y = h - (b + 1) * rowH;

        if (mode === "hologram") {
          const hue = accent === "amber" ? 32 + v * 28 : 180 + v * 110;
          ctx.fillStyle = `hsla(${hue}, 95%, ${25 + v * 45}%, ${0.22 + v * 0.72})`;
        } else {
          const light = Math.round(15 + v * 65);
          ctx.fillStyle = `rgb(${light}, ${Math.round(v * 200)}, ${Math.round(120 + v * 135)})`;
        }

        ctx.fillRect(x, y, Math.ceil(colW * 0.92), Math.ceil(rowH * 0.92));
      }
    }

    if (mode === "hologram") {
      // Garis interferensi & scanline tipis agar mudah dibedakan saat demo
      ctx.strokeStyle = "rgba(125, 211, 252, 0.14)";
      ctx.lineWidth = 1;
      for (let y = 0; y < h; y += 8) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }
  }

  return { render };
})();
