"use strict";
window.ImageEditor.registerModuleComponent("retouch", "webcam-filter", ({ state, dom, services }) => {
  const math = window.editorTrackingMath;
  function mode() { return dom.$("retouchCameraMode").value === "fixed" ? "fixed" : "face"; }
  function setMode(value) {
    const tracking = state.cameraTracking;
    if (!tracking || tracking.mode === value) return;
    math.bake(state);
    tracking.mode = value;
    tracking.reference = tracking.current || tracking.last;
    state.cloneSource = null; state.cloneOffset = null; state.cloneStroke = null; state.dragging = false;
    services.workspace.requestFullRender();
  }
  dom.$("retouchCameraMode").addEventListener("change", () => setMode(mode()));
  return {
    startingStatus: "Loading shared face tracking… First use downloads the face model.",
    needsFace: () => mode() === "face",
    prepare() {
      state.faceMode = false;
      state.cameraTracking = { mode: mode(), reference: null, current: null, last: null };
      services.ui.refresh();
    },
    update(source, isCurrent, landmarks) {
      if (!isCurrent()) return "";
      const tracking = state.cameraTracking;
      if (tracking) {
        tracking.current = math.pose(landmarks);
        if (tracking.current) {
          tracking.last = tracking.current;
          tracking.reference ||= tracking.current;
        } else {
          state.dragging = false;
          state.cloneStroke = null;
        }
      }
      const beauty = services.webcam?.beautyState();
      state.beautyAuto = beauty?.beautyAuto || null;
      state.beautyStrokes = beauty?.beautyStrokes || [];
      if (tracking?.mode === "fixed") return "Camera live — Fixed layer keeps edits at canvas positions.";
      return tracking?.current ? "Camera live — edits follow your face. Drag to retouch." : "Camera live — move a face into view to retouch.";
    },
    stop() {
      math.bake(state);
      state.cameraTracking = null;
      services.workspace.requestFullRender();
    },
    refresh(active) {
      dom.$("btnDetectEyes").disabled = active || state.detecting;
    }
  };
});
