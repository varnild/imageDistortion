"use strict";
window.ImageEditor.registerModuleComponent("portrait", "controls", ({ state, dom, services }) => {
  const { $ } = dom;
  function selectTool(tool) {
    if (state.maskSession) services.masks.cancel();
    state.dragging = false; state.cloneStroke = null;
    state.tool = tool;
    for (const [id, value] of [["toolDistort", "distort"], ["toolClone", "clone"]]) {
      $(id).classList.toggle("on", tool === value);
      $(id).setAttribute("aria-pressed", String(tool === value));
    }
    $("cloneControls").hidden = state.tool !== "clone";
    $("modeSeg").hidden = state.tool === "clone";
    $("modeControls").hidden = state.tool === "clone";
    $("strength").closest("label").hidden = state.tool === "clone";
    $("densityHelp").hidden = state.tool === "clone";
    services.ui.updateSelectionStatus();
    services.overlay.drawBrush();
  }
  $("toolDistort").addEventListener("click", () => selectTool("distort"));
  $("toolClone").addEventListener("click", () => selectTool("clone"));

  $("modeSeg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    state.mode = b.dataset.mode;
    for (const btn of $("modeSeg").children) btn.classList.toggle("on", btn === b);
  });

  $("radius").addEventListener("input", e => {
    state.radius = +e.target.value;
    $("radiusVal").textContent = state.radius;
    services.overlay.drawBrush();
  });

  $("strength").addEventListener("input", e => {
    state.strength = +e.target.value;
    $("strengthVal").textContent = state.strength.toFixed(2).replace(/0$/, "");
  });

  return { selectTool };
});
