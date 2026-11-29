"use strict";
window.ImageEditor.register("project", ({ state, dom, services, module }) => {
  const adapter = module.create("project");
  dom.$("btnSaveProject").addEventListener("click", () => {
    if (!state.orig) { services.ui.setStatus("Open an image first."); return; }
    try {
      const blob = new Blob([JSON.stringify(adapter.snapshot())], { type: "application/json" });
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = module.id + "-project." + module.definition.projectExtension; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      services.ui.setStatus("Project saved.");
    } catch (error) { console.error(error); services.ui.setStatus("Could not save project."); }
  });
  return adapter;
});
