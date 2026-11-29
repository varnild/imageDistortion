"use strict";
/* controls: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("controls", ({ state, dom, services }) => {
  const { $ } = dom;

  $("tool").addEventListener("change", e => {
    if (state.maskSession) services.masks.cancel();
    state.dragging = false; state.cloneStroke = null;
    state.tool = e.target.value;
    $("cloneControls").hidden = state.tool !== "clone";
    $("modeSeg").hidden = state.tool === "clone";
    $("strength").closest("label").hidden = state.tool === "clone";
    $("densityHelp").hidden = state.tool === "clone";
    services.ui.updateSelectionStatus();
    services.overlay.drawBrush();
  });

  $("modeSeg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    state.mode = b.dataset.mode;
    for (const btn of $("modeSeg").children) btn.classList.toggle("on", btn === b);
  });

  $("radius").addEventListener("input", e => {
    state.radius = +e.target.value;
    $("radiusVal").textContent = state.radius;
    services.overlay.drawBrush();
  });

  $("strength").addEventListener("input", e => {
    state.strength = +e.target.value;
    $("strengthVal").textContent = state.strength.toFixed(2).replace(/0$/, "");
  });

  $("quality").addEventListener("change", e => {
    if (!state.orig) return;
    state.maxWorkDim = +e.target.value;
    services.workspace.fitWorkspace();
    services.ui.setStatus("Quality changed — distortion preserved.");
  });

  $("zoomSeg").addEventListener("click", e => {
    const b = e.target.closest("button[data-z]");
    if (!b || !state.orig) return;
    if (b.dataset.z === "in") services.viewport.zoomAtPointer(state.zoom * 1.25);
    else if (b.dataset.z === "out") services.viewport.zoomAtPointer(state.zoom / 1.25);
    else services.viewport.resetZoom();
  });

  $("btnUndo").addEventListener("click", services.history.undo);

  $("btnRedo").addEventListener("click", services.history.redo);

  $("btnReset").addEventListener("click", services.history.reset);

  return {};
});
