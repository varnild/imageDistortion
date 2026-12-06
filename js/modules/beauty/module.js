"use strict";
window.ImageEditor.registerModule({
  id: "beauty", title: "Beauty", order: 20, projectExtension: "psd", accept: "image/*,.psd",
  components: ["face-detector", "ui", "effects", "detector", "workspace", "overlay", "viewport", "history", "image-input", "controls", "interaction", "export", "project", "webcam-filter", "webcam"],
  help: "Analyze a face, then adjust the sliders · Space-drag: pan · P: original · Cmd/Ctrl-Z: undo",
  createState: () => ({ beautyStrokes: [], beautyTool: "heal", beautyRadius: 8, beautyStrength: .75,
    beautyColor: "#b98b70", beautyBrightness: 0, beautyRefine:false, beautyShowRegions:false,
    beautyAuto:{version:1,landmarks:null,settings:createBeautyAutomatic().defaults()},beautyDetecting:false,beautyGeneration:0 }),
  mount({ $ }) {
    const slider=(key,label,signed=false)=>`<label class="field" for="beauty_${key}"><span class="field-label">${label}<output id="beauty_${key}Val">0${signed?"":"%"}</output></span><input id="beauty_${key}" type="range" min="${signed?-100:0}" max="100" value="0" disabled /></label>`;
    $("moduleTools").innerHTML = `<section class="control-section"><h2>Beauty filter</h2>
      <div class="button-stack"><button id="beautyNatural" type="button" disabled>Apply natural beauty</button><button id="beautyAnalyze" type="button" disabled>Analyze face</button></div>
      <p class="feature-help">Detects skin, teeth, eye whites, and irises. First analysis needs an internet connection.</p>
      <label><input id="beautyShowRegions" type="checkbox" /> Show regions</label></section>
      <section class="control-section"><h2>Skin</h2>
      ${slider("forehead","Forehead coverage")}<p class="feature-help">Increase forehead coverage until the skin region reaches your hairline. Check it with Show regions.</p>${slider("smooth","Skin smoothing")}${slider("blemishes","Blemish reduction")}${slider("warmth","Skin warmth",true)}${slider("brightness","Skin brightness",true)}</section>
      <section class="control-section"><h2>Eyes and smile</h2>
      ${slider("teeth","Teeth whitening")}${slider("whites","Eye whites")}
      <label class="field" for="beautyIrisColor">Eye color<input id="beautyIrisColor" type="color" value="#658da4" disabled /></label>
      ${slider("iris","Eye color strength")}</section>
      <section class="control-section"><label><input id="beautyRefine" type="checkbox" /> Refine individual spots</label>
      <div id="beautyRefineSettings" hidden><p class="feature-help">Click a remaining spot to heal it using nearby skin.</p>
      <label class="field">Brush radius <output id="beautyRadiusVal">8</output><input id="beautyRadius" type="range" min="1" max="60" value="8" /></label>
      <label class="field">Strength <output id="beautyStrengthVal">75%</output><input id="beautyStrength" type="range" min="1" max="100" value="75" /></label></div></section>`;
  },
  ready({ dom: { $ } }) {
    $("webcamHelp").textContent = "Live face tracking with Beauty filters. Stop to edit or save the last frame. Camera frames stay in your browser.";
  },
  resetImage({ state }) {
    state.beautyStrokes=[];state.retouchProject=null;state.dragging=false;
    state.beautyAuto={version:1,landmarks:null,settings:createBeautyAutomatic().defaults()};
    state.beautyGeneration++;state.beautyDetecting=false;state.beautyRefine=false;
  },
  fileHandlers: [{matches:f=>/\.psd$/i.test(f?.name||"")||f?.type==="image/vnd.adobe.photoshop",open:(f,{services})=>services.project.openPsd(f)}]
});
window.ImageEditor.registerModuleComponent("beauty", "workspace", ({ state, dom, services, module }) => {
  function natSize() { return {w:state.orig?.naturalWidth||state.orig?.width||0,h:state.orig?.naturalHeight||state.orig?.height||0}; }
  function source(w,h) {
    const c=document.createElement("canvas"); c.width=w;c.height=h;
    const ctx=c.getContext("2d");ctx.drawImage(state.orig,0,0,w,h);
    let image = ctx.getImageData(0,0,w,h);
    if (services.webcam?.session.current(services.webcam.session.clients.get("beauty"))) image = services.webcam.applyRetouch(image);
    return {canvas:c,ctx,image};
  }
  function requestFullRender() {
    if(!state.srcData) return;
    state.outData=new ImageData(state.workW,state.workH);state.outData.data.set(state.srcData.data);
    services.effects.automatic.apply(state.outData,state.beautyAuto,state.srcData);
    services.effects.replay(state.outData,state.beautyStrokes);
    window.ImageEditor.applyModuleEffects(state.outData,{state,dom,services,module});present();
  }
  function present() { dom.octx.putImageData(state.peekDown?state.srcData:state.outData,0,0); }
  function fitWorkspace() {
    if(!state.orig) return;
    const {w,h}=natSize(), scale=Math.min(1,state.maxWorkDim/Math.max(w,h));
    state.workW=Math.max(1,Math.round(w*scale));state.workH=Math.max(1,Math.round(h*scale));
    state.dragging=false;
    state.srcData=source(state.workW,state.workH).image;
    dom.view.width=dom.overlay.width=state.workW;dom.view.height=dom.overlay.height=state.workH;
    dom.dropzone.style.display="none";dom.frame.style.display="block";
    requestFullRender();services.viewport.applyZoom();
  }
  return {natSize,source,fitWorkspace,requestFullRender,present};
});
window.ImageEditor.registerModuleComponent("beauty", "renderer", ({state,services,dom,module})=>({
  async renderCanvas() {
    const {w,h}=services.workspace.natSize(),s=Math.min(1,4096/Math.max(w,h));
    const {canvas,ctx,image}=services.workspace.source(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));
    const automatic=structuredClone(state.beautyAuto),strokes=structuredClone(state.beautyStrokes);
    if(automatic.landmarks) for(let y=0;y<image.height;y+=64) {
      services.effects.automatic.apply(image,automatic,image,y,y+64);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    let lastYield=Date.now();
    for(const stroke of strokes) for(const point of stroke.points) {
      services.effects.dab(image,stroke,point);
      if(Date.now()-lastYield>20) {await new Promise(resolve=>setTimeout(resolve,0));lastYield=Date.now();}
    }
    window.ImageEditor.applyModuleEffects(image,{state,dom,services,module});
    ctx.putImageData(image,0,0);return canvas;
  }
}));
window.ImageEditor.registerModuleComponent("beauty", "history", ({state,services,module})=>({
  capture:()=>structuredClone({strokes:state.beautyStrokes,automatic:state.beautyAuto}),
  bytes:item=>JSON.stringify(item).length*2,
  restore(item) {state.beautyGeneration++;state.beautyDetecting=false;module.services.controls?.endGesture();state.dragging=false;state.beautyStrokes=structuredClone(item.strokes);state.beautyAuto=structuredClone(item.automatic);services.ui.refresh();services.workspace.requestFullRender();services.overlay.drawBrush();},
  reset() {state.beautyGeneration++;state.beautyDetecting=false;module.services.controls?.endGesture();state.dragging=false;state.beautyStrokes=[];state.beautyAuto.settings=services.effects.automatic.defaults();services.ui.refresh();services.workspace.requestFullRender();services.overlay.drawBrush();}
}));
window.ImageEditor.registerModuleComponent("beauty", "ui", ({state,dom,services})=>({
  refresh() {
    const {$}=dom,ready=!!state.beautyAuto.landmarks&&!state.beautyDetecting;
    $("beautyNatural").disabled=$("beautyAnalyze").disabled=!state.orig||state.beautyDetecting;
    for(const key of ["forehead","smooth","blemishes","teeth","whites","warmth","brightness","iris"]) {
      const value=Math.round((state.beautyAuto.settings[key]??(key==="forehead" ? .5 : 0))*100);
      $("beauty_"+key).disabled=!ready;$("beauty_"+key).value=value;
      $("beauty_"+key+"Val").textContent=value+(["warmth","brightness"].includes(key)?"":"%");
    }
    $("beautyIrisColor").disabled=!ready;$("beautyIrisColor").value=state.beautyAuto.settings.irisColor;
    $("beautyRefine").checked=state.beautyRefine;$("beautyRefineSettings").hidden=!state.beautyRefine;
    services.webcam?.refresh();
  }
}));
window.ImageEditor.registerModuleComponent("beauty", "overlay", ({state,dom,services})=>({
  drawBrush() {
    const ctx=dom.bctx;ctx.clearRect(0,0,state.workW,state.workH);
    if(state.beautyShowRegions&&state.beautyAuto.landmarks&&state.srcData) {
      const p=services.effects.automatic.prepare(state.srcData,state.beautyAuto.landmarks,state.beautyAuto.settings.forehead??.5),mask=new ImageData(p.w,p.h);
      for(let i=0;i<p.w*p.h;i++) {
        const skin=p.skin[i],eye=p.eyes[i],iris=p.iris[i],teeth=p.teeth[i],j=i*4;
        mask.data[j]=skin*255+teeth*255;mask.data[j+1]=eye*255+teeth*255;mask.data[j+2]=iris*255+eye*180;
        mask.data[j+3]=Math.max(skin,eye,iris,teeth)*100;
      }
      const canvas=document.createElement("canvas");canvas.width=p.w;canvas.height=p.h;
      canvas.getContext("2d").putImageData(mask,0,0);ctx.drawImage(canvas,0,0,state.workW,state.workH);
    }
    if(!state.beautyRefine||state.hoverX<0||!state.orig) return;
    ctx.beginPath();ctx.arc(state.hoverX,state.hoverY,state.beautyRadius/1024*Math.max(state.workW,state.workH),0,Math.PI*2);
    ctx.strokeStyle="white";ctx.lineWidth=1;ctx.stroke();
  }
}));
window.ImageEditor.registerModuleComponent("beauty", "controls", ({state,dom,services})=>{
  const {$}=dom;let gesture=null,renderTimer=null;
  const schedule=()=>{if(renderTimer!==null) return;renderTimer=setTimeout(()=>{renderTimer=null;services.workspace.requestFullRender();services.overlay.drawBrush();},16);};
  function begin(key) {if(gesture!==key) {services.history.pushHistory();gesture=key;}}
  for(const key of ["forehead","smooth","blemishes","teeth","whites","warmth","brightness","iris"]) {
    const input=$("beauty_"+key);
    input.addEventListener("input",e=>{if(!state.beautyAuto.landmarks) return;begin(key);state.beautyAuto.settings[key]=+e.target.value/100;services.ui.refresh();schedule();});
    input.addEventListener("change",()=>{gesture=null;});
    input.addEventListener("blur",()=>{gesture=null;});
  }
  $("beautyIrisColor").addEventListener("input",e=>{if(!state.beautyAuto.landmarks) return;begin("color");state.beautyAuto.settings.irisColor=e.target.value;schedule();});
  $("beautyIrisColor").addEventListener("change",()=>{gesture=null;});
  $("beautyNatural").addEventListener("click",()=>{
    if(state.beautyAuto.landmarks || services.webcam?.isActive()) {services.history.pushHistory();state.beautyAuto.settings={...services.effects.automatic.natural(),forehead:state.beautyAuto.settings.forehead??.5};services.ui.refresh();services.workspace.requestFullRender();}
    else return services.detector.analyze(true);
  });
  $("beautyAnalyze").addEventListener("click",()=>services.detector.analyze());
  $("beautyShowRegions").addEventListener("change",e=>{state.beautyShowRegions=e.target.checked;services.overlay.drawBrush();});
  $("beautyRefine").addEventListener("change",e=>{state.beautyRefine=e.target.checked;services.ui.refresh();services.overlay.drawBrush();});
  for(const [id,field,scale] of [["beautyRadius","beautyRadius",1],["beautyStrength","beautyStrength",.01]]) {
    $(id).addEventListener("input",e=>{state[field]=+e.target.value*scale;$(id+"Val").textContent=e.target.value+(id==="beautyStrength"?"%":"");services.overlay.drawBrush();});
  }
  services.ui.refresh();return {endGesture(){gesture=null;}};
});
window.ImageEditor.registerModuleComponent("beauty", "interaction", ({state,dom,services})=>{
  const {overlay}=dom;
  let pointer=null, last=null, stroke=null;
  function add(p) {
    const point={x:Math.max(0,Math.min(1,p.x/state.workW)),y:Math.max(0,Math.min(1,p.y/state.workH))};
    stroke.points.push(point);services.effects.dab(state.outData,stroke,point);
  }
  overlay.addEventListener("pointerdown",e=>{
    if(!state.beautyRefine||!state.orig||state.spaceDown||state.panning||state.peekDown||state.dragging||(e.pointerType==="mouse"&&e.button!==0)) return;
    e.preventDefault();
    services.history.pushHistory();state.dragging=true;pointer=e.pointerId;
    overlay.setPointerCapture(pointer);
    stroke={tool:state.beautyTool,radius:state.beautyRadius/1024,strength:state.beautyStrength,color:state.beautyColor,brightness:state.beautyBrightness,points:[]};
    state.beautyStrokes.push(stroke);last=services.viewport.toWork(e);add(last);services.workspace.present();
  });
  overlay.addEventListener("pointermove",e=>{
    const p=services.viewport.toWork(e);state.hoverX=p.x;state.hoverY=p.y;services.overlay.drawBrush();
    if(!state.dragging||e.pointerId!==pointer||state.panning) return;
    const distance=Math.hypot(p.x-last.x,p.y-last.y),step=Math.max(1,stroke.radius*Math.max(state.workW,state.workH)*.3);
    const count=Math.floor(distance/step);
    if(!count) return;
    const start=last;
    for(let j=1;j<=count;j++) {last={x:start.x+(p.x-start.x)*j*step/distance,y:start.y+(p.y-start.y)*j*step/distance};add(last);}
    services.workspace.present();
  });
  function end(e) {if(e.pointerId!==pointer) return;state.dragging=false;pointer=null;stroke=null;}
  for(const event of ["pointerup","pointercancel","lostpointercapture"]) overlay.addEventListener(event,end);
  overlay.addEventListener("pointerleave",()=>{state.hoverX=-1;services.overlay.drawBrush();});
  window.addEventListener("blur",()=>{state.dragging=false;pointer=null;stroke=null;});
  return {};
});
