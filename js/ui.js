"use strict";
/* ui: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("ui", ({ state, dom, services }) => {
  const { view, overlay, statusEl, $ } = dom;

  const tr = text => window.editorMessages[state.language][text] || text;

  const translatedNodes = [];

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.parentElement.closest("script, output, #zoomVal, #status, #selectionStatus, #featureList, #btnDetectEyes, #language")) {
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
    if (msg.startsWith("Saved ")) return msg.replace(/^Saved (\d+×\d+) PNG\..*$/, "PNG $1 enregistré. La déformation est conservée à l’export.");
    if (msg.startsWith("Could not run the face detector: ")) return msg.replace("Could not run the face detector: ", "Impossible de lancer la détection : ").replace(" — check your connection and try again.", " — vérifiez votre connexion et réessayez.");
    return tr(msg);
  }

  function setStatus(msg) { state.lastStatus = msg || ""; statusEl.textContent = translateStatus(state.lastStatus); }

  const selectionStatusEl = document.getElementById("selectionStatus");

  function updateSelectionStatus() {
    if (!selectionStatusEl) return;
    const sel = state.activeFeature >= 0 && state.activeFeature < state.features.length ? state.features[state.activeFeature] : null;
    selectionStatusEl.textContent = sel ? tr("Selected: ") + [...state.selectedFeatures].map(i => tr(state.features[i].name)).join(", ") : tr("No feature selected");
    selectionStatusEl.classList.toggle("on", !!sel);
    for (const id of ["featureScale", "featureAngle", "angleDial", "applyFeature", "featureFeather"]) $(id).disabled = !state.selectedFeatures.size;
    services["feature-controls"]?.syncFeather();
    for (const button of $("modeSeg").querySelectorAll("button")) button.disabled = !!sel;
    const list = $("featureList");
    list.replaceChildren();
    state.features.forEach((feature, i) => {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = state.selectedFeatures.has(i);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) state.selectedFeatures.add(i); else state.selectedFeatures.delete(i);
        state.activeFeature = checkbox.checked ? i : (state.selectedFeatures.values().next().value ?? -1);
        updateSelectionStatus();
        services.overlay.drawBrush();
      });
      label.append(checkbox, document.createTextNode(tr(feature.name)));
      const row = document.createElement("div");
      row.className = "feature-row";
      row.classList.toggle("editing", state.maskSession?.index === i);
      const edit = document.createElement("button");
      edit.textContent = tr("Edit mask");
      edit.disabled = !!state.maskSession && state.maskSession.index !== i;
      edit.addEventListener("click", () => services.masks.begin(i));
      row.append(label, edit);
      list.append(row);
    });
    services.masks?.syncControls();
    $("brushPanel").hidden = state.tool !== "clone" && state.features.length > 0 && state.faceMode !== false;
    $("featurePanel").hidden = state.tool === "clone" || state.features.length === 0 || state.faceMode === false;
  }

  function syncDetectBtn() {
    const btn = $("btnDetectEyes");
    if (!btn) return;
    const active = state.features.length > 0 && state.faceMode !== false && !state.detecting;
    btn.classList.toggle("on", active);
    btn.textContent = tr(active ? "✕ Exit face mode" : (state.detecting ? "Detecting face…" : (state.features.length ? "Resume face mode" : "👁 Detect face")));
    btn.title = tr(active ? "Hide face mode and keep masks" : "Detect eyes, eyebrows, nose and mouth (requires network on first use)");
  }

  $("language").addEventListener("change", e => {
    state.language = e.target.value;
    document.documentElement.lang = state.language;
    document.title = tr("🖱️ Portrait Distortion Editor").replace("🖱️ ", "");
    for (const { node, value } of translatedNodes) {
      const trimmed = value.trim();
      node.nodeValue = window.editorMessages[state.language][value] || value.replace(trimmed, tr(trimmed));
    }
    for (const { element, attr, value } of translatedAttributes) element.setAttribute(attr, tr(value));
    setStatus(state.lastStatus);
    updateSelectionStatus();
    services.overlay.drawBrush();
  });

  return { translateStatus, setStatus, updateSelectionStatus, syncDetectBtn, tr };
});
