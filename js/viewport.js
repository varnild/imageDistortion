"use strict";
window.PortraitEditor.register("viewport", ({ state, dom, services }) => {
  const ZMIN = 1, ZMAX = 8;
  const { $, stage, view, overlay, frame } = dom;
  const content = $("viewportContent");
  let lastPointer = null, layoutImage = null;

  function rememberPointer(e) { lastPointer = { clientX: e.clientX, clientY: e.clientY }; }
  stage.addEventListener("pointermove", rememberPointer);
  stage.addEventListener("pointerdown", rememberPointer);

  function center() {
    const rect = stage.getBoundingClientRect();
    return { clientX: rect.left + (stage.clientLeft || 0) + stage.clientWidth / 2,
      clientY: rect.top + (stage.clientTop || 0) + stage.clientHeight / 2 };
  }
  function applyZoom(z, anchor) {
    if (z !== undefined) state.zoom = z;
    state.zoom = Math.max(ZMIN, Math.min(ZMAX, state.zoom));
    if (Math.abs(state.zoom - 1) < 0.02) state.zoom = 1;
    const zv = $("zoomVal"); if (zv) zv.textContent = Math.round(state.zoom * 100) + "%";
    if (!state.orig) return;

    stage.classList.add("has-image");
    const target = anchor || center();
    const before = overlay.getBoundingClientRect();
    const existing = layoutImage === state.orig && before.width > 0 && before.height > 0;
    const u = existing ? (target.clientX - before.left) / before.width : 0.5;
    const v = existing ? (target.clientY - before.top) / before.height : 0.5;
    const availW = Math.max(80, stage.clientWidth - 44);
    const availH = Math.max(80, stage.clientHeight - 44);
    const fit = Math.min(1, availW / view.width, availH / view.height);
    const w = Math.max(1, Math.round(view.width * fit * state.zoom));
    const h = Math.max(1, Math.round(view.height * fit * state.zoom));
    view.style.width = overlay.style.width = w + "px";
    view.style.height = overlay.style.height = h + "px";
    frame.style.width = w + "px"; frame.style.height = h + "px";
    content.style.display = "block";
    // A viewport margin lets even a small image stay anchored away from
    // the center; plain scroll correction alone would clamp at the edges.
    const padX = stage.clientWidth, padY = stage.clientHeight;
    content.style.width = w + 2 * stage.clientWidth + "px";
    content.style.height = h + 2 * stage.clientHeight + "px";
    frame.style.left = padX + "px"; frame.style.top = padY + "px";
    const rect = stage.getBoundingClientRect();
    stage.scrollLeft = padX + u * w - (target.clientX - rect.left - (stage.clientLeft || 0));
    stage.scrollTop = padY + v * h - (target.clientY - rect.top - (stage.clientTop || 0));
    layoutImage = state.orig;
    if (state.hoverX >= 0 && lastPointer) {
      const p = toWork(lastPointer); state.hoverX = p.x; state.hoverY = p.y;
    }
    services.overlay.drawBrush();
  }
  function zoomAtPointer(z, e) {
    if (e) rememberPointer(e);
    const rect = stage.getBoundingClientRect(), p = lastPointer;
    const inside = p && p.clientX >= rect.left && p.clientY >= rect.top &&
      p.clientX <= rect.left + stage.clientWidth && p.clientY <= rect.top + stage.clientHeight;
    applyZoom(z, inside ? p : center());
  }
  function resetPointer() { lastPointer = null; layoutImage = null; }
  function resetZoom() { layoutImage = null; applyZoom(1); }
  function toWork(e) {
    const rect = overlay.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / Math.max(1, rect.width) * state.workW,
      y: (e.clientY - rect.top) / Math.max(1, rect.height) * state.workH };
  }
  return { applyZoom, zoomAtPointer, resetPointer, resetZoom, toWork, ZMIN, ZMAX };
});
