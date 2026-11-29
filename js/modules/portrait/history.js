"use strict";
window.ImageEditor.registerModuleComponent("portrait", "history", ({ state, services }) => {
  function capture() {
    return { clone: state.clone?.map(f => f.slice()) || null, features: structuredClone(state.features), x: state.dispX.slice(), y: state.dispY.slice(), tone: state.tone.slice(), w: state.workW, h: state.workH };
  }
  const bytes = item => item.x.byteLength + item.y.byteLength + item.tone.byteLength + (item.clone ? item.clone[0].byteLength * 4 : 0);
  function restoreState(h) {
    if (h.w === state.workW && h.h === state.workH) {
      state.dispX.set(h.x); state.dispY.set(h.y); state.tone.set(h.tone);
    } else {
      services.workspace.resampleDisp(h.w, h.h, h.x, h.y, state.workW, state.workH, state.dispX, state.dispY);
      services.workspace.resampleTone(h.tone, h.w, h.h, state.tone, state.workW, state.workH);
    }
    state.clone = h.clone ? h.clone.map(f => { const target = new Float32Array(state.workW * state.workH); services.workspace.resampleTone(f, h.w, h.h, target, state.workW, state.workH); return target; }) : null;
    state.cloneStroke = null; state.dragging = false;
    state.features = structuredClone(h.features || state.features);
    services.ui.updateSelectionStatus();
    services.overlay.drawBrush();
    services.workspace.requestFullRender();
  }
  function reset() {
    state.dispX.fill(0); state.dispY.fill(0); state.tone.fill(0); state.clone = null;
    services.workspace.requestFullRender();
  }
  function handleHistory(action) {
    if (!state.maskSession) return false;
    if (action === "undo" || action === "redo") { services.masks[action](); return true; }
    return false;
  }
  return { capture, bytes, restore: restoreState, reset, handleHistory };
});
