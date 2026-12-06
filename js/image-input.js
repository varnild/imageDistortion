"use strict";
/* image-input: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("image-input", ({ state, dom, services, module }) => {
  const { overlay, $, dropzone } = dom;

  function setOriginal(source, info = null) {
    services["file-safety"].dimensions(source.naturalWidth || source.width, source.naturalHeight || source.height);
    if (source !== services.webcam?.source) {
      services.webcam?.stop(null);
      services.webcam?.forget();
    }
    module.definition.resetImage?.({ state, dom, services, module });
    state.documentModules={};state.documentOriginal=null;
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

  let opening = false;
  async function loadFile(file) {
    if(services["module-session"]?.isBusy()) {services.ui.setStatus("Wait for the module switch to finish.");return;}
    if (opening) { services.ui.setStatus("A file is already opening. Please wait."); return; }
    services.webcam?.stop(null);
    opening = true;
    let url;
    try {
      services["file-safety"].fileSize(file);
      const handler = module.definition.fileHandlers?.find(handler => handler.matches(file));
      if (handler) { await handler.open(file, { services }); return; }
      const header = await services["file-safety"].inspectRaster(file);
      url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(Error("Could not decode this image."));
        image.src = url;
      });
      // Decoders can swap JPEG dimensions to apply EXIF orientation.
      const w = img.naturalWidth, h = img.naturalHeight;
      if (!((w === header.width && h === header.height) || (w === header.height && h === header.width))) throw Error("Image header and decoded dimensions differ.");
      setOriginal(img, { name: file.name, format: header.format, bytes: file.size });
      services.ui.setStatus("Image loaded.");
    } catch (error) {
      console.warn("File rejected:", error);
      services.ui.setStatus("Could not open file: " + error.message);
    } finally {
      if (url) URL.revokeObjectURL(url);
      opening = false;
    }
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
  return { isOpening:()=>opening, setOriginal, loadFile, loadGeneratedDemo: () => module.create("demo").loadGeneratedDemo() };
});
