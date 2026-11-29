"use strict";
/* features: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.registerModuleComponent("portrait", "features", ({ state, dom, services }) => {
  const { view, overlay, bctx, $ } = dom;

  const LEFT_EYE = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];

  const RIGHT_EYE = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];

  const LEFT_BROW = [276, 283, 282, 295, 285, 300, 293, 334, 296, 336];

  const RIGHT_BROW = [46, 53, 52, 65, 55, 70, 63, 105, 66, 107];

  const MOUTH = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];

  const NOSE = [168, 6, 197, 195, 5, 4, 45, 220, 115, 48, 64, 98, 97, 2, 326, 327, 294, 278, 344, 440, 275];

  function featureWorkPoints(eye) {
    const { w, h } = services.workspace.natSize();
    if (!w || !h) return [];
    return eye.pts.map(p => ({ x: p.x / w * state.workW, y: p.y / h * state.workH }));
  }

  function selectedFeatureAnchor() {
    if (state.faceMode === false) return null;
    if (!state.selectedFeatures.has(state.activeFeature) || state.activeFeature < 0 || state.activeFeature >= state.features.length) return null;
    const pts = featureWorkPoints(state.features[state.activeFeature]);
    if (pts.length < 3) return null;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    return { x: cx / pts.length, y: cy / pts.length };
  }

  function drawFeatures() {
    if (state.faceMode === false) return;
    if (!state.features.length || !state.orig) return;
    for (let i = 0; i < state.features.length; i++) services.masks.drawSaved(i);
  }

  function hitFeature(p) {
    if (state.faceMode === false) return -1;
    for (let i = 0; i < state.features.length; i++) if (services.masks.hit(i, p)) return i;
    return -1;
  }

  async function detectFeatures() {
    if (!state.orig) { services.ui.setStatus("Upload or load an image first."); return; }
    if (state.detecting) return;
    const sourceImage = state.orig;
    state.detecting = true;
    const btn = $("btnDetectEyes"); btn.disabled = true;
    services.ui.syncDetectBtn();
    try {
      services.ui.setStatus("Loading face detector…");
      const mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      const vision = await mod.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      services.ui.setStatus("Loading face model…");
      const landmarker = await mod.FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" },
        runningMode: "IMAGE", numFaces: 1
      });
      services.ui.setStatus("Detecting face…");
      if (state.orig !== sourceImage) { landmarker.close(); return; }
      const result = landmarker.detect(sourceImage);
      landmarker.close();
      if (!result || !result.faceLandmarks || !result.faceLandmarks.length) {
        state.features = []; state.activeFeature = -1; state.selectedFeatures.clear(); services.ui.updateSelectionStatus(); services.overlay.drawBrush();
        services.ui.setStatus("No face detected — try a clearer, front-facing portrait.");
        return;
      }
      const lm = result.faceLandmarks[0];
      const { w, h } = services.workspace.natSize();
      state.features = [
        { name: "Left eye", eyeCornerIndex: 8, pts: LEFT_EYE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
        { name: "Right eye", eyeCornerIndex: 8, pts: RIGHT_EYE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
        { name: "Left eyebrow", pts: LEFT_BROW.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
        { name: "Right eyebrow", pts: RIGHT_BROW.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
        { name: "Mouth", pts: MOUTH.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
        { name: "Nose", pts: NOSE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) }
      ];
      state.activeFeature = -1; state.selectedFeatures.clear();
      services.ui.updateSelectionStatus();
      services.overlay.drawBrush();
      services.ui.setStatus("Detected eyes, eyebrows, nose and mouth — click a feature to select it (click again to deselect).");
    } catch (err) {
      console.error(err);
      services.ui.setStatus("Could not run the face detector: " + (err && err.message ? err.message : String(err)) + " — check your connection and try again.");
    } finally {
      state.detecting = false; btn.disabled = false;
      services.ui.syncDetectBtn();
    }
  }

  function toggleFaceMode() {
    if (state.detecting || state.maskSession) return;
    if (!state.features.length) { state.faceMode = true; detectFeatures(); return; }
    state.faceMode = state.faceMode === false;
    if (!state.faceMode) {
      state.faceSelection = [...state.selectedFeatures];
      state.faceActive = state.activeFeature;
      state.selectedFeatures.clear(); state.activeFeature = -1;
    } else {
      state.selectedFeatures = new Set((state.faceSelection || []).filter(i=>i<state.features.length));
      state.activeFeature = state.faceActive ?? -1;
    }
    state.hoverFeature = -1;
    services.ui.updateSelectionStatus(); services.overlay.drawBrush();
    services.ui.setStatus(state.faceMode ? "Face mode restored — masks preserved." : "Face mode hidden — masks preserved.");
  }
  $("btnDetectEyes").addEventListener("click", toggleFaceMode);

  return { featureWorkPoints, selectedFeatureAnchor, drawFeatures, hitFeature, detectFeatures, toggleFaceMode };
});
