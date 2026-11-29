"use strict";
window.ImageEditor.registerModuleComponent("portrait", "demo", ({ state, dom, services }) => {
  const { $ } = dom;
  const setOriginal = (...args) => services["image-input"].setOriginal(...args);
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
    setOriginal(c, { name: "Demo", format: "Canvas" });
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

  return { loadGeneratedDemo };
});
