"use strict";
window.createEditorFaceDetector = function () {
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
  function close() {
    modelPromise?.then(detector => detector.close()).catch(() => {});
    modelPromise = null;
  }
  return { find, close };
};
window.ImageEditor.register("face-detector", () => {
  try {
    if (window.parent !== window && window.parent?.editorFaceDetector) return window.parent.editorFaceDetector;
  } catch (_) { /* Standalone frames own their detector. */ }
  return window.editorFaceDetector ||= window.createEditorFaceDetector();
});
