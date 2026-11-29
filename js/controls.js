"use strict";
/* controls: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("controls", ({ state, dom, services, module }) => {
  const { $ } = dom;
  function updateImageInfo() {
    const list = $("imageInfo");
    list.replaceChildren();
    if (!state.orig) { list.textContent = services.ui.tr("No image loaded"); return; }
    const { w, h } = services.workspace.natSize();
    const info = state.imageInfo || {};
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    const divisor = gcd(w, h), scale = Math.min(1, 4096 / Math.max(w, h));
    const size = bytes => bytes < 1024 ? bytes + " B" : bytes < 1048576 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
    const rows = [
      ["File name", info.name || "Unavailable"],
      ["Format", info.format || "Unavailable"],
      ["File size", Number.isFinite(info.bytes) ? size(info.bytes) : "Unavailable"],
      ["Original dimensions", `${w} × ${h} px`],
      ["Megapixels", (w * h / 1e6).toFixed(2) + " MP"],
      ["Aspect ratio", `${w / divisor}:${h / divisor}`],
      ["Orientation", w === h ? "Square" : w > h ? "Landscape" : "Portrait"],
      ["Editing resolution", `${state.workW} × ${state.workH} px`],
      ["Export dimensions", `${Math.round(w * scale)} × ${Math.round(h * scale)} px`],
      ...(module.definition.information?.({ state }) || [])
    ];
    for (const [label, value] of rows) {
      const term = document.createElement("dt"), detail = document.createElement("dd");
      term.textContent = services.ui.tr(label); detail.textContent = services.ui.tr(value);
      list.append(term, detail);
    }
  }
  $("btnSettings").addEventListener("click", () => { updateImageInfo(); $("settingsDialog").showModal(); });

  $("quality").addEventListener("change", e => {
    if (!state.orig) return;
    state.maxWorkDim = +e.target.value;
    services.workspace.fitWorkspace();
    updateImageInfo();
    services.ui.setStatus("Quality changed — edits preserved.");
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

  if (module.has("controls")) module.create("controls");
  return { updateImageInfo };
});
