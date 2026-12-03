"use strict";
window.ImageEditor.registerModuleComponent("beauty", "detector", ({state,services}) => {
  let modelPromise;
  async function model() {
    if(!modelPromise) modelPromise=(async()=>{
      const vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      const files=await vision.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      return vision.FaceLandmarker.createFromOptions(files,{
        baseOptions:{modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"},runningMode:"IMAGE",numFaces:1
      });
    })().catch(error=>{modelPromise=null;throw error;});
    return modelPromise;
  }
  async function find(source) {
    const detector=await model();
    // A canvas is accepted for raster images, PSD composites and restored projects.
    const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height,scale=Math.min(1,1024/Math.max(w,h));
    const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    canvas.getContext("2d").drawImage(source,0,0,canvas.width,canvas.height);
    const result=detector.detect(canvas);
    return result.faceLandmarks?.[0]?.map(p=>({x:p.x,y:p.y}))||null;
  }
  async function analyze(preset=false) {
    if(!state.orig||state.beautyDetecting) return;
    const source=state.orig,generation=state.beautyGeneration;
    state.beautyDetecting=true;services.ui.refresh();
    services.ui.setStatus("Analyzing face… First use downloads the face model.");
    try {
      const landmarks=await services.detector.find(source);
      if(state.orig!==source||state.beautyGeneration!==generation) return;
      if(!landmarks) {services.ui.setStatus("No face detected — try a clearer, front-facing portrait.");return;}
      const automatic={version:1,landmarks,settings:preset?{...services.effects.automatic.natural(),forehead:state.beautyAuto.settings.forehead??.5}:state.beautyAuto.settings};
      services.effects.automatic.validate(automatic);
      services.history.pushHistory();state.beautyAuto=automatic;
      services.workspace.requestFullRender();services.overlay.drawBrush();
      services.ui.setStatus("Face analyzed — adjust the Beauty sliders. Show regions to check the selection.");
    } catch(error) {
      if(state.orig===source&&state.beautyGeneration===generation) services.ui.setStatus("Face analysis failed: "+error.message+" — check your connection and try again.");
    } finally {
      if(state.beautyGeneration===generation) {state.beautyDetecting=false;services.ui.refresh();}
    }
  }
  window.addEventListener("pagehide",()=>{modelPromise?.then(detector=>detector.close()).catch(()=>{});modelPromise=null;});
  return {find,analyze};
});
