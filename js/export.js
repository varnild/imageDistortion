"use strict";
/* export: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("export", ({ state, dom, services }) => {
  const tick = () => new Promise(r => setTimeout(r, 0));
  const { $ } = dom;

  async function renderCanvas() {
    if (!state.orig) return null;
      const { w: ow, h: oh } = services.workspace.natSize();
      const maxDim = 4096;
      const s = Math.min(1, maxDim / Math.max(ow, oh));
      const W = Math.max(1, Math.round(ow * s)), H = Math.max(1, Math.round(oh * s));
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const cx = c.getContext("2d");
      cx.drawImage(state.orig, 0, 0, W, H);
      await tick();
      const src = cx.getImageData(0, 0, W, H).data;
      const out = new ImageData(W, H);
      const od = out.data;
      const kx = state.workW / W, ky = state.workH / H;
      const chunk = 96;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const wx = (x + 0.5) * kx, wy = (y + 0.5) * ky;
          const dX = services.workspace.sampleField(state.dispX, state.workW, state.workH, wx, wy);
          const dY = services.workspace.sampleField(state.dispY, state.workW, state.workH, wx, wy);
          let sx = x - dX / kx, sy = y - dY / ky;
          if (sx < 0) sx = 0; else if (sx > W - 1) sx = W - 1;
          if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
          let xi = sx | 0, yi = sy | 0;
          let fx = sx - xi, fy = sy - yi;
          if (xi > W - 2) { xi = W - 2; fx = 1; }
          if (yi > H - 2) { yi = H - 2; fy = 1; }
          const j = (yi * W + xi) * 4;
          const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
                w2 = (1 - fx) * fy, w3 = fx * fy;
          od[i]   = src[j]     * w0 + src[j+4]    * w1 + src[j+W*4]    * w2 + src[j+W*4+4] * w3;
          od[i+1] = src[j+1]   * w0 + src[j+5]    * w1 + src[j+W*4+1]  * w2 + src[j+W*4+5] * w3;
          od[i+2] = src[j+2]   * w0 + src[j+6]    * w1 + src[j+W*4+2]  * w2 + src[j+W*4+6] * w3;
          const brightness = services.workspace.sampleField(state.tone, state.workW, state.workH, wx - 0.5, wy - 0.5) * 255;
          od[i] += brightness; od[i+1] += brightness; od[i+2] += brightness;
          od[i+3] = src[j+3]   * w0 + src[j+7]    * w1 + src[j+W*4+3]  * w2 + src[j+W*4+7] * w3;
          if (state.clone) {
            const sample = field => services.workspace.sampleField(field, state.workW, state.workH, wx - .5, wy - .5);
            const alpha = sample(state.clone[3]);
            for (let ch = 0; ch < 4; ch++) od[i+ch] = od[i+ch] * (1-alpha) + sample(state.clone[ch]) * (ch === 3 ? 255 : 1);
          }
        }
        if ((y % chunk) === 0) {
          services.ui.setStatus("Rendering full resolution… " + Math.round((y / H) * 100) + "%");
          await tick();
        }
      }
      cx.putImageData(out, 0, 0);
      return c;
  }

  $("btnDownload").addEventListener("click", async () => {
    if (!state.orig) return;
    const btn = $("btnDownload");
    btn.disabled = true;
    try {
      const c = await renderCanvas(), W = c.width, H = c.height;
      const a = document.createElement("a");
      a.download = "distorted-portrait-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".png";
      a.href = c.toDataURL("image/png");
      a.click();
      services.ui.setStatus("Saved " + W + "×" + H + " PNG. Tip: distortions stay relative, so export from your favorite quality.");
    } finally {
      btn.disabled = false;
    }
  });

  return { renderCanvas };
});
