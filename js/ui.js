"use strict";
/* ui: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("ui", ({ state, dom, services, module }) => {
  const { view, overlay, statusEl, $ } = dom;

  const tr = text => window.editorMessages[state.language][text] || text;

  const translatedNodes = [];

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.parentElement.closest("script, output, #zoomVal, #status, #selectionStatus, #featureList, #btnDetectEyes, #language, #imageFilename")) {
      const value = node.nodeValue;
      if (value.trim()) translatedNodes.push({ node, value });
    }
  }

  const translatedAttributes = [];

  document.querySelectorAll("[title], [aria-label]").forEach(element => {
    if (element.id === "btnDetectEyes") return;
    for (const attr of ["title", "aria-label"]) if (element.hasAttribute(attr)) translatedAttributes.push({ element, attr, value: element.getAttribute(attr) });
  });

  function translateStatus(msg) {
    if (state.language === "en") return msg;
    if (msg.startsWith("Rendering full resolution… ")) return msg.replace("Rendering full resolution… ", "Rendu en pleine résolution… ");
    if (msg.startsWith("Saved ")) return msg.replace(/^Saved (\d+×\d+) PNG\..*$/, "PNG $1 enregistré.");
    const translated = module.definition.translateStatus?.(msg, state.language);
    if (translated) return translated;
    return tr(msg);
  }

  function setStatus(msg) { state.lastStatus = msg || ""; statusEl.textContent = translateStatus(state.lastStatus); }
  function updateFilename() {
    const label = $("imageFilename");
    const name = state.imageInfo?.name;
    label.textContent = name || tr(state.orig ? "Untitled image" : "No image loaded");
    label.title = label.textContent;
  }

  const moduleUI = module.has("ui") ? module.create("ui") : {};

  $("language").addEventListener("change", e => {
    state.language = e.target.value;
    document.documentElement.lang = state.language;
    document.title = tr("Image Editor");
    for (const { node, value } of translatedNodes) {
      const trimmed = value.trim();
      node.nodeValue = window.editorMessages[state.language][value] || value.replace(trimmed, tr(trimmed));
    }
    for (const { element, attr, value } of translatedAttributes) element.setAttribute(attr, tr(value));
    setStatus(state.lastStatus);
    updateFilename();
    moduleUI.refresh?.();
    services["module-session"]?.refreshNav?.();
    services.controls?.updateImageInfo();
    services.overlay?.drawBrush();
  });

  return { ...moduleUI, translateStatus, setStatus, updateFilename, tr };
});
