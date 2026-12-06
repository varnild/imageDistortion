"use strict";
window.ImageEditor.registerModuleComponent("retouch", "ui", ({ state, dom, services }) => {
  const { $ } = dom;
  const tr = text => services.ui.tr(text);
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
    const faceModeActive = state.features.length > 0 && state.faceMode !== false;
    $("brushPanel").hidden = faceModeActive;
    $("featurePanel").hidden = !faceModeActive;
  }

  function syncDetectBtn() {
    const btn = $("btnDetectEyes");
    if (!btn) return;
    const active = state.features.length > 0 && state.faceMode !== false && !state.detecting;
    btn.classList.toggle("on", active);
    btn.textContent = tr(active ? "✕ Exit face mode" : (state.detecting ? "Detecting face…" : (state.features.length ? "Resume face mode" : "👁 Detect face")));
    services.webcam?.refresh();
    btn.title = tr(active ? "Hide face mode and keep masks" : "Detect eyes, eyebrows, nose and mouth (requires network on first use)");
  }

  return { updateSelectionStatus, syncDetectBtn, refresh() { updateSelectionStatus(); syncDetectBtn(); } };
});
