"use strict";
window.ImageEditor.registerModuleComponent("beauty", "webcam-filter", ({ state, dom, services }) => ({
  startingStatus: "Loading shared face tracking… First use downloads the face model.",
  needsFace: () => true,
  prepare() {
    state.beautyAuto.settings = services.effects.automatic.natural();
  },
  update(source, isCurrent, landmarks) {
    if (!isCurrent()) return "";
    state.beautyAuto.landmarks = landmarks;
    return landmarks ? "Camera live — adjust the Beauty sliders." : "Camera live — move a face into view.";
  },
  base(image) {
    return services.webcam.applyRetouch(image);
  },
  afterFrame() { services.ui.refresh(); },
  refresh(active) {
    dom.$("beautyRefine").disabled = active;
    dom.$("beautyAnalyze").disabled = active || !state.orig || state.beautyDetecting;
  }
}));
