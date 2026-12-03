"use strict";
// Navigation and global editing commands are independent of the active tools.
window.ImageEditor.register("interaction", ({ state, dom, services, module }) => {
  const { stage, overlay, octx } = dom;
  overlay.addEventListener("pointerdown", e => {
    if (!state.orig || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (state.spaceDown) {
      e.preventDefault();
      overlay.setPointerCapture(e.pointerId);
      state.panning = true; state.panX = e.clientX; state.panY = e.clientY;
      overlay.style.cursor = "grabbing";
      return;
    }
  });
  overlay.addEventListener("pointermove", e => {
    if (state.panning) {
      stage.scrollLeft -= e.clientX - state.panX;
      stage.scrollTop -= e.clientY - state.panY;
      state.panX = e.clientX; state.panY = e.clientY;
      return;
    }
  });
  const endPan = () => { state.panning = false; };
  overlay.addEventListener("pointerup", endPan);
  overlay.addEventListener("pointercancel", endPan);
  window.addEventListener("resize", () => services.viewport.applyZoom());

  stage.addEventListener("wheel", e => {
    if (!state.orig) return;
    e.preventDefault();
    const nz = Math.max(services.viewport.ZMIN, Math.min(services.viewport.ZMAX, state.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1) * 0.0022)));
    services.viewport.zoomAtPointer(nz, e);
  }, { passive: false });

  window.addEventListener("keydown", e => {
    if(services["module-session"]?.isBusy()) {e.preventDefault();return;}
    const focusedControl = e.target.closest("button, select, input, textarea, [contenteditable]:not([contenteditable='false'])");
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
    if (e.code === "Space" && state.spaceDown) {
      state.spaceDown = false;
      overlay.style.cursor = "";
    }
    if (e.code === "KeyP" && state.peekDown) {
      state.peekDown = false;
      services.workspace.requestFullRender();
    }
  });
  window.addEventListener("blur", () => {
    state.spaceDown = false; state.panning = false; overlay.style.cursor = "";
    if (state.peekDown) { state.peekDown = false; services.workspace.requestFullRender(); }
  });
  return module.has("interaction") ? module.create("interaction") : {};
});
