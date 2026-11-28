(async()=>{
 const results=[]; const check=(x,msg)=>{if(!x)throw Error(msg);results.push(msg);};
 try{
 const {state:s,services:v,dom:d}=window.app;
 const image=document.createElement('canvas');image.width=200;image.height=200;image.getContext('2d').fillStyle='#aabbcc';image.getContext('2d').fillRect(0,0,200,200);v['image-input'].setOriginal(image);
 const pts=[{x:20,y:20},{x:100,y:20},{x:100,y:100},{x:20,y:100}];s.features=[{name:'Left eye',pts}];v.ui.updateSelectionStatus();
 const shape=(x,y,w,h,op='union')=>({op,nodes:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([x,y])=>({x,y,in:{x,y},out:{x,y}}))});
 const set=(op)=>{s.features[0].mask={feather:0,shapes:[shape(20,20,80,80),shape(60,60,80,80,op)]};};
 for(const [op,a,b,c] of [['union',true,true,true],['subtract',true,false,false],['intersect',false,true,false],['exclude',true,false,true]]){set(op);check(v.masks.hit(0,{x:30,y:30})===a&&v.masks.hit(0,{x:80,y:80})===b&&v.masks.hit(0,{x:120,y:120})===c,op+' coverage');}
 s.features[0].mask={feather:0,shapes:[shape(20,20,100,100),shape(40,40,20,20,'subtract'),shape(150,150,30,30)]};
 s.activeFeature=0;s.selectedFeatures.add(0);v.brushes.applyDragRegion(100,50,10,5,{x:60,y:60});
 check(s.dispX[50*200+50]===0,'hole excluded from actual distortion');check(s.dispX[160*200+160]!==0,'disconnected region receives distortion');
 v.masks.begin(0);const before=JSON.stringify(s.features[0].mask);s.maskSession.model.feather=9;v.masks.cancel();check(JSON.stringify(s.features[0].mask)===before,'Cancel discards draft');
 v.masks.begin(0);s.maskSession.model.feather=7;v.masks.key({key:'Enter',preventDefault(){}},false);check(s.features[0].mask.feather===7&&!s.maskSession,'Enter applies');v.history.undo();check(s.features[0].mask.feather===0,'Undo restores mask');v.history.redo();check(s.features[0].mask.feather===7,'Redo restores mask');
 v.masks.begin(0);let draft=s.maskSession;const old=draft.model.shapes[0].nodes[0].x;
 for(const zoom of [1,2,4]){v.viewport.applyZoom(zoom);const rect=d.overlay.getBoundingClientRect();const event={clientX:rect.left+old/200*rect.width,clientY:rect.top+20/200*rect.height,pointerId:1,preventDefault(){}};const p=v.viewport.toWork(event);check(Math.abs(p.x-old)<.01&&Math.abs(p.y-20)<.01,'coordinate alignment zoom '+zoom);}

 const ns=draft.model.shapes[0].nodes, count=ns.length;
 const rect=d.overlay.getBoundingClientRect();
 d.overlay.dispatchEvent(new MouseEvent('dblclick',{clientX:rect.left+70/200*rect.width,clientY:rect.top+20/200*rect.height,bubbles:true}));
 check(ns.length===count+1,'double click inserts curve point');
 v.masks.key({key:'Delete',preventDefault(){}},false);check(ns.length===count,'Delete removes selected point');
 while(ns.length>3)v.masks.key({key:'Delete',preventDefault(){}},false);
 v.masks.key({key:'Delete',preventDefault(){}},false);check(ns.length===3,'Delete preserves valid closed path');
 v.masks.pointerDown({pointerId:1,preventDefault(){}},{x:20,y:20});
 v.masks.pointerMove({}, {x:25,y:25});v.masks.pointerUp();check(ns[0].x===25&&ns[0].in.x===25,'anchor drag moves handles');
 ns[0].out={x:35,y:25};v.masks.pointerDown({pointerId:1,preventDefault(){}},{x:35,y:25});v.masks.pointerMove({}, {x:40,y:30});v.masks.pointerUp();check(ns[0].out.x===40,'Bezier handle drag');
 const button=text=>[...d.$('maskControls').querySelectorAll('button')].find(b=>b.textContent===text);
 button('Draw closed shape').click();for(const p of [{x:140,y:20},{x:180,y:20},{x:180,y:50},{x:140,y:20}])v.masks.pointerDown({preventDefault(){}},p);
 check(!draft.draft&&draft.model.shapes.length===4,'drawing closes additional shape');
 button('Reset mask').click();check(s.maskSession.model.shapes.length===1&&s.maskSession.model.feather===0,'Reset restores detected outline');
 const resetMask=structuredClone(s.maskSession.model);resetMask.feather=5;const data=v.masks.raster(resetMask).data;check(data[(20*200+60)*4+3]>0&&data[(20*200+60)*4+3]<255,'feather preview has partial coverage');
 v.masks.cancel();s.selectedFeatures.clear();v.masks.begin(0);check(!s.selectedFeatures.size,'editing does not select checkbox');const prior=s.dispX.slice();v.brushes.applyDragRegion(100,50,10,5,{x:60,y:60});check(prior.every((x,i)=>x===s.dispX[i]),'distortion disabled while editing');v.masks.cancel();
 for(const lang of ['fr','en']){d.$('language').value=lang;d.$('language').dispatchEvent(new Event('change'));check(d.$('featureList').textContent.includes(lang==='fr'?'Modifier le masque':'Edit mask'),'feature labels '+lang);v.masks.begin(0);check(d.$('maskControls').textContent.includes(lang==='fr'?'Appliquer le masque':'Apply mask'),'mask controls '+lang);v.masks.cancel();}
 s.activeFeature=0;v.masks.key({key:'v',preventDefault(){}},false);check(!!s.maskSession,'V opens active part');
 v.masks.key({key:'Escape',preventDefault(){}},false);check(!s.maskSession,'Escape cancels');
 v.masks.begin(0);const applied=JSON.stringify(s.maskSession.model);[...d.$('maskControls').querySelectorAll('button')].find(b=>b.textContent==='Apply mask').click();check(!s.maskSession&&JSON.stringify(s.features[0].mask)===applied,'Apply button saves');
 v.viewport.applyZoom(4);d.stage.scrollLeft=30;d.stage.scrollTop=25;const r=d.overlay.getBoundingClientRect(),p=v.viewport.toWork({clientX:r.left+r.width*.3,clientY:r.top+r.height*.4});check(Math.abs(p.x-60)<.01&&Math.abs(p.y-80)<.01,'pan coordinate alignment');
 s.maxWorkDim=100;v.workspace.fitWorkspace();check(v.masks.hit(0,{x:15,y:15})&&!v.masks.hit(0,{x:25,y:25}),'mask scales with quality and retains hole');
 s.features=[{name:'Left eye',pts:[{x:20,y:50},{x:35,y:35},{x:65,y:35},{x:80,y:50},{x:65,y:60},{x:50,y:65},{x:35,y:60},{x:25,y:55}]}];
 const eye=v.masks.original(0);check(eye.shapes[0].nodes.length===4,'eye starts with four anchors');
 check(eye.shapes[0].nodes.every(p=>Number.isFinite(p.in.x)&&Number.isFinite(p.out.y)),'four-anchor eye has valid handles');
 v.masks.begin(0);check(getComputedStyle(d.overlay).cursor==='crosshair','vector cursor is visible');check(d.$('maskControls').textContent.includes('Vector tool'),'vector tool panel is visible');v.masks.cancel();
 check(!d.overlay.classList.contains('mask-editing'),'exit restores brush cursor mode');

 // The four fitted segments should follow dense, tilted, asymmetric eyelids.
 const dense=[];for(let j=0;j<16;j++){const t=j<=8?j/8:(16-j)/8;dense.push({x:20+80*t,y:50+12*t+(j<=8?-18:10)*4*t*(1-t)});}
 s.features=[{name:'Left eye',eyeCornerIndex:8,pts:dense}];
 const fitted=v.masks.original(0).shapes[0].nodes;
 let maxError=0;
 const cubic=(a,b,t)=>{const u=1-t;return {x:u*u*u*a.x+3*u*u*t*a.out.x+3*u*t*t*b.in.x+t*t*t*b.x,y:u*u*u*a.y+3*u*u*t*a.out.y+3*u*t*t*b.in.y+t*t*t*b.y};};
 for(const p of dense){let closest=Infinity;fitted.forEach((a,j)=>{const b=fitted[(j+1)%4];for(let t=0;t<=1;t+=.001){const q=cubic(a,b,t);closest=Math.min(closest,Math.hypot(q.x-p.x,q.y-p.y));}});maxError=Math.max(maxError,closest);}
 check(maxError<.5,'four-point fit follows dense tilted eyelid within half a pixel');
 s.features[0].mask={feather:2,shapes:[shape(20,20,100,100),shape(40,40,20,20,'subtract'),shape(150,150,30,30)]};
 s.selectedFeatures=new Set([0]);s.activeFeature=0;s.faceMode=true;
 const maskBefore=JSON.stringify(s.features[0].mask);
 v.features.toggleFaceMode();check(s.faceMode===false&&JSON.stringify(s.features[0].mask)===maskBefore,'face mode off retains masks');
 check(v.features.hitFeature({x:15,y:15})===-1&&d.$('featurePanel').hidden,'face mode off disables feature interactions');
 v.features.toggleFaceMode();check(s.faceMode===true&&JSON.stringify(s.features[0].mask)===maskBefore&&s.selectedFeatures.has(0),'face mode on restores masks and selection');
 s.dispX[123]=1.25;s.dispY[123]=-2.5;s.tone[123]=.125;
 v.features.toggleFaceMode();
 const project=v.project.snapshot();const json=JSON.stringify(project);
 check(json.includes('portrait-distortion-project')&&project.version===1,'versioned project serialization');
 v['image-input'].setOriginal(image);await v.project.load(json);
 check(s.faceMode===false&&JSON.stringify(s.features[0].mask)===maskBefore,'project restores hidden editable masks');
 check(s.dispX[123]===1.25&&s.dispY[123]===-2.5&&s.tone[123]===.125,'project restores distortion and density exactly');
 check(s.srcData.data[0]===170&&s.srcData.data[1]===187,'project embeds and restores original image');
 v.features.toggleFaceMode();v.masks.begin(0);s.maskSession.model.feather=4;s.maskSession.draft=[{x:1,y:2}];
 const sessionProject=v.project.snapshot();v.masks.cancel();await v.project.load(sessionProject);
 check(s.maskSession?.model.feather===4&&s.maskSession.draft.length===1,'project restores unfinished mask editing session');
 v.masks.cancel();check(s.features[0].mask.feather===2,'restored session Cancel retains committed mask');
 const unchanged=JSON.stringify(s.features);let rejected=false;try{await v.project.load({...project,version:999});}catch{rejected=true;}
 check(rejected&&JSON.stringify(s.features)===unchanged,'invalid project leaves current work unchanged');
 d.$('language').value='fr';d.$('language').dispatchEvent(new Event('change'));check(d.$('btnSaveProject').textContent==='Enregistrer le projet'&&d.$('btnOpenProject').textContent==='Ouvrir un projet','project controls translated to French');

 const psdBytes=await v['psd-export'].create();
 check(String.fromCharCode(...psdBytes.slice(0,4))==='8BPS','PSD has Photoshop file signature');
 const decoded=window.agPsd.readPsd(psdBytes,{useImageData:true,throwForMissingFeatures:true});
 check(decoded.width===200&&decoded.height===200,'PSD exports at image resolution');
 check(decoded.children.length===3&&decoded.children[0].hidden&&decoded.children[2].hidden&&!decoded.children[1].hidden,'PSD preserves result appearance and original backup');
 const featureLayer=decoded.children[0].children[0];
 check(featureLayer.name==='Œil gauche'||featureLayer.name===v.ui.tr('Left eye'),'PSD feature layer named in interface language');
 check(featureLayer.vectorMask.paths.length===3,'PSD retains separate source shapes');
 check(featureLayer.vectorMask.paths.map(p=>p.operation).join(',')==='combine,subtract,combine','PSD retains Boolean operations');
 const knots=featureLayer.vectorMask.paths[0].knots;
 check(knots.length===4&&Math.abs(knots[0].points[2]-20)<.001&&Math.abs(knots[0].points[3]-20)<.001,'PSD anchors aligned to image coordinates');
 check(featureLayer.mask.vectorMaskFeather===2,'PSD retains editable vector feathering');
 check(decoded.imageData.data[0]===170&&decoded.children[2].imageData.data[0]===170,'PSD contains composite and original pixels');
 for(const op of ['union','subtract','intersect','exclude']){const m={shapes:[shape(10,10,20,20),shape(15,15,10,10,op)]};const vm=v['psd-export'].vectorMask(m,2,3);check(vm.paths[1].operation===(op==='union'?'combine':op)&&vm.paths[0].knots[0].points[2]===20&&vm.paths[0].knots[0].points[3]===30,'PSD operation and scaling '+op);}
 const sample=document.createElement('pre');sample.id='psd-sample';let binary='';for(let i=0;i<psdBytes.length;i+=8192)binary+=String.fromCharCode(...psdBytes.subarray(i,i+8192));sample.textContent=btoa(binary);sample.hidden=true;document.body.append(sample);

 const savedDX=s.dispX[123], savedTone=s.tone[123],savedMask=JSON.stringify(s.features[0].mask);
 v['image-input'].setOriginal(image);const imported=await v['psd-import'].load(psdBytes);
 check(imported.exact&&s.dispX[123]===savedDX&&s.tone[123]===savedTone,'PSD roundtrip restores editor distortion and density');
 check(JSON.stringify(s.features[0].mask)===savedMask,'PSD roundtrip retains exact editable source masks');
 check(s.features[0].name==='Left eye','PSD restores canonical feature names across languages');
 const edited=window.agPsd.readPsd(psdBytes);edited.children[0].children[0].vectorMask.paths[0].knots[0].points[2]=27;
 edited.children[0].children[0].mask.vectorMaskFeather=6;
 const editedBytes=window.agPsd.writePsdUint8Array(edited,{noBackground:true});
 await v['psd-import'].load(editedBytes);
 check(Math.abs(s.features[0].mask.shapes[0].nodes[0].x-27)<.001&&s.features[0].mask.feather===6,'Photoshop-style native mask edits override embedded masks');
 check(s.dispX[123]===savedDX,'native mask changes retain editor distortion');
 const older=window.agPsd.readPsd(psdBytes);delete older.imageResources.xmpMetadata;
 await v['psd-import'].load(window.agPsd.writePsdUint8Array(older,{noBackground:true}));
 check(s.features.length===1&&s.features[0].mask.shapes.length===3,'older PSD without metadata imports editable masks');
 check(s.dispX.every(v=>v===0)&&s.srcData.data[0]===170,'PSD without metadata uses merged image as base');
 const pixels=window.agPsd.readPsd(psdBytes);const pc=pixels.canvas.getContext('2d');pc.fillStyle='#ff0000';pc.fillRect(0,0,10,10);
 const changedPixels=await v['psd-import'].load(window.agPsd.writePsdUint8Array(pixels,{noBackground:true}));
 check(!changedPixels.exact&&s.srcData.data[0]===255&&s.srcData.data[1]===0&&s.dispX.every(v=>v===0),'Photoshop pixel edits retained without reapplying old distortion');
 const beforeBad=JSON.stringify(s.features);let invalid=false;try{await v['psd-import'].load(new Uint8Array([1,2,3]));}catch{invalid=true;}
 check(invalid&&JSON.stringify(s.features)===beforeBad,'invalid PSD leaves current document intact');
 await v['image-input'].loadFile(new File([psdBytes],'roundtrip.psd',{type:'application/octet-stream'}));check(s.dispX[123]===savedDX,'Upload image routes PSD by extension');
 await v.project.openFile(new File([psdBytes],'roundtrip.psd',{type:'image/vnd.adobe.photoshop'}));check(s.features[0].mask.shapes.length===3,'Open project accepts PSD');
 check(d.$('fileInput').accept.includes('.psd')&&d.$('projectInput').accept.includes('.psd'),'both file pickers list PSD');
 v.masks.begin(0);s.maskSession.model.feather=8;s.maskSession.draft=[{x:3,y:4}];
 const pendingPSD=await v['psd-export'].create();v.masks.cancel();await v['psd-import'].load(pendingPSD);
 check(s.maskSession?.model.feather===8&&s.maskSession.draft.length===1,'PSD restores pending mask session');v.masks.cancel();check(s.features[0].mask.feather===2,'Cancel after PSD roundtrip preserves committed mask');
 const removed=window.agPsd.readPsd(psdBytes);removed.children[0].children=[];
 await v['psd-import'].load(window.agPsd.writePsdUint8Array(removed,{noBackground:true}));check(s.features.length===0&&s.activeFeature===-1,'removed Photoshop masks are not resurrected from metadata');

 let dropLoad;const realOpen=v['psd-import'].openFile;v['psd-import'].openFile=file=>(dropLoad=realOpen(file));
 const transfer=new DataTransfer();transfer.items.add(new File([psdBytes],'dragged.PSD',{type:'application/octet-stream'}));
 document.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));await dropLoad;v['psd-import'].openFile=realOpen;
 check(s.dispX[123]===savedDX&&s.features.length===1,'drag and drop restores PSD project');
 await v['psd-import'].load(window.agPsd.writePsdUint8Array(older,{noBackground:true}));
 const importedOutline=JSON.stringify(s.features[0].mask);v.masks.begin(0);s.maskSession.model.feather=9;
 [...d.$('maskControls').querySelectorAll('button')].find(b=>b.textContent===v.ui.tr('Reset mask')).click();
 check(JSON.stringify(s.maskSession.model)===importedOutline,'Reset on older PSD restores imported vector outline');v.masks.cancel();
 const added=window.agPsd.readPsd(psdBytes);const copy={...added.children[0].children[0],id:2000,name:'Extra mask'};added.children[0].children.push(copy);
 const embed=await v['psd-import'].embedded(added.imageResources.xmpMetadata);embed.project.active=-1;
 await v['psd-import'].load(window.agPsd.writePsdUint8Array(added,{noBackground:true}));
 check(s.features.length===2&&s.features[1].name==='Extra mask','native vector mask added in Photoshop becomes editable feature');
 d.$('language').value='en';d.$('language').dispatchEvent(new Event('change'));await v.project.openFile(new File([psdBytes],'language.psd'));check(d.$('status').textContent.startsWith('PSD opened'),'PSD import status in English');
 d.$('language').value='fr';d.$('language').dispatchEvent(new Event('change'));await v.project.openFile(new File([psdBytes],'language.psd'));check(d.$('status').textContent.startsWith('PSD ouvert'),'PSD import status in French');

 const wide=document.createElement('canvas');wide.width=5001;wide.height=3;wide.getContext('2d').fillStyle='#234567';wide.getContext('2d').fillRect(0,0,5001,3);
 v['image-input'].setOriginal(wide);s.features=[{name:'Nose',pts:[{x:500,y:.5},{x:1000,y:.5},{x:1000,y:2}],mask:{feather:0,shapes:[shape(500,.5,500,1)]}}];s.dispX[12]=.25;
 const widePSD=await v['psd-export'].create();const wideResult=await v['psd-import'].load(widePSD);
 check(wideResult.exact&&v.workspace.natSize().w===5001&&v.workspace.natSize().h===3&&s.dispX[12]===.25,'downscaled PSD roundtrip handles rounded aspect ratio and preserves full source');

 s.maxWorkDim=200;v['image-input'].setOriginal(image);s.features=[{name:'Left eye',pts,mask:{feather:0,shapes:[shape(20,20,80,80),shape(50,50,20,20)]}}];
 v.masks.begin(0);const local=s.maskSession;const mainSteps=s.history.length;
 const maskButton=text=>[...d.$('maskControls').querySelectorAll('button')].find(b=>b.textContent===v.ui.tr(text));
 check(d.$('btnUndo').disabled&&d.$('btnRedo').disabled,'empty mask session has no undo or redo');
 const dragEvent={pointerId:1,preventDefault(){}};
 v.masks.pointerDown(dragEvent,{x:20,y:20});v.masks.pointerMove({}, {x:25,y:25});v.masks.pointerMove({}, {x:30,y:30});v.masks.pointerUp();
 check(local.undo.length===1&&!d.$('btnUndo').disabled,'anchor gesture records one local undo');
 d.$('btnUndo').click();check(local.model.shapes[0].nodes[0].x===20&&!d.$('btnRedo').disabled,'Undo button restores anchor during mask editing');
 d.$('btnRedo').click();check(local.model.shapes[0].nodes[0].x===30,'Redo button restores anchor edit');
 v.masks.key({key:'z',metaKey:true,preventDefault(){}},false);check(local.model.shapes[0].nodes[0].x===20,'Cmd Z undoes mask edit');
 v.masks.key({key:'z',metaKey:true,shiftKey:true,preventDefault(){}},false);check(local.model.shapes[0].nodes[0].x===30,'Cmd Shift Z redoes mask edit');
 v.masks.key({key:'z',ctrlKey:true,preventDefault(){}},false);v.masks.key({key:'y',ctrlKey:true,preventDefault(){}},false);check(local.model.shapes[0].nodes[0].x===30,'Ctrl Z and Ctrl Y route to mask history');
 const n0=local.model.shapes[0].nodes[0];n0.out={x:45,y:30};
 v.masks.pointerDown(dragEvent,{x:45,y:30});v.masks.pointerMove({}, {x:50,y:35});v.masks.pointerUp();v.history.undo();check(local.model.shapes[0].nodes[0].out.x===45,'handle drag can be undone');v.history.redo();
 const slider=d.$('maskControls').querySelector('input[type=range]'),beforeSlider=local.undo.length;
 slider.value='3';slider.dispatchEvent(new Event('input'));slider.value='7';slider.dispatchEvent(new Event('input'));slider.dispatchEvent(new Event('change'));
 check(local.undo.length===beforeSlider+1,'feather slider gesture records one undo');v.history.undo();check(local.model.feather===0,'Undo restores feathering');v.history.redo();check(local.model.feather===7,'Redo restores feathering');
 const shapeSelect=d.$('maskControls').querySelector('select');shapeSelect.value='1';shapeSelect.dispatchEvent(new Event('change'));
 maskButton('Subtract').click();v.history.undo();check(local.model.shapes[1].op==='union','Undo restores Boolean operation');v.history.redo();check(local.model.shapes[1].op==='subtract','Redo restores Boolean operation');
 maskButton('Delete shape').click();v.history.undo();check(local.model.shapes.length===2&&local.shape===1,'Undo restores deleted shape and selection');
 maskButton('Draw closed shape').click();v.masks.pointerDown(dragEvent,{x:130,y:20});v.masks.pointerDown(dragEvent,{x:160,y:20});v.masks.pointerDown(dragEvent,{x:150,y:50});v.masks.pointerDown(dragEvent,{x:130,y:20});
 check(local.model.shapes.length===3&&local.draft===null,'new closed shape recorded');v.history.undo();check(local.model.shapes.length===2&&local.draft.length===3,'Undo reopens just-closed draft');v.history.redo();check(local.model.shapes.length===3&&!local.draft,'Redo closes drawn shape');
 v.masks.key({key:'Delete',preventDefault(){}},false);check(local.model.shapes[2].nodes.length===3,'Delete keeps triangle valid');
 const oldReset=JSON.stringify(local.model);maskButton('Reset mask').click();v.history.undo();check(JSON.stringify(local.model)===oldReset,'Reset mask is undoable within session');
 const redoCount=local.redo.length;maskButton('Edit points').click();check(local.redo.length===redoCount,'no-op action retains redo');
 maskButton('Draw closed shape').click();check(local.redo.length===0,'new edit clears local redo');maskButton('Edit points').click();
 check(s.history.length===mainSteps,'local edits do not pollute main history');
 const committed=JSON.stringify(local.model);v.masks.key({key:'Enter',preventDefault(){}},false);
 check(!s.maskSession&&local.undo.length===0&&local.redo.length===0,'Enter purges mask-session undo and redo');
 check(s.history.length===mainSteps+1&&JSON.stringify(s.features[0].mask)===committed,'Enter commits mask as one main history step');
 v.history.undo();check(s.features[0].mask.shapes[0].nodes[0].x===20,'main Undo reverts entire applied mask');v.history.redo();check(JSON.stringify(s.features[0].mask)===committed,'main Redo restores applied mask');
 v.masks.begin(0);check(s.maskSession.undo.length===0&&s.maskSession.redo.length===0,'reopening mask starts with clean history');
 const editSession=s.maskSession;v.masks.key({key:'Delete',preventDefault(){}},false);check(editSession.model.shapes[0].nodes.length===3,'point deletion recorded');v.history.undo();check(editSession.model.shapes[0].nodes.length===4,'Undo restores deleted point');
 const insertRect=d.overlay.getBoundingClientRect();d.overlay.dispatchEvent(new MouseEvent('dblclick',{clientX:insertRect.left+insertRect.width*.5,clientY:insertRect.top+insertRect.height*.3,bubbles:true}));
 check(editSession.model.shapes[0].nodes.length===5,'point insertion recorded');v.history.undo();check(editSession.model.shapes[0].nodes.length===4,'Undo restores curve before insertion');v.history.redo();check(editSession.model.shapes[0].nodes.length===5,'Redo restores inserted point');
 const beforeCancel=s.history.length;maskButton('Reset mask').click();const cancelSession=s.maskSession;v.masks.cancel();check(s.history.length===beforeCancel&&cancelSession.undo.length===0&&JSON.stringify(s.features[0].mask)===committed,'Cancel discards edits and session history');

 s.maxWorkDim=200;const zoomImage=document.createElement('canvas');zoomImage.width=1800;zoomImage.height=1200;v['image-input'].setOriginal(zoomImage);
 const visiblePoint=()=>{const image=d.overlay.getBoundingClientRect(),stage=d.stage.getBoundingClientRect();const left=Math.max(image.left,stage.left),top=Math.max(image.top,stage.top),right=Math.min(image.right,stage.left+d.stage.clientWidth),bottom=Math.min(image.bottom,stage.top+d.stage.clientHeight);return {clientX:left+(right-left)*.3,clientY:top+(bottom-top)*.65};};
 const anchored=(label,action)=>{const point=visiblePoint(),before=v.viewport.toWork(point);d.stage.dispatchEvent(new PointerEvent('pointermove',{...point,bubbles:true}));action(point);const after=d.overlay.getBoundingClientRect();const err=Math.max(Math.abs(after.left+before.x/s.workW*after.width-point.clientX),Math.abs(after.top+before.y/s.workH*after.height-point.clientY));check(err<=1.1,label+' (drift '+err.toFixed(2)+'px)');};
 anchored('wheel zoom anchors cursor on centered small image',point=>d.stage.dispatchEvent(new WheelEvent('wheel',{...point,deltaY:-140,bubbles:true,cancelable:true})));
 anchored('wheel zoom out anchors cursor',point=>d.stage.dispatchEvent(new WheelEvent('wheel',{...point,deltaY:80,bubbles:true,cancelable:true})));
 v.viewport.applyZoom(5);d.stage.scrollLeft+=55;d.stage.scrollTop+=30;
 anchored('wheel zoom remains anchored after pan',point=>d.stage.dispatchEvent(new WheelEvent('wheel',{...point,deltaY:-100,bubbles:true,cancelable:true})));
 anchored('zoom button anchors last image mouse position',()=>d.$('zoomSeg').querySelector('[data-z=in]').click());
 anchored('keyboard zoom anchors mouse position',()=>d.stage.dispatchEvent(new KeyboardEvent('keydown',{key:'-',code:'Minus',ctrlKey:true,bubbles:true,cancelable:true})));
 anchored('arrow zoom anchors mouse position',()=>d.stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',bubbles:true,cancelable:true})));
 s.features=[{name:'Left eye',pts,mask:{feather:0,shapes:[shape(20,20,80,80)]}}];v.masks.begin(0);const beforeZoomMask=JSON.stringify(s.maskSession.model);
 anchored('wheel zoom anchors cursor in vector mode',point=>d.stage.dispatchEvent(new WheelEvent('wheel',{...point,deltaY:-60,bubbles:true,cancelable:true})));
 check(JSON.stringify(s.maskSession.model)===beforeZoomMask&&s.maskSession.undo.length===0,'zoom does not edit mask or its history');v.masks.cancel();
 anchored('zoom maximum preserves pointer anchor',point=>v.viewport.zoomAtPointer(99,point));check(s.zoom===8,'zoom maximum enforced');
 anchored('zoom minimum preserves pointer anchor',point=>v.viewport.zoomAtPointer(.1,point));check(s.zoom===1,'zoom minimum enforced');
 v.viewport.resetZoom();const fitRect=d.overlay.getBoundingClientRect(),stageRect=d.stage.getBoundingClientRect();check(Math.abs(fitRect.left+fitRect.width/2-stageRect.left-d.stage.clientWidth/2)<=1&&Math.abs(fitRect.top+fitRect.height/2-stageRect.top-d.stage.clientHeight/2)<=1,'reset zoom centers image');

 for(const [fx,fy] of [[.03,.03],[.97,.03],[.03,.97],[.97,.97]]){
   v.viewport.resetZoom();v.viewport.applyZoom(8);const stage=d.stage.getBoundingClientRect();const point={clientX:stage.left+d.stage.clientWidth*fx,clientY:stage.top+d.stage.clientHeight*fy};const before=v.viewport.toWork(point);v.viewport.zoomAtPointer(1,point);const after=d.overlay.getBoundingClientRect();const drift=Math.max(Math.abs(after.left+before.x/s.workW*after.width-point.clientX),Math.abs(after.top+before.y/s.workH*after.height-point.clientY));check(drift<=1.1,'zoom out remains anchored near viewport corner '+fx+','+fy);
 }

 v.viewport.resetZoom();v.viewport.applyZoom(3);d.stage.scrollLeft+=35;d.stage.scrollTop+=25;const zoomProject=v.project.snapshot();
 await v.project.load(zoomProject);const restoredView=v.project.snapshot().view;
 check(Math.abs(restoredView.center.x-zoomProject.view.center.x)<.006&&Math.abs(restoredView.center.y-zoomProject.view.center.y)<.006&&s.zoom===3,'project preserves zoom and pan with mouse-anchor layout');
 const legacyProject=structuredClone(zoomProject);delete legacyProject.view.center;legacyProject.view.zoom=1;legacyProject.view.left=0;legacyProject.view.top=0;
 await v.project.load(legacyProject);const legacyBounds=d.overlay.getBoundingClientRect(),legacyStage=d.stage.getBoundingClientRect();
 check(Math.abs(legacyBounds.left+legacyBounds.width/2-legacyStage.left-d.stage.clientWidth/2)<=1&&Math.abs(legacyBounds.top+legacyBounds.height/2-legacyStage.top-d.stage.clientHeight/2)<=1,'older projects open with image centered and visible');
 const el=document.createElement('pre');el.id='test-results';el.textContent='PASS '+results.length+'\n'+results.join('\n');document.body.append(el);
 }catch(error){const el=document.createElement('pre');el.id='test-results';el.textContent='FAIL '+error.stack+'\n'+results.join('\n');document.body.append(el);}
})();
