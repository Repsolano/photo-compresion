/**
 * CodecLab - Audio Energy & Silence Gate Renderer
 * Merender profil energi per frame dan penanda silence gate agar tetap terlihat
 * meskipun frame spektral dari codec kosong atau bernilai rendah.
 */
(() => {
  function render(canvas, frames, opts = {}) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width || 460;
    const h = canvas.height || 195;

    const padL = 36;
    const padR = 12;
    const padT = 22;
    const padB = 24;
    const plotW = Math.max(10, w - padL - padR);
    const plotH = Math.max(10, h - padT - padB);

    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("1.0", padL - 6, padT + 8);
    ctx.fillText("0.5", padL - 6, padT + plotH * 0.5 + 3);
    ctx.fillText("0.0", padL - 6, padT + plotH);

    const dur = Number(opts.durationSec) || 0;
    ctx.textAlign = "left";
    ctx.fillText("0.0s", padL, h - 7);
    ctx.textAlign = "center";
    ctx.fillText(`${(dur * 0.5).toFixed(1)}s`, padL + plotW * 0.5, h - 7);
    ctx.textAlign = "right";
    ctx.fillText(`${dur.toFixed(1)}s`, padL + plotW, h - 7);

    const variant = opts.variant === "recon" ? "recon" : "orig";
    const gatedFlags = Array.isArray(opts.gatedFlags) ? opts.gatedFlags : [];

    ctx.textAlign = "right";
    ctx.fillStyle = variant === "recon" ? "#f59e0b" : "#38bdf8";
    ctx.font = "600 10px ui-monospace, monospace";
    ctx.fillText(variant === "recon" ? "REKONSTRUKSI - GATE" : "ASLI - ENERGI", w - padR, 14);

    if (!Array.isArray(frames) || frames.length === 0) return;

    const cols = frames.length;
    const colW = plotW / cols;
    let maxVal = 0;

    const energies = frames.map((frame) => {
      let e = 0;
      if (Array.isArray(frame)) {
        for (let i = 0; i < frame.length; i++) e += Math.max(0, Number(frame[i]) || 0);
        e /= Math.max(1, frame.length);
      } else if (frame && Array.isArray(frame.bins)) {
        for (let i = 0; i < frame.bins.length; i++) e += Math.max(0, Number(frame.bins[i]) || 0);
        e /= Math.max(1, frame.bins.length);
      } else {
        e = Math.max(0, Number(frame) || 0);
      }
      if (e > maxVal) maxVal = e;
      return e;
    });

    const normScale = maxVal > 1e-6 ? 1 / Math.min(1, maxVal * 1.15) : 1;

    for (let x = 0; x < cols; x++) {
      const px = padL + x * colW;
      const drawW = Math.max(1, Math.ceil(colW));
      const norm = Math.max(0, Math.min(1, energies[x] * normScale));
      const barH = norm * plotH;

      if (gatedFlags[x]) {
        ctx.fillStyle = "rgba(100, 116, 139, 0.25)";
        ctx.fillRect(px, padT, drawW, plotH);
      }

      ctx.fillStyle = gatedFlags[x]
        ? "#475569"
        : variant === "recon"
          ? "#f59e0b"
          : "#38bdf8";
      ctx.fillRect(px, padT + plotH - barH, drawW, barH);
    }
  }

  window.AudioHologram = { render };
})();
