"use strict";
window.ImageEditor.registerModuleComponent("beauty", "project", ({state,dom,services})=>{
  const safety=services["file-safety"];
  const retouch = window.ImageEditor.createModuleContext("retouch", {dom,services});
  retouch.state.skipDocumentEffects=true;
  retouch.services.workspace=retouch.module.create("workspace");
  const codec=retouch.module.create("project");
  const renderer=retouch.module.create("renderer");
  function snapshot() {
    const live = services.webcam?.liveRetouch();
    let p = live ? live.services.project.snapshot() : state.retouchProject ? structuredClone(state.retouchProject) : null;
    if(!p) {
      const r=retouch.state;
      Object.assign(r,retouch.module.definition.createState(),{orig:state.orig,workW:state.workW,workH:state.workH,maxWorkDim:state.maxWorkDim});
      r.dispX=new Float32Array(r.workW*r.workH);r.dispY=new Float32Array(r.workW*r.workH);r.tone=new Float32Array(r.workW*r.workH);
      p=codec.snapshot();
    }
    p.originalImage=state.documentOriginal||p.originalImage||null;
    p.moduleData=structuredClone(state.documentModules||{});
    p.beauty={version:2,strokes:structuredClone(state.beautyStrokes),automatic:structuredClone(state.beautyAuto)};
    return p;
  }
  function validate(p) {
    if(p?.format!=="beauty-project"||p.version!==1||typeof p.image!=="string"||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(p.image)||p.image.length>safety.FILE_BYTES_MAX) throw Error("Invalid Beauty project");
    const binary=atob(p.image.slice(22,70));
    const header=safety.rasterHeader(Uint8Array.from(binary,c=>c.charCodeAt(0)).buffer);
    services.effects.validateStrokes(p.strokes);
    return header;
  }
  async function load(value) {
    const valueObject=typeof value==="string"?JSON.parse(value):structuredClone(value);
    if(valueObject?.format==="portrait-distortion-project") {
      const fields=codec.validate(valueObject);
      validate({format:"beauty-project",version:1,image:valueObject.image.png,strokes:valueObject.beauty?.strokes||[]});
      const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Invalid project image"));img.src=valueObject.image.png;});
      if(image.naturalWidth!==valueObject.image.width||image.naturalHeight!==valueObject.image.height) throw Error("Image dimensions mismatch");
      Object.assign(retouch.state,{orig:image,workW:valueObject.workspace.width,workH:valueObject.workspace.height,dispX:fields.x,dispY:fields.y,tone:fields.tone,clone:fields.clone});
      const canvas=await renderer.renderCanvas();
      services["image-input"].setOriginal(canvas);
      state.documentModules=structuredClone(valueObject.moduleData||{});
      state.documentOriginal=valueObject.originalImage||null;
      state.retouchProject=valueObject;state.beautyStrokes=valueObject.beauty?.strokes||[];
      state.beautyAuto=valueObject.beauty?.automatic||{version:1,landmarks:null,settings:services.effects.automatic.defaults()};
      services.ui.refresh();
      services.workspace.requestFullRender();services.ui.setStatus("Project opened — all module edits preserved.");
      return;
    }

    const p=typeof value==="string"?JSON.parse(value):structuredClone(value), header=validate(p);
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Invalid project image"));img.src=p.image;});
    if(image.naturalWidth!==header.width||image.naturalHeight!==header.height) throw Error("Image dimensions mismatch");
    services["image-input"].setOriginal(image);
    state.beautyStrokes=p.strokes;services.ui.refresh();services.workspace.requestFullRender();services.ui.setStatus("Beauty project opened.");
  }
  async function openPsd(file) {
    safety.fileSize(file);
    const result=await services["psd-import"].load(await file.arrayBuffer());
    state.imageInfo={name:file.name,format:"PSD",bytes:file.size};services.ui.updateFilename();
    return result;
  }
  function setFeatures(features) {
    const p=snapshot();p.features=features;state.retouchProject=p;
  }
  return {setFeatures,openPsd,snapshot,validate: p => { if(p?.format==="portrait-distortion-project") {codec.validate(p);return validate({format:"beauty-project",version:1,image:p.image.png,strokes:p.beauty?.strokes||[]});} return validate(p); },load,openFile:openPsd};
});
