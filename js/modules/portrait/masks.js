/* Editable source paths in natural image coordinates; Boolean coverage is rasterized
   at workspace resolution, shared by preview, picking and distortion. */
"use strict";
window.ImageEditor.registerModuleComponent("portrait", "masks", ({ state, dom, services }) => {
  const { $, overlay, bctx, view } = dom;
  const clone = x => structuredClone(x);
  const canvas = () => { const c = document.createElement("canvas"); c.width = state.workW; c.height = state.workH; return c; };
  const node = p => ({ x:p.x, y:p.y, in:{x:p.x,y:p.y}, out:{x:p.x,y:p.y} });
  // Least-squares cubic fitting follows the measured eyelid rather than using
  // generic oval tangents. The corners and lid apices remain exact anchors.
  function fitControls(samples) {
    const a = samples[0], b = samples[samples.length - 1];
    const lengths = [0];
    for (let j = 1; j < samples.length; j++) lengths.push(lengths[j-1] + Math.hypot(samples[j].x-samples[j-1].x, samples[j].y-samples[j-1].y));
    let aa=0, ab=0, bb=0, ax=0, ay=0, bx=0, by=0;
    samples.forEach((p,j) => {
      const t=lengths[j]/(lengths.at(-1)||1), u=1-t;
      const f=3*u*u*t, g=3*u*t*t;
      const x=p.x-u*u*u*a.x-t*t*t*b.x, y=p.y-u*u*u*a.y-t*t*t*b.y;
      aa+=f*f;ab+=f*g;bb+=g*g;ax+=f*x;ay+=f*y;bx+=g*x;by+=g*y;
    });
    const det=aa*bb-ab*ab;
    if(det<1e-9)return [{x:a.x+(b.x-a.x)/3,y:a.y+(b.y-a.y)/3},{x:a.x+2*(b.x-a.x)/3,y:a.y+2*(b.y-a.y)/3}];
    return [{x:(ax*bb-bx*ab)/det,y:(ay*bb-by*ab)/det},{x:(bx*aa-ax*ab)/det,y:(by*aa-ay*ab)/det}];
  }
  function eyeNodes(feature) {
    const pts=feature.pts, corner=feature.eyeCornerIndex ?? 3;
    const a=pts[0], b=pts[corner], dx=b.x-a.x, dy=b.y-a.y;
    const distance=p=>Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x));
    const apex=(start,end)=>{let best=start;for(let j=start+1;j<end;j++)if(distance(pts[j])>distance(pts[best]))best=j;return best;};
    const indices=[0,apex(1,corner),corner,apex(corner+1,pts.length)];
    const nodes=indices.map(j=>node(pts[j]));
    nodes.forEach((p,j)=>{
      const end=j===3?pts.length:indices[j+1];
      const samples=pts.slice(indices[j],end+1);
      if(j===3)samples.push(pts[0]);
      const [out, incoming]=fitControls(samples);p.out=out;nodes[(j+1)%4].in=incoming;
    });
    return nodes;
  }
  function original(i) {
    const feature = state.features[i], pts = feature.pts, n = pts.length;
    if (feature.originalMask) return clone(feature.originalMask);
    if (["Left eye", "Right eye"].includes(feature.name) && n >= 6) {
      return { feather: 0, shapes: [{ op: "union", nodes: eyeNodes(feature) }] };
    }
    const nodes = pts.map((p,j) => node({x:(p.x+pts[(j+n-1)%n].x)/2,y:(p.y+pts[(j+n-1)%n].y)/2}));
    nodes.forEach((a,j) => { const b=nodes[(j+1)%n], p=pts[j]; a.out={x:a.x+2/3*(p.x-a.x),y:a.y+2/3*(p.y-a.y)}; b.in={x:b.x+2/3*(p.x-b.x),y:b.y+2/3*(p.y-b.y)}; });
    return { feather:0, shapes:[{op:"union",nodes}] };
  }
  const originals = new WeakMap();
  function model(i) { const f=state.features[i]; if(f.mask)return f.mask; if(!originals.has(f))originals.set(f,original(i));return originals.get(f); }
  function scale() { const n=services.workspace.natSize(); return {x:state.workW/n.w,y:state.workH/n.h}; }
  function natural(p) { const s=scale(); return {x:p.x/s.x,y:p.y/s.y}; }
  function path(shape) { const p=new Path2D(), ns=shape.nodes; if(ns.length<3)return p; p.moveTo(ns[0].x,ns[0].y); ns.forEach((a,j)=>{const b=ns[(j+1)%ns.length];p.bezierCurveTo(a.out.x,a.out.y,b.in.x,b.in.y,b.x,b.y);});p.closePath();return p; }
  const cache=new WeakMap();
  function raster(m) {
    const key=`${state.workW}:${state.workH}`; const old=cache.get(m); if(old?.key===key)return old;
    const c=canvas(), ctx=c.getContext("2d"), s=scale();
    m.shapes.forEach((shape,j)=>{ const layer=canvas(), l=layer.getContext("2d");l.scale(s.x,s.y);l.fillStyle="white";l.fill(path(shape));ctx.globalCompositeOperation=j===0?"source-over":({union:"source-over",subtract:"destination-out",intersect:"destination-in",exclude:"xor"}[shape.op]);ctx.drawImage(layer,0,0); });
    if(m.feather>0){ const soft=canvas(), sc=soft.getContext("2d");sc.filter=`blur(${m.feather*s.x}px)`;sc.drawImage(c,0,0);ctx.globalCompositeOperation="copy";ctx.drawImage(soft,0,0); }
    const result={key,canvas:c,data:ctx.getImageData(0,0,c.width,c.height).data};cache.set(m,result);return result;
  }
  function coverage(i) { return raster(model(i)).data; }
  function feather(i) { return model(i).feather; }
  function setFeather(i, value) {
    const m = clone(model(i));
    m.feather = Math.max(0, Math.min(50, value));
    state.features[i].mask = m;
  }
  function hit(i,p) { const x=Math.floor(p.x),y=Math.floor(p.y);return x>=0&&y>=0&&x<state.workW&&y<state.workH&&coverage(i)[(y*state.workW+x)*4+3]>127; }
  function tint(m,color) {const c=canvas(),ctx=c.getContext("2d");ctx.drawImage(raster(m).canvas,0,0);ctx.globalCompositeOperation="source-in";ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);bctx.drawImage(c,0,0);}
  function drawSaved(i) {
    const m=model(i), selected=state.selectedFeatures.has(i), hovered=state.hoverFeature===i;
    tint(m, selected ? "rgba(91,140,255,.28)" : "rgba(91,140,255,.08)");
    const s=scale(), k=overlay.width/Math.max(1,view.getBoundingClientRect().width);
    bctx.save();bctx.scale(s.x,s.y);bctx.lineWidth=(selected?2:1.5)*k/s.x;
    bctx.strokeStyle=hovered?"#fff":selected?"#5b8cff":"rgba(139,147,167,.9)";
    if(hovered)bctx.setLineDash([5*k/s.x,4*k/s.x]);
    for(const shape of m.shapes)bctx.stroke(path(shape));bctx.restore();
  }
  // Mask edits have a separate, short-lived history. A gesture is one step.
  function snapshot(e) {
    return clone({ model: e.model, shape: e.shape, point: e.point, draft: e.draft });
  }
  function syncHistoryButtons() {
    const e = state.maskSession;
    if (!e) return;
    $("btnUndo").disabled = !e.undo.length && !e.dragBefore && !e.featherBefore;
    $("btnRedo").disabled = !e.redo.length;
  }
  function record(before) {
    const e = state.maskSession;
    if (!before || JSON.stringify([before.model, before.draft]) === JSON.stringify([e.model, e.draft])) return;
    e.undo.push(before);
    if (e.undo.length > 50) e.undo.shift();
    e.redo = [];
    syncHistoryButtons();
  }
  function flushGesture() {
    const e = state.maskSession;
    if (!e) return;
    const drag = e.dragBefore, feather = e.featherBefore;
    e.dragBefore = null; e.featherBefore = null; e.drag = null;
    record(drag); record(feather);
  }
  function change(update) {
    flushGesture();
    const before = snapshot(state.maskSession);
    update(); record(before);
    syncControls(); redraw();
  }
  function travelHistory(redo) {
    const e = state.maskSession;
    if (!e) return;
    flushGesture();
    const from = redo ? e.redo : e.undo, to = redo ? e.undo : e.redo;
    const saved = from.pop();
    if (!saved) { syncHistoryButtons(); return; }
    to.push(snapshot(e));
    Object.assign(e, clone(saved));
    syncControls(); redraw();
  }
  function undo() { travelHistory(false); }
  function redo() { travelHistory(true); }
  function begin(i) {if(state.maskSession)return;state.activeFeature=i;state.dragging=false;state.maskSession={index:i,model:clone(model(i)),shape:0,point:0,draft:null,drag:null,undo:[],redo:[],dragBefore:null,featherBefore:null};services.ui.updateSelectionStatus();redraw();}
  function finish(apply) {const e=state.maskSession;if(!e)return;if(apply){if(e.draft)return;services.history.pushHistory();state.features[e.index].mask=clone(e.model);}e.undo.length=0;e.redo.length=0;e.dragBefore=null;e.featherBefore=null;state.maskSession=null;services.ui.updateSelectionStatus();redraw();}
  function cancel(){finish(false);}
  function redraw(){syncHistoryButtons();if(state.maskSession)cache.delete(state.maskSession.model);services.overlay.drawBrush();}
  function syncControls(){const e=state.maskSession;overlay.classList.toggle("mask-editing",!!e);overlay.style.cursor="";$("featureAdjustments").hidden=!!e;const panel=$("maskControls");panel.hidden=!e;$("btnDetectEyes").disabled=!!e||state.detecting;$("btnReset").disabled=!!e;$("applyFeature").disabled=!!e||!state.selectedFeatures.size;$("btnUndo").disabled=false;$("btnRedo").disabled=false;if(!e)return;syncHistoryButtons();
    const tr=services.ui.tr;panel.replaceChildren();
    const button=(text,fn)=>{const b=document.createElement("button");b.textContent=tr(text);b.type="button";b.onclick=fn;panel.append(b);return b;};
    const heading=document.createElement("strong");heading.className="mask-tool-title";heading.textContent="✥ "+tr(e.draft ? "Draw closed shape" : "Vector tool")+" · "+tr(state.features[e.index].name);panel.append(heading);
    const editTool=button("Edit points",()=>change(()=>{e.draft=null;}));editTool.classList.toggle("on",!e.draft);
    const help=document.createElement("p");help.textContent=tr("Drag anchors and handles. Double-click an edge to insert. Delete removes a point. Click the first point to close a new shape.");panel.append(help);
    button("Draw closed shape",()=>change(()=>{e.draft=[];e.drag=null;}));
    const select=document.createElement("select");select.setAttribute("aria-label",tr("Shape"));e.model.shapes.forEach((s,i)=>{const o=new Option(`${tr("Shape")} ${i+1}`,i);select.add(o);});select.value=e.shape;select.onchange=()=>{e.shape=+select.value;e.point=0;syncControls();redraw();};panel.append(select);
    for(const [op,label] of [["union","Add / Union"],["subtract","Subtract"],["intersect","Intersect"],["exclude","Exclude"]]){const b=button(label,()=>change(()=>{e.model.shapes[e.shape].op=op;}));b.classList.toggle("on",e.model.shapes[e.shape].op===op);b.disabled=e.shape===0;}
    button("Delete shape",()=>{if(e.model.shapes.length<2)return;change(()=>{e.model.shapes.splice(e.shape,1);e.shape=0;e.point=0;});});
    const label=document.createElement("label");label.textContent=tr("Edge feathering")+` (${e.model.feather} px)`;const input=document.createElement("input");input.type="range";input.min=0;input.max=50;input.step=.5;input.value=e.model.feather;input.oninput=()=>{if(!e.featherBefore)e.featherBefore=snapshot(e);e.model.feather=+input.value;label.firstChild.textContent=tr("Edge feathering")+` (${input.value} px)`;redraw();};input.onchange=()=>{flushGesture();syncHistoryButtons();};label.append(input);panel.append(label);
    button("Reset mask",()=>change(()=>{e.model=original(e.index);e.shape=0;e.point=0;e.draft=null;}));button("Apply mask",()=>finish(true)).disabled=!!e.draft;button("Cancel",cancel);
  }
  function draw(){const e=state.maskSession;if(!e)return;tint(e.model,"rgba(43,220,170,.4)");const s=scale(),k=overlay.width/Math.max(1,view.getBoundingClientRect().width);bctx.save();bctx.scale(s.x,s.y);bctx.lineWidth=2*k/s.x;bctx.strokeStyle="#52f1c0";e.model.shapes.forEach((shape,i)=>{bctx.setLineDash(i===e.shape?[]:[4*k/s.x,4*k/s.x]);bctx.stroke(path(shape));});bctx.setLineDash([]);
    const points=e.draft||e.model.shapes[e.shape].nodes;
    if(e.draft&&points.length){bctx.beginPath();points.forEach((p,i)=>i?bctx.lineTo(p.x,p.y):bctx.moveTo(p.x,p.y));bctx.stroke();}
    points.forEach((p,i)=>{if(!e.draft && i===e.point){for(const h of [p.in,p.out]){bctx.beginPath();bctx.moveTo(p.x,p.y);bctx.lineTo(h.x,h.y);bctx.stroke();bctx.beginPath();bctx.arc(h.x,h.y,3*k/s.x,0,7);bctx.fillStyle="#fff";bctx.fill();}}bctx.fillStyle=i===e.point?"#ffcf60":"#fff";bctx.fillRect(p.x-5*k/s.x,p.y-5*k/s.y,10*k/s.x,10*k/s.y);bctx.save();bctx.strokeStyle="#111827";bctx.strokeRect(p.x-5*k/s.x,p.y-5*k/s.y,10*k/s.x,10*k/s.y);bctx.restore();});bctx.restore();}
  function pointerDown(ev,work){const e=state.maskSession,p=natural(work),tol=9*overlay.width/view.getBoundingClientRect().width/scale().x;ev.preventDefault();
    if(e.draft){change(()=>{if(e.draft.length>=3&&Math.hypot(p.x-e.draft[0].x,p.y-e.draft[0].y)<tol){e.model.shapes.push({op:"union",nodes:e.draft.map(node)});e.shape=e.model.shapes.length-1;e.point=0;e.draft=null;}else e.draft.push(p);});return;}
    const ns=e.model.shapes[e.shape].nodes;let found=null;
    ns.forEach((n,i)=>{if(Math.hypot(p.x-n.x,p.y-n.y)<tol)found={i,type:"anchor"};});
    if(!found)ns.forEach((n,i)=>{if(i!==e.point)return;for(const type of ["in","out"])if(Math.hypot(p.x-n[type].x,p.y-n[type].y)<tol)found={i,type};});
    if(found){flushGesture();e.point=found.i;e.dragBefore=snapshot(e);e.drag={...found,last:p};overlay.setPointerCapture(ev.pointerId);}redraw();}
  function pointerMove(ev,w){const e=state.maskSession;if(!e.drag)return;const p=natural(w),d=e.drag,n=e.model.shapes[e.shape].nodes[d.i];if(d.type==="anchor"){const dx=p.x-n.x,dy=p.y-n.y;n.x=p.x;n.y=p.y;for(const h of [n.in,n.out]){h.x+=dx;h.y+=dy;}}else n[d.type]=p;redraw();}
  function pointerUp(){flushGesture();syncHistoryButtons();}
  window.addEventListener("blur", pointerUp);
  const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  // De Casteljau insertion preserves the curve exactly.
  overlay.addEventListener("dblclick",ev=>{const e=state.maskSession;if(!e||e.draft)return;const p=natural(services.viewport.toWork(ev)),ns=e.model.shapes[e.shape].nodes;let best={d:Infinity};ns.forEach((a,j)=>{const b=ns[(j+1)%ns.length];for(let t=.01;t<1;t+=.01){const q=mix(mix(mix(a,a.out,t),mix(a.out,b.in,t),t),mix(mix(a.out,b.in,t),mix(b.in,b,t),t),t);const d=Math.hypot(p.x-q.x,p.y-q.y);if(d<best.d)best={d,j,t};}});if(best.d>10*overlay.width/view.getBoundingClientRect().width/scale().x)return;change(()=>{const a=ns[best.j],b=ns[(best.j+1)%ns.length],t=best.t,u=mix(a,a.out,t),v=mix(a.out,b.in,t),w=mix(b.in,b,t),l=mix(u,v,t),r=mix(v,w,t),n=node(mix(l,r,t));a.out=u;b.in=w;n.in=l;n.out=r;ns.splice(best.j+1,0,n);e.point=best.j+1;});});
  function key(ev,focused){const e=state.maskSession;if(e){if(ev.key==="Escape"||ev.key==="Enter"){ev.preventDefault();finish(ev.key==="Enter");return true;}if(!focused&&["Delete","Backspace"].includes(ev.key)){ev.preventDefault();const ns=e.model.shapes[e.shape].nodes;if(ns.length>3)change(()=>{ns.splice(e.point,1);e.point=Math.min(e.point,ns.length-1);});return true;}if((ev.metaKey||ev.ctrlKey)&&["z","y"].includes(ev.key.toLowerCase())){ev.preventDefault();if(ev.key.toLowerCase()==="y"||ev.shiftKey)redo();else undo();return true;}}else if(!focused&&!ev.metaKey&&!ev.ctrlKey&&ev.key.toLowerCase()==="v"&&state.activeFeature>=0){ev.preventDefault();begin(state.activeFeature);return true;}return false;}
  return {begin,cancel,syncControls,coverage,feather,setFeather,hit,draw,drawSaved,pointerDown,pointerMove,pointerUp,key,original,raster,undo,redo};
});
