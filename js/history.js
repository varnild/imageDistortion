"use strict";
/* history: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("history", ({ state, dom, services }) => {
  const HISTORY_BYTES_MAX = 128 * 1024 * 1024;
  const HISTORY_MAX = 15;

  function pushHistory() {
    if (!state.dispX) return;
    state.redoHistory = [];
    saveState(state.history);
  }

  function saveState(stack) {
    stack.push({ clone: state.clone?.map(f => f.slice()) || null, features: structuredClone(state.features), x: state.dispX.slice(), y: state.dispY.slice(), tone: state.tone.slice(), w: state.workW, h: state.workH });
    let bytes = stack.reduce((sum, item) => sum + item.x.byteLength + item.y.byteLength + item.tone.byteLength + (item.clone ? item.clone[0].byteLength * 4 : 0), 0);
    while (stack.length > 1 && (stack.length > HISTORY_MAX || bytes > HISTORY_BYTES_MAX)) {
      const oldest = stack.shift();
      bytes -= oldest.x.byteLength + oldest.y.byteLength + oldest.tone.byteLength + (oldest.clone ? oldest.clone[0].byteLength * 4 : 0);
    }
  }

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

  function undo() {
    if (state.maskSession) { services.masks.undo(); return; }
    const h = state.history.pop();
    if (!h) { services.ui.setStatus("Nothing to undo."); return; }
    saveState(state.redoHistory);
    restoreState(h);
    services.ui.setStatus("Undone.");
  }

  function redo() {
    if (state.maskSession) { services.masks.redo(); return; }
    const h = state.redoHistory.pop();
    if (!h) { services.ui.setStatus("Nothing to redo."); return; }
    saveState(state.history);
    restoreState(h);
    services.ui.setStatus("Redone.");
  }

  function reset() {
    if (!state.dispX) return;
    pushHistory();
    state.dispX.fill(0); state.dispY.fill(0); state.tone.fill(0); state.clone = null;
    services.workspace.requestFullRender();
    services.ui.setStatus("Reset to original.");
  }

  return { pushHistory, saveState, restoreState, undo, redo, reset };
});
