"use strict";
/* image-input: editor component. Shared data lives in state; cross-component calls use services. */
window.PortraitEditor.register("image-input", ({ state, dom, services }) => {
  const { overlay, $, dropzone } = dom;

  function setOriginal(source) {
    services.masks?.cancel();
    state.faceMode = true; state.faceSelection = []; state.faceActive = -1;
    state.clone = null; state.cloneSource = null; state.cloneOffset = null; state.cloneStroke = null;
    state.dragging = false;
    state.orig = source;
    // A new image must rebuild the workspace even when its dimensions match.
    state.workW = 0; state.workH = 0;
    state.srcData = null; state.dispX = null; state.dispY = null; state.tone = null; state.outData = null;
    state.features = []; state.activeFeature = -1; state.selectedFeatures.clear(); state.hoverFeature = -1; overlay.style.cursor = "";
    services.ui.updateSelectionStatus();
    state.history = [];
    state.redoHistory = [];
    state.zoom = 1;
    services.viewport.resetPointer();
    services.ui.syncDetectBtn();
    services.workspace.fitWorkspace();
  }

  function loadFile(file) {
    if (file && /\.portrait$/i.test(file.name || "")) { return services.project.openFile(file); }
    if (file && (/\.psd$/i.test(file.name || "") || file.type === "image/vnd.adobe.photoshop")) return services["psd-import"].openFile(file);
    if (!file || !file.type || !file.type.startsWith("image/")) {
      services.ui.setStatus("Please choose an image file (PNG, JPG, WEBP, …)");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      setOriginal(img);
      services.ui.setStatus("Loaded. Drag to distort; hold Space to pan or P to peek at the original.");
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

  function loadGeneratedDemo() {
    const c = document.createElement("canvas");
    c.width = 880; c.height = 1100;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, 1100);
    g.addColorStop(0, "#7fa8c9"); g.addColorStop(1, "#d9c3a0");
    x.fillStyle = g; x.fillRect(0, 0, 880, 1100);
    // soft blobs so distortion is visible
    for (let i = 0; i < 24; i++) {
      x.fillStyle = "rgba(255,255,255," + (0.02 + Math.random() * 0.05) + ")";
      x.beginPath();
      x.ellipse(Math.random() * 880, Math.random() * 1100, 40 + Math.random() * 120, 30 + Math.random() * 90, Math.random() * 3, 0, 7);
      x.fill();
    }
    x.fillStyle = "#e6b28c"; x.fillRect(392, 700, 96, 150);                 // neck
    x.fillStyle = "#3f5885";                                                    // shirt
    x.beginPath(); x.moveTo(130, 1100); x.quadraticCurveTo(150, 830, 440, 808);
    x.quadraticCurveTo(730, 830, 750, 1100); x.closePath(); x.fill();
    x.fillStyle = "#e6b28c"; x.beginPath(); x.ellipse(440, 560, 208, 262, 0, 0, 7); x.fill(); // face
    x.fillStyle = "#5a3d2b";                                                    // hair
    x.beginPath(); x.ellipse(440, 430, 224, 190, 0, Math.PI, 0); x.fill();
    x.fillRect(216, 430, 40, 180); x.fillRect(624, 430, 40, 180);
    x.fillStyle = "#2d2620";                                                    // eyes
    x.beginPath(); x.ellipse(360, 545, 26, 30, 0, 0, 7); x.ellipse(520, 545, 26, 30, 0, 0, 7); x.fill();
    x.fillStyle = "#fff";
    x.beginPath(); x.ellipse(368, 535, 8, 8, 0, 0, 7); x.ellipse(528, 535, 8, 8, 0, 0, 7); x.fill();
    x.fillStyle = "#5a3d2b"; x.lineWidth = 10; x.lineCap = "round";            // brows
    x.beginPath(); x.moveTo(322, 492); x.quadraticCurveTo(360, 478, 398, 492); x.stroke();
    x.beginPath(); x.moveTo(482, 492); x.quadraticCurveTo(520, 478, 558, 492); x.stroke();
    x.fillStyle = "#c9825e"; x.beginPath(); x.ellipse(440, 630, 14, 20, 0, 0, 7); x.fill(); // nose
    x.strokeStyle = "#a4553c"; x.lineWidth = 9;                                 // smile
    x.beginPath(); x.arc(440, 660, 88, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke();
    x.fillStyle = "rgba(214,106,90,.35)";                                       // cheeks
    x.beginPath(); x.ellipse(318, 630, 34, 20, 0, 0, 7); x.ellipse(562, 630, 34, 20, 0, 0, 7); x.fill();
    setOriginal(c);
    services.ui.setStatus("Demo loaded. Drag to distort; hold Space to pan or P to peek at the original.");
  }

  $("btnDemo").addEventListener("click", () => {
    if (!window.localDemoImage) { loadGeneratedDemo(); return; }
    const image = new Image();
    image.onload = () => {
      try {
        setOriginal(image);
        services.ui.setStatus("Demo loaded. Drag to distort; hold Space to pan or P to peek at the original.");
      } catch (error) {
        console.error("Could not load local demo image:", error);
        loadGeneratedDemo();
      }
    };
    image.onerror = loadGeneratedDemo;
    image.src = window.localDemoImage;
  });

  return { setOriginal, loadFile, loadGeneratedDemo };
});
