"use strict";
window.ImageEditor.registerModuleComponent("beauty", "detector", ({state,services}) => {
  const find = source => services["face-detector"].find(source);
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
  return {find,analyze};
});
