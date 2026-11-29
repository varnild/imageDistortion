"use strict";
/* feature-controls: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.registerModuleComponent("portrait", "feature-controls", ({ state, dom, services }) => {
  const { $, view } = dom;

  function syncFeather() {
    const values = [...state.selectedFeatures].map(i => services.masks.feather(i));
    const value = values[0] ?? 0;
    $("featureFeather").value = value;
    $("featureFeatherVal").textContent = values.some(v => v !== value) ? "—" : value + " px";
  }
  $("featureFeather").addEventListener("input", e => {
    $("featureFeatherVal").textContent = e.target.value + " px";
  });
  $("featureFeather").addEventListener("change", e => {
    if (state.maskSession || !state.selectedFeatures.size) return;
    const value = Math.max(0, Math.min(50, Number(e.target.value)));
    if (!Number.isFinite(value) || [...state.selectedFeatures].every(i => services.masks.feather(i) === value)) return;
    services.history.pushHistory();
    for (const i of state.selectedFeatures) services.masks.setFeather(i, value);
    syncFeather();
    services.overlay.drawBrush();
  });

  $("featureScale").addEventListener("input", e => { $("featureScaleVal").textContent = e.target.value + "%"; });

  function updateAngleDial() {
    const angle = Math.max(-180, Math.min(180, Number($("featureAngle").value) || 0));
    $("angleDial").style.setProperty("--angle", angle + "deg");
  }

  $("featureAngle").addEventListener("input", updateAngleDial);

  function setAngleFromPointer(e) {
    const rect = $("angleDial").getBoundingClientRect();
    const x = e.clientX - (rect.left + rect.width / 2);
    const y = e.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(x, y) < 3) return;
    $("featureAngle").value = Math.round(Math.atan2(x, -y) * 180 / Math.PI);
    updateAngleDial();
  }

  $("angleDial").addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setAngleFromPointer(e);
  });

  $("angleDial").addEventListener("pointermove", e => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) setAngleFromPointer(e);
  });

  $("applyFeature").addEventListener("click", () => {
    if (!state.selectedFeatures.size) return;
    const scale = Number($("featureScale").value) / 100;
    const degrees = Math.max(-180, Math.min(180, Number($("featureAngle").value) || 0));
    if (!scale && !degrees) return;
    services.history.pushHistory();
    const primary = state.activeFeature;
    const r = Math.max(4, state.radius * state.workW / Math.max(1, view.getBoundingClientRect().width));
    for (const i of state.selectedFeatures) {
      state.activeFeature = i;
      const center = services.features.selectedFeatureAnchor();
      if (center) services.brushes.applyDragRegion(center.x + r, center.y, scale * r / state.strength, degrees * Math.PI / 180 * r / state.strength, center);
    }
    state.activeFeature = primary;
    services.overlay.drawBrush();
    services.ui.setStatus("Feature adjustment applied. Undo to revert.");
  });

  return { updateAngleDial, setAngleFromPointer, syncFeather };
});
