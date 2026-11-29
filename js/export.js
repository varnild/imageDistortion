"use strict";
/* export: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.register("export", ({ state, dom, services, module }) => {
  const { $ } = dom;
  const renderCanvas = () => module.create("renderer").renderCanvas();

  $("btnDownload").addEventListener("click", async () => {
    if (!state.orig) return;
    const btn = $("btnDownload");
    btn.disabled = true;
    try {
      const c = await renderCanvas(), W = c.width, H = c.height;
      const a = document.createElement("a");
      a.download = module.id + "-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".png";
      a.href = c.toDataURL("image/png");
      a.click();
      services.ui.setStatus("Saved " + W + "×" + H + " PNG.");
    } finally {
      btn.disabled = false;
    }
  });

  return { renderCanvas };
});
