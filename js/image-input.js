"use strict";
/* image-input: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("image-input", ({ state, dom, services, module }) => {
  const { overlay, $, dropzone } = dom;

  function setOriginal(source, info = null) {
    module.definition.resetImage?.({ state, dom, services, module });
    state.orig = source;
    state.imageInfo = info;
    services.ui.updateFilename();
    // A new image must rebuild the workspace even when its dimensions match.
    state.workW = 0; state.workH = 0;
    state.srcData = null; state.outData = null;
    overlay.style.cursor = "";
    module.services.ui?.refresh?.();
    state.history = [];
    state.redoHistory = [];
    state.zoom = 1;
    services.viewport.resetPointer();
    services.workspace.fitWorkspace();
  }

  function loadFile(file) {
    const handler = module.definition.fileHandlers?.find(handler => handler.matches(file));
    if (handler) return handler.open(file, { services });
    if (!file || !file.type || !file.type.startsWith("image/")) {
      services.ui.setStatus("Please choose an image file (PNG, JPG, WEBP, …)");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      setOriginal(img, { name: file.name, format: file.type.replace("image/", "").toUpperCase(), bytes: file.size });
      services.ui.setStatus("Image loaded.");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      services.ui.setStatus("Could not read that image. Browsers support PNG / JPG / WebP — try re-saving as PNG.");
    };
    img.src = url;
  }

  $("btnUpload").addEventListener("click", () => $("fileInput").click());

  $("fileInput").addEventListener("change", e => {
    if (e.target.files[0]) loadFile(e.target.files[0]);
    e.target.value = "";
  });

  document.addEventListener("dragover", e => { e.preventDefault(); dropzone.classList.add("over"); });

  document.addEventListener("dragleave", e => { if (!e.relatedTarget) dropzone.classList.remove("over"); });

  document.addEventListener("drop", e => {
    e.preventDefault(); dropzone.classList.remove("over");
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  window.addEventListener("paste", e => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) { loadFile(f); break; }
      }
    }
  });

  $("btnDemo").hidden = !module.has("demo");
  $("fileInput").accept = module.definition.accept || "image/*";
  return { setOriginal, loadFile, loadGeneratedDemo: () => module.create("demo").loadGeneratedDemo() };
});
