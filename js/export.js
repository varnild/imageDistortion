"use strict";
/* export: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("export", ({ state, dom, services, module }) => {
  const { $ } = dom;
  const renderCanvas = () => module.create("renderer").renderCanvas();

  function downloadCanvas(canvas, prefix = module.id) {
    const link = document.createElement("a");
    link.download = prefix + "-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    services.ui.setStatus("Saved " + canvas.width + "×" + canvas.height + " PNG.");
  }

  $("btnDownload").addEventListener("click", async () => {
    if (!state.orig) return;
    const btn = $("btnDownload");
    btn.disabled = true;
    try {
      downloadCanvas(await renderCanvas());
    } finally {
      btn.disabled = false;
    }
  });

  return { renderCanvas, downloadCanvas };
});
