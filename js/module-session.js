"use strict";
// Page transitions save a real PSD locally, then reopen it in the selected module.
window.ImageEditor.register("module-session", ({state,dom,services,module})=>{
  const location=window.location;
  if(!location) return {ready:Promise.resolve(),isBusy:()=>false};
  const moduleURL = window.editorLiveModule ? services.webcam.session.owner.location.href : location.href;
  const url=new URL(moduleURL);
  let restoring=!window.editorLiveModule && !!url.searchParams.get("session"),switching=false,dbPromise;
  const layout=document.querySelector(".editor-layout");
  const busy=value=>{if(layout) layout.inert=value;};
  function database() {
    if(!window.indexedDB) return Promise.reject(Error("Browser storage is unavailable. Save a PSD before changing pages."));
    if(!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const request=window.indexedDB.open("image-editor-module-sessions",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("documents");
      request.onerror=()=>reject(request.error||Error("Could not open browser storage."));
      request.onblocked=()=>reject(Error("Browser storage is busy in another tab."));
      request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
    }).catch(error=>{dbPromise=null;throw error;});
    return dbPromise;
  }
  async function read(id) {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const request=db.transaction("documents","readonly").objectStore("documents").get(id);
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  async function write(id,value) {
    const db=await database();
    return new Promise((resolve,reject)=>{
      const transaction=db.transaction("documents","readwrite");
      transaction.objectStore("documents").put(value,id);
      transaction.oncomplete=()=>resolve();
      transaction.onerror=transaction.onabort=()=>reject(transaction.error||Error("Could not save the current image to browser storage."));
    });
  }
  function viewState() {
    const image=dom.overlay.getBoundingClientRect(),stage=dom.stage.getBoundingClientRect();
    return {zoom:state.zoom,x:(stage.left+dom.stage.clientWidth/2-image.left)/Math.max(1,image.width),y:(stage.top+dom.stage.clientHeight/2-image.top)/Math.max(1,image.height)};
  }
  async function restore() {
    if(!restoring) return;
    busy(true);services.ui.setStatus("Restoring current image…");
    try {
      const record=await read(url.searchParams.get("session"));
      if(record?.version!==1||!(record.psd instanceof Uint8Array)) throw Error("The saved module session is unavailable.");
      services["file-safety"].fileSize({size:record.psd.byteLength});
      await services["psd-import"].load(record.psd.buffer.slice(record.psd.byteOffset,record.psd.byteOffset+record.psd.byteLength),{flatten:true});
      if([512,768,1024,1536,2048,4096].includes(record.quality)) {
        state.maxWorkDim=record.quality;dom.$("quality").value=record.quality;services.workspace.fitWorkspace();
      }
      state.imageInfo=record.info;services.ui.updateFilename();
      if(["en","fr"].includes(record.language)) {dom.$("language").value=record.language;dom.$("language").dispatchEvent(new Event("change"));}
      if(record.view&&[record.view.zoom,record.view.x,record.view.y].every(Number.isFinite)) {
        services.viewport.applyZoom(record.view.zoom);
        const image=dom.overlay.getBoundingClientRect(),stage=dom.stage.getBoundingClientRect();
        dom.stage.scrollLeft+=image.left+record.view.x*image.width-stage.left-dom.stage.clientWidth/2;
        dom.stage.scrollTop+=image.top+record.view.y*image.height-stage.top-dom.stage.clientHeight/2;
      }
      services.ui.setStatus("Module switched — flattened image ready for editing.");
    } catch(error) {services.ui.setStatus("Could not restore the module session: "+error.message);}
    finally {restoring=false;busy(false);}
  }
  async function switchTo(target) {
    if(!window.ImageEditor.listModules().some(m=>m.id===target)||target===module.id||switching||restoring) return false;
    if(services["image-input"].isOpening?.()||state.detecting||state.beautyDetecting) {services.ui.setStatus("Wait for the current operation to finish before switching modules.");return false;}
    if (services.webcam?.isActive()) return services.webcam.switchTo(target);
    switching=true;busy(true);
    try {
      const next=new URL(moduleURL);next.searchParams.set("module",target);
      if(state.orig) {
        services.ui.setStatus("Saving current image before switching…");
        const info=structuredClone(state.imageInfo),language=state.language,quality=state.maxWorkDim,view=viewState();
        const psd=await services["psd-export"].create();
        services["file-safety"].fileSize({size:psd.byteLength});
        const id=url.searchParams.get("session")||window.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
        await write(id,{version:1,psd,info,language,quality,view});
        next.searchParams.set("session",id);
      } else next.searchParams.delete("session");
      const destination = services.webcam?.session.owner?.location || location;
      destination.assign(next.href);return true;
    } catch(error) {services.ui.setStatus("Could not switch modules; your current image is still open. "+error.message);return false;}
    finally {switching=false;busy(false);}
  }
  function refreshNav() {
    const nav=dom.$("moduleNav");if(!nav) return;
    nav.replaceChildren();
    for(const definition of window.ImageEditor.listModules()) {
      const link=document.createElement("a"),next=new URL(moduleURL);next.searchParams.set("module",definition.id);
      link.title=services.ui.tr("Switch modules and bake current edits into the image");
      link.href=next.href;link.textContent=services.ui.tr(definition.title);
      link.setAttribute("aria-current",definition.id===module.id?"page":"false");
      link.addEventListener("click",event=>{event.preventDefault();void switchTo(definition.id);});
      nav.append(link);
    }
  }
  refreshNav();
  window.addEventListener("pagehide",()=>{const pending=dbPromise;dbPromise=null;pending?.then(db=>db.close()).catch(()=>{});});
  const ready=restore();
  return {ready,switchTo,refreshNav,isBusy:()=>restoring||switching||!!services.webcam?.session.switching};
});
