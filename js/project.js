"use strict";
// Project codecs are private editor metadata; PSD is the document/save format.
window.ImageEditor.register("project", ({ state, dom, services, module }) => {
  const adapter = module.create("project");
  dom.$("btnSaveProject").addEventListener("click", async () => {
    if (!state.orig) { services.ui.setStatus("Open an image first."); return; }
    const button=dom.$("btnSaveProject");button.disabled=true;
    try {
      services.ui.setStatus("Preparing Photoshop document…");
      const bytes=await services["psd-export"].create();
      services["file-safety"].fileSize({size:bytes.byteLength});
      const url=URL.createObjectURL(new Blob([bytes],{type:"image/vnd.adobe.photoshop"}));
      const link=document.createElement("a");link.href=url;
      link.download=module.id+"-project.psd";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      services.ui.setStatus("PSD saved — image, masks and module settings included.");
    } catch(error) {console.error(error);services.ui.setStatus("Could not save PSD: "+error.message);}
    finally {button.disabled=false;}
  });
  return adapter;
});
