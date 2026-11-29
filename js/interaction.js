"use strict";
/* interaction: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("interaction", ({ state, dom, services }) => {
  const { overlay, stage, octx } = dom;
  function updateCursor() {
    overlay.style.cursor = state.panning ? "grabbing" : state.spaceDown ? "grab" :
      state.tool === "clone" && state.altDown && !state.maskSession ? "crosshair" :
      state.hoverFeature >= 0 && state.tool !== "clone" ? "pointer" : "";
  }
  function updateAlt(down) {
    state.altDown = down;
    updateCursor();
    services.overlay.drawBrush();
  }

  overlay.addEventListener("pointerdown", e => {
    if (!state.orig) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    stage.focus({ preventScroll: true });
    if (state.spaceDown) {
      e.preventDefault();
      overlay.setPointerCapture(e.pointerId);
      state.panning = true; state.panX = e.clientX; state.panY = e.clientY;
      overlay.style.cursor = "grabbing";
      return;
    }
    state.altDown = !!e.altKey;
    updateCursor();
    const p = services.viewport.toWork(e);
    if (state.maskSession) { services.masks.pointerDown(e, p); return; }
    if (state.tool === "clone") {
      e.preventDefault();
      state.dragging = services.brushes.startClone(p, e.altKey);
      state.lastX = p.x; state.lastY = p.y;
      if (state.dragging) overlay.setPointerCapture(e.pointerId);
      services.overlay.drawBrush();
      return;
    }
    const hit = services.features.hitFeature(p);
    if (hit >= 0) {
      if (e.shiftKey) {
        if (state.selectedFeatures.has(hit)) state.selectedFeatures.delete(hit);
        else state.selectedFeatures.add(hit);
        state.activeFeature = state.selectedFeatures.has(hit) ? hit : (state.selectedFeatures.values().next().value ?? -1);
      } else {
        const deselect = state.selectedFeatures.size === 1 && state.selectedFeatures.has(hit);
        state.selectedFeatures.clear();
        state.activeFeature = deselect ? -1 : hit;
        if (!deselect) state.selectedFeatures.add(hit);
      }
      services.ui.updateSelectionStatus();
      services.overlay.drawBrush();
      services.ui.setStatus(state.activeFeature >= 0
        ? "Drag outward to expand, inward to contract, or around the feature to rotate. Shift-click to add or remove features."
        : "Selection cleared.");
      e.preventDefault();
      return;
    }
    if (state.faceMode !== false && state.features.length && !state.selectedFeatures.size) {
      services.ui.setStatus("Select a face feature first.");
      return;
    }
    e.preventDefault();
    if (state.selectedFeatures.size > 1) {
      let closest = Infinity;
      for (const i of state.selectedFeatures) {
        const pts = services.features.featureWorkPoints(state.features[i]);
        const cx = pts.reduce((sum, point) => sum + point.x, 0) / pts.length;
        const cy = pts.reduce((sum, point) => sum + point.y, 0) / pts.length;
        const distance = Math.hypot(p.x - cx, p.y - cy);
        if (distance < closest) { closest = distance; state.activeFeature = i; }
      }
    }
    overlay.setPointerCapture(e.pointerId);
    services.history.pushHistory();
    state.dragging = true; state.lastX = p.x; state.lastY = p.y;
    state.darkenStroke = e.shiftKey;
    if (state.mode === "density" && !state.selectedFeatures.size) services.brushes.applyDrag(p.x, p.y, 0, 0);
  });

  overlay.addEventListener("pointermove", e => {
    if (!state.orig) return;
    if (state.panning) {
      stage.scrollLeft -= e.clientX - state.panX;
      stage.scrollTop -= e.clientY - state.panY;
      state.panX = e.clientX; state.panY = e.clientY;
      return;
    }
    state.altDown = !!e.altKey;
    updateCursor();
    const p = services.viewport.toWork(e);
    if (state.maskSession) { services.masks.pointerMove(e, p); return; }
    state.hoverX = p.x; state.hoverY = p.y;
    state.hoverFeature = state.tool === "clone" ? -1 : services.features.hitFeature(p);
    updateCursor();
    if (state.dragging) {
      state.darkenStroke = e.shiftKey;
      let dx = p.x - state.lastX, dy = p.y - state.lastY;
      const cloneDX = dx, cloneDY = dy;
      const cap = 60;
      dx = Math.max(-cap, Math.min(cap, dx));
      dy = Math.max(-cap, Math.min(cap, dy));
      state.lastX = p.x; state.lastY = p.y;
      if (state.tool === "clone") services.brushes.cloneDrag(p.x, p.y, cloneDX, cloneDY);
      else services.brushes.applyDrag(p.x, p.y, dx, dy);
    }
    services.overlay.drawBrush();
  });

  const endDrag = () => { services.masks.pointerUp(); state.dragging = false; state.cloneStroke = null; state.panning = false; updateCursor(); };

  overlay.addEventListener("pointerup", endDrag);

  overlay.addEventListener("pointercancel", endDrag);

  overlay.addEventListener("pointerleave", () => { state.hoverX = -1; state.hoverFeature = -1; overlay.style.cursor = ""; services.overlay.drawBrush(); });

  window.addEventListener("resize", () => services.viewport.applyZoom());

  stage.addEventListener("wheel", e => {
    if (!state.orig) return;
    e.preventDefault();
    const nz = Math.max(services.viewport.ZMIN, Math.min(services.viewport.ZMAX, state.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1) * 0.0022)));
    services.viewport.zoomAtPointer(nz, e);
  }, { passive: false });

  window.addEventListener("keydown", e => {
    if (e.key === "Alt") updateAlt(true);
    const focusedControl = e.target.closest("button, select, input, textarea, [contenteditable]:not([contenteditable='false'])");
    if (services.masks.key(e, focusedControl)) return;
    if (e.key === "Escape") {
      state.activeFeature = -1; state.selectedFeatures.clear();
      services.ui.updateSelectionStatus();
      services.overlay.drawBrush();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault(); if (e.shiftKey) services.history.redo(); else services.history.undo(); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
      e.preventDefault(); services.history.redo(); return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+" || e.key === "-")) {
      e.preventDefault(); services.viewport.zoomAtPointer(state.zoom * (e.key === "-" ? 1 / 1.25 : 1.25)); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "0") { e.preventDefault(); services.viewport.resetZoom(); return; }
    if (!focusedControl && state.orig && e.code === "Space") {
      e.preventDefault();
      state.spaceDown = true;
      if (!state.dragging) overlay.style.cursor = "grab";
      return;
    }
    if (!focusedControl && state.orig && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.startsWith("Arrow")) {
      if (state.spaceDown) {
        const step = 40;
        if (e.key === "ArrowLeft") stage.scrollLeft -= step;
        else if (e.key === "ArrowRight") stage.scrollLeft += step;
        else if (e.key === "ArrowUp") stage.scrollTop -= step;
        else if (e.key === "ArrowDown") stage.scrollTop += step;
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        services.viewport.zoomAtPointer(state.zoom * (e.key === "ArrowUp" ? 1.25 : 1 / 1.25));
      } else return;
      e.preventDefault();
      return;
    }
    if (!focusedControl && e.code === "KeyP" && state.orig && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      state.peekDown = true;
      octx.putImageData(state.srcData, 0, 0);
    }
  });

  window.addEventListener("keyup", e => {
    if (e.key === "Alt") updateAlt(false);
    if (e.code === "Space" && state.spaceDown) {
      state.spaceDown = false;
      updateCursor();
    }
    if (e.code === "KeyP" && state.peekDown) {
      state.peekDown = false;
      services.workspace.requestFullRender();
    }
  });

  window.addEventListener("blur", () => {
    state.altDown = false;
    state.spaceDown = false; state.panning = false; state.dragging = false; state.cloneStroke = null; overlay.style.cursor = "";
    if (state.peekDown) { state.peekDown = false; services.workspace.requestFullRender(); }
  });

  return {};
});
