"use strict";
/* workspace: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.registerModuleComponent("retouch", "workspace", ({ state, dom, services, module }) => {
  const { view, overlay, octx, dropzone, frame } = dom;

  function fitWorkspace() {
    if (!state.orig) return;
    const { w: ow, h: oh } = natSize();
    const s = Math.min(1, state.maxWorkDim / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * s));
    const h = Math.max(1, Math.round(oh * s));
    if (w === state.workW && h === state.workH && state.srcData) return;

    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const cx = c.getContext("2d");
    cx.drawImage(state.orig, 0, 0, w, h);
    const oldClone = state.clone;
    const oldW = state.workW, oldH = state.workH;
    const oldDX = state.dispX, oldDY = state.dispY, oldTone = state.tone;
    state.srcData = cx.getImageData(0, 0, w, h);
    state.workW = w; state.workH = h;
    state.dispX = new Float32Array(w * h);
    state.dispY = new Float32Array(w * h);
    state.tone = new Float32Array(w * h);
    state.outData = new ImageData(w, h);
    state.clone = oldClone ? oldClone.map(field => { const target = new Float32Array(w*h); resampleTone(field, oldW, oldH, target, w, h); return target; }) : null;
    state.cloneSource = null; state.cloneOffset = null; state.cloneStroke = null; state.dragging = false;
    if (oldDX && oldW) resampleDisp(oldW, oldH, oldDX, oldDY, w, h, state.dispX, state.dispY);
    if (oldTone && oldW) resampleTone(oldTone, oldW, oldH, state.tone, w, h);

    view.width = w; view.height = h;
    overlay.width = w; overlay.height = h;
    octx.putImageData(state.srcData, 0, 0);
    dropzone.style.display = "none";
    frame.style.display = "block";
    services.viewport.applyZoom();
    requestFullRender();
  }

  function resampleTone(source, ow, oh, target, nw, nh) {
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      target[y * nw + x] = sampleField(source, ow, oh, (x + 0.5) * ow / nw - 0.5, (y + 0.5) * oh / nh - 0.5);
    }
  }

  function resampleDisp(ow, oh, odx, ody, nw, nh, ndx, ndy) {
    for (let y = 0; y < nh; y++) {
      let fy = (y + 0.5) * oh / nh;
      if (fy < 0) fy = 0; else if (fy > oh - 1) fy = oh - 1;
      let yi = fy | 0;
      if (yi > oh - 2) { yi = oh - 2; }
      const fyy2 = fy - yi;
      for (let x = 0; x < nw; x++) {
        let fx = (x + 0.5) * ow / nw;
        if (fx < 0) fx = 0; else if (fx > ow - 1) fx = ow - 1;
        let xi = fx | 0;
        if (xi > ow - 2) xi = ow - 2;
        const fxx = fx - xi;
        const j = yi * ow + xi;
        const w0 = (1 - fxx) * (1 - fyy2), w1 = fxx * (1 - fyy2),
              w2 = (1 - fxx) * fyy2, w3 = fxx * fyy2;
        const i = y * nw + x;
        ndx[i] = (odx[j]*w0 + odx[j+1]*w1 + odx[j+ow]*w2 + odx[j+ow+1]*w3) * (nw / ow);
        ndy[i] = (ody[j]*w0 + ody[j+1]*w1 + ody[j+ow]*w2 + ody[j+ow+1]*w3) * (nh / oh);
      }
    }
  }

  function renderRegion(x0, y0, x1, y1) {
    if (!state.srcData) return;
    const W = state.workW, H = state.workH;
    const fields = window.editorTrackingMath.fields(state);
    if (state.cameraTracking?.mode === "face") { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
    const s = state.srcData.data, o = state.outData.data;
    for (let y = y0; y <= y1; y++) {
      let i = (y * W + x0) * 4;
      for (let x = x0; x <= x1; x++, i += 4) {
        let sx = x - fields.x[i >> 2];
        let sy = y - fields.y[i >> 2];
        if (sx < 0) sx = 0; else if (sx > W - 1) sx = W - 1;
        if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
        let xi = sx | 0, yi = sy | 0;
        let fx = sx - xi, fy = sy - yi;
        if (xi > W - 2) { xi = W - 2; fx = 1; }
        if (yi > H - 2) { yi = H - 2; fy = 1; }
        const j = (yi * W + xi) * 4;
        const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
              w2 = (1 - fx) * fy, w3 = fx * fy;
        o[i]     = s[j]     * w0 + s[j+4]   * w1 + s[j+W*4]   * w2 + s[j+W*4+4] * w3;
        o[i+1]   = s[j+1]   * w0 + s[j+5]   * w1 + s[j+W*4+1] * w2 + s[j+W*4+5] * w3;
        o[i+2]   = s[j+2]   * w0 + s[j+6]   * w1 + s[j+W*4+2] * w2 + s[j+W*4+6] * w3;
        const brightness = fields.tone[i >> 2] * 255;
        o[i] += brightness; o[i+1] += brightness; o[i+2] += brightness;
        o[i+3]   = s[j+3]   * w0 + s[j+7]   * w1 + s[j+W*4+3] * w2 + s[j+W*4+7] * w3;
        if (fields.clone) {
          const pixel = i >> 2, alpha = fields.clone[3][pixel];
          for (let ch = 0; ch < 4; ch++) o[i+ch] = o[i+ch] * (1-alpha) + fields.clone[ch][pixel] * (ch === 3 ? 255 : 1);
        }
      }
    }
    if((state.beautyStrokes?.length || state.beautyAuto?.landmarks || window.ImageEditor.hasModuleEffects({state,dom,services,module})) && !state.peekDown) {
      const result=new ImageData(W,H);result.data.set(state.outData.data);
      module.create("beauty-effects").automatic.invalidate(state.outData);
      module.create("beauty-effects").automatic.apply(result,state.beautyAuto,state.outData);
      module.create("beauty-effects").replay(result,state.beautyStrokes || []);
      window.ImageEditor.applyModuleEffects(result,{state,dom,services,module});
      octx.putImageData(result,0,0);return;
    }
    octx.putImageData(state.peekDown ? state.srcData : state.outData, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  function requestFullRender() { renderRegion(0, 0, state.workW - 1, state.workH - 1); }

  function natSize() {
    return { w: (state.orig && (state.orig.naturalWidth || state.orig.width)) || 0, h: (state.orig && (state.orig.naturalHeight || state.orig.height)) || 0 };
  }

  function sampleField(f, W, H, x, y) {
    if (W === 1 && H === 1) return f[0];
    if (W === 1) {
      const y0 = Math.max(0, Math.min(H - 1, y));
      const i = Math.floor(y0), next = Math.min(H - 1, i + 1);
      return f[i] * (1 - (y0 - i)) + f[next] * (y0 - i);
    }
    if (H === 1) {
      const x0 = Math.max(0, Math.min(W - 1, x));
      const i = Math.floor(x0), next = Math.min(W - 1, i + 1);
      return f[i] * (1 - (x0 - i)) + f[next] * (x0 - i);
    }
    if (x < 0) x = 0; else if (x > W - 1) x = W - 1;
    if (y < 0) y = 0; else if (y > H - 1) y = H - 1;
    let xi = x | 0, yi = y | 0;
    let fx = x - xi, fy = y - yi;
    if (xi > W - 2) { xi = W - 2; fx = 1; }
    if (yi > H - 2) { yi = H - 2; fy = 1; }
    const j = yi * W + xi;
    const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
          w2 = (1 - fx) * fy, w3 = fx * fy;
    return f[j] * w0 + f[j + 1] * w1 + f[j + W] * w2 + f[j + W + 1] * w3;
  }

  return { fitWorkspace, resampleTone, resampleDisp, renderRegion, requestFullRender, natSize, sampleField };
});
