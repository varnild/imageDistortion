"use strict";
window.ImageEditor.registerModule({
  id: "retouch",
  title: "Retouch", order: 10,
  components: ["face-detector", "ui", "geometry", "workspace", "brushes", "features", "masks", "overlay", "viewport", "history", "image-input", "feature-controls", "controls", "interaction", "export", "project", "webcam-filter", "webcam"],
  help: "D: Distort · S: Clone stamp · Shift-click: select features · Space-drag: pan · P: original · Cmd/Ctrl-Z: undo",

  createState() {
    return {
      cameraTracking: null,
      dispX: null, dispY: null, tone: null, hoverFeature: -1, selectedFeatures: new Set(),
      tool: "distort",
      clone: null,
      cloneSource: null,
      altDown: false,
      cloneOffset: null,
      cloneStroke: null,
      mode: "pull",
      radius: 120,
      strength: 1,
      darkenStroke: false,
      faceMode: true,
      features: [],
      activeFeature: -1,
      detecting: false
    };
  },
  mount({ $ }) {
    $("moduleTools").innerHTML = `
    <section class="control-section"><label class="field" for="retouchCameraMode">Webcam edits
      <select id="retouchCameraMode"><option value="face">Follow face</option><option value="fixed">Fixed layer</option></select></label>
      <p class="feature-help">Follow face moves edits with your head. Fixed layer keeps them at canvas positions. Freeze the camera to edit face masks.</p></section>
    <section class="control-section" aria-label="Face detection">
      <div class="button-stack">
        <button id="btnDetectEyes" title="Detect eyes, eyebrows, nose and mouth (requires network on first use)">👁 Detect face</button>
      </div>
    </section>

    <section class="control-section"><div class="seg" role="group" aria-label="Tool"><button id="toolDistort" type="button" class="on" aria-pressed="true" aria-keyshortcuts="D" title="Distort (D)">Distort</button><button id="toolClone" type="button" aria-pressed="false" aria-keyshortcuts="S" title="Clone stamp (S)">Clone stamp</button></div></section>
    <section id="brushPanel" class="control-section" aria-label="Tool settings">
      <div id="modeControls" class="field">
        <span class="field-label">Mode</span>
        <div class="seg" id="modeSeg">
          <button data-mode="pull" class="on">Pull</button>
          <button data-mode="push">Push</button>
          <button data-mode="swirl">Swirl</button>
          <button data-mode="density">Density</button>
        </div>
      </div>
      <label class="field" for="radius"><span class="field-label">Radius <output class="val" id="radiusVal">120</output></span><input type="range" id="radius" min="1" max="300" value="120" /></label>
      <label class="field" for="strength"><span class="field-label">Strength <output class="val" id="strengthVal">1.0</output></span><input type="range" id="strength" min="0.1" max="3" step="0.05" value="1" /></label>
      <div id="cloneControls" hidden><label class="field" for="cloneBlend">Blend mode <select id="cloneBlend"><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option><option value="darken">Darken</option><option value="lighten">Lighten</option></select></label><label class="field" for="cloneOpacity">Clone opacity <input id="cloneOpacity" type="range" min="1" max="100" value="100" /></label><label class="field" for="cloneHardness">Clone hardness <input id="cloneHardness" type="range" min="0" max="100" value="50" /></label><label><input id="cloneAligned" type="checkbox" checked /> Aligned source</label><p class="feature-help">Alt/Option-click to sample, then drag to paint. Set feathered edges with hardness.</p></div>
      <p id="densityHelp" class="feature-help">Density mode lightens; hold Shift to darken.</p>
    </section>

    <section id="featurePanel" class="control-section" aria-labelledby="feature-controls" hidden>
      <h2 id="feature-controls">Face features</h2>
      <p class="feature-help">Select features on the image or using the checkboxes.</p>
      <div id="featureList" class="feature-list"></div>
      <div id="featureAdjustments">
      <label class="field" for="featureFeather"><span class="field-label">Edge feathering <output id="featureFeatherVal">0 px</output></span><input type="range" id="featureFeather" min="0" max="50" step="0.5" value="0" disabled /></label>
      <p class="feature-help">Softens the edges of selected features for subsequent distortions.</p>
      <p class="feature-help">Choose an adjustment, then apply it.</p>
      <label class="field" for="featureScale"><span class="field-label">Expand / contract <output id="featureScaleVal">0%</output></span><input type="range" id="featureScale" min="-50" max="50" value="0" disabled /></label>
      <div class="field field-row"><label for="featureAngle">Rotation angle</label><div class="angle-controls"><button type="button" id="angleDial" class="angle-dial" disabled aria-label="Set rotation angle by dragging the clock hand"><span class="angle-hand"></span></button><span><input type="number" id="featureAngle" min="-180" max="180" value="0" disabled aria-label="Rotation angle in degrees" />°</span></div></div>
      <button id="applyFeature" disabled>Apply adjustment</button>
      </div>
      <div id="maskControls" hidden></div>
    </section>



`;
    $("moduleStatus").innerHTML = '<div id="selectionStatus">No feature selected</div>';
    $("moduleExports").innerHTML = "";
  },
  ready({ module, dom: { $ } }) {
    module.create("renderer");
    module.create("demo");
    $("webcamHelp").textContent = "Paint live distortions, density, or clone stamps. Choose Follow face or Fixed layer. The camera stays on when switching modules.";
  },
  information: ({ state }) => [["Face features", String(state.features.length)]],
  resetImage({ state, services }) {
    state.cameraTracking = null;
    services.masks?.cancel();
    state.beautyStrokes=[];state.beautyAuto=null;
    state.faceMode = true; state.faceSelection = []; state.faceActive = -1;
    state.clone = null; state.cloneSource = null; state.cloneOffset = null; state.cloneStroke = null;
    state.dispX = null; state.dispY = null; state.tone = null;
    state.features = []; state.activeFeature = -1; state.selectedFeatures.clear(); state.hoverFeature = -1;
  },
  fileHandlers: [
    { matches: file => /\.psd$/i.test(file?.name || "") || file?.type === "image/vnd.adobe.photoshop", open: (file, { services }) => services["psd-import"].openFile(file) }
  ],
  translateStatus(message, language) {
    if (language === "fr" && message.startsWith("Could not run the face detector: ")) return message.replace("Could not run the face detector: ", "Impossible de lancer la détection : ").replace(" — check your connection and try again.", " — vérifiez votre connexion et réessayez.");
  },
  accept: "image/*,.psd",
  projectExtension: "psd"
});
