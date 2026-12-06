"use strict";
window.ImageEditor.registerModuleComponent("retouch", "renderer", ({ state, dom, services, module }) => {
  const tick = () => new Promise(r => setTimeout(r, 0));
  async function renderCanvas() {
    if (!state.orig) return null;
    const fields = window.editorTrackingMath.fields(state);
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
          const dX = services.workspace.sampleField(fields.x, state.workW, state.workH, wx, wy);
          const dY = services.workspace.sampleField(fields.y, state.workW, state.workH, wx, wy);
          let sx = x - dX / kx, sy = y - dY / ky;
          if (sx < 0) sx = 0; else if (sx > W - 1) sx = W - 1;
          if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
          const xi=Math.floor(sx),yi=Math.floor(sy),fx=sx-xi,fy=sy-yi;
          const nextX=Math.min(W-1,xi+1),nextY=Math.min(H-1,yi+1);
          const j=(yi*W+xi)*4,j1=(yi*W+nextX)*4,j2=(nextY*W+xi)*4,j3=(nextY*W+nextX)*4;
          const w0=(1-fx)*(1-fy),w1=fx*(1-fy),w2=(1-fx)*fy,w3=fx*fy;
          for(let ch=0;ch<4;ch++) od[i+ch]=src[j+ch]*w0+src[j1+ch]*w1+src[j2+ch]*w2+src[j3+ch]*w3;
          const brightness = services.workspace.sampleField(fields.tone, state.workW, state.workH, wx - 0.5, wy - 0.5) * 255;
          od[i] += brightness; od[i+1] += brightness; od[i+2] += brightness;
          if (fields.clone) {
            const sample = field => services.workspace.sampleField(field, state.workW, state.workH, wx - .5, wy - .5);
            const alpha = sample(fields.clone[3]);
            for (let ch = 0; ch < 4; ch++) od[i+ch] = od[i+ch] * (1-alpha) + sample(fields.clone[ch]) * (ch === 3 ? 255 : 1);
          }
        }
        if ((y % chunk) === 0) {
          services.ui.setStatus("Rendering full resolution… " + Math.round((y / H) * 100) + "%");
          await tick();
        }
      }
      if(state.beautyAuto?.landmarks) for(let row=0;row<H;row+=96) {
        module.create("beauty-effects").automatic.apply(out,state.beautyAuto,out,row,row+96);
        await tick();
      }
      if(state.beautyStrokes?.length) module.create("beauty-effects").replay(out,state.beautyStrokes);
      window.ImageEditor.applyModuleEffects(out,{state,dom,services,module});
      cx.putImageData(out, 0, 0);
      return c;
  }

  return { renderCanvas };
});
