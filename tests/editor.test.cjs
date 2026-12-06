"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");

// A deterministic component harness, not a replacement for a browser canvas.
class Element {
  constructor() {
    this.listeners = {};
    this.style = { setProperty() {} };
    this.classList = { toggle() {}, add() {}, remove() {} };
    this.children = [];
    this.width = 16; this.height = 16;
    this.clientWidth = 800; this.clientHeight = 600;
    this.scrollLeft = 0; this.scrollTop = 0;
    this.value = "0";
  }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  async emit(type, event = {}) {
    for (const callback of this.listeners[type] || []) await callback({ target: this, currentTarget: this, ...event });
  }
  dispatchEvent(event) {for(const callback of this.listeners[event.type]||[]) callback({type:event.type,target:this});return true;}
  querySelectorAll() { return []; }
  replaceChildren() { this.children = []; }
  append(...children) { this.children.push(...children); }
  setAttribute() {}
  closest() { return null; }
  focus() {}
  setPointerCapture() {}
  hasPointerCapture() { return false; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
  click() { return this.emit("click"); }
  getContext() {
    if (this.context) return this.context;
    this.context = new Proxy({
      drawImage: source => { this.source = source; this.pixels=null; },
      getImageData: (_x, _y, width, height) => {
        const image = { width, height, data: new Uint8ClampedArray(width * height * 4) };
        const pixels=this.pixels||this.source?.pixels;
        if(pixels) {
          for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
            const sx=Math.min(pixels.width-1,Math.floor((x+.5)*pixels.width/width)),sy=Math.min(pixels.height-1,Math.floor((y+.5)*pixels.height/height));
            image.data.set(pixels.data.subarray((sy*pixels.width+sx)*4,(sy*pixels.width+sx)*4+4),(y*width+x)*4);
          }
          return image;
        }
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          image.data.set([(x * 17) % 256, (y * 23) % 256, (x * 7 + y * 11) % 256, 255], i);
        }
        return image;
      },
      putImageData: image => { this.pixels = image; }
    }, { get(target, name) { return target[name] || (() => {}); } });
    return this.context;
  }
  toDataURL() {
    const header = Buffer.alloc(33);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(header);
    header.writeUInt32BE(13,8); header.write("IHDR",12);
    header.writeUInt32BE(this.width,16); header.writeUInt32BE(this.height,20);
    return "data:image/png;base64," + header.toString("base64");
  }
}

function boot(fixture = null, entry = "photo-distortion-editor.html", environment = {}) {
  const nodes = new Map();
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  const document = new Element();
  Object.assign(document, {
    body: new Element(), documentElement: new Element(), getElementById: $,
    querySelector: () => document.body,
    createTreeWalker: () => ({ nextNode: () => false }),
    createElement: tag => {
      const element = new Element();
      if (tag === "video") Object.assign(element, { pause() {}, async play() {}, videoWidth: 16, videoHeight: 16, readyState: 2 });
      return element;
    }, createTextNode: text => ({ textContent: text })
  });
  const window = Object.assign(new Element(),environment.window||{});
  const context = vm.createContext({ window, document, console, setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, Blob, Response, DecompressionStream,
    structuredClone, btoa, atob, Event, ...environment.globals, Path2D: class {moveTo(){} bezierCurveTo(){} closePath(){}}, Option: class {}, Image: Element, NodeFilter: { SHOW_TEXT: 4 },
    ImageData: class { constructor(width, height) { this.width = width; this.height = height; this.data = new Uint8ClampedArray(width * height * 4); } }
  });
  const html = fs.readFileSync(path.join(root, entry), "utf8");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  let app;
  for (const script of scripts) {
    if (script === "local-demo-private.js") continue;
    if (fixture && (script.includes("/modules/retouch/") || script.includes("/vendor/"))) continue;
    if (fixture && script === "photo-distortion-editor.js") {
      vm.runInContext(fixture, context);
      app = window.ImageEditor.start({ module: "test-tools" });
      continue;
    }
    const filename = path.join(root, script);
    assert.ok(fs.existsSync(filename), `Missing script: ${script}`);
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    if (script === "js/core.js") {
      const api = window.PortraitEditor;
      window.ImageEditor = window.PortraitEditor = { ...api, start(order) { app = api.start(order); return app; } };
    }
  }
  if(environment.initialImage!==false) app.services["image-input"].setOriginal({ width: 16, height: 16 });
  return { ...app, $, window, context };
}

test("all scripts load; startup and component registration are guarded", () => {
  const app = boot();
  assert.equal(app.state.workW, 16);
  assert.equal(Object.keys(app.services).length, 24);
  assert.throws(() => app.window.PortraitEditor.start([]), /already started/);
  assert.throws(() => app.window.PortraitEditor.register("ui", () => {}), /Duplicate/);
});

test("geometry handles interior, exterior and degenerate segments", () => {
  const geometry = boot().services.geometry;
  assert.equal(geometry.distToSeg({x: 2,y: 3}, {x: 0,y: 0}, {x: 4,y: 0}), 3);
  assert.equal(geometry.distToSeg({x: 3,y: 4}, {x: 0,y: 0}, {x: 0,y: 0}), 5);
  const polygon = [{x: 0,y: 0},{x: 10,y: 0},{x: 10,y: 10},{x: 0,y: 10}];
  assert.equal(geometry.pointInPoly({x: 5,y: 5}, polygon), true);
  assert.equal(geometry.pointInPoly({x: 15,y: 5}, polygon), false);
});

test("pull, push and swirl affect displacement; undo, redo and reset restore it", () => {
  for (const mode of ["pull", "push", "swirl"]) {
    const { state, services } = boot();
    state.mode = mode; state.radius = 4;
    services.history.pushHistory();
    services.brushes.applyDrag(8, 8, 2, 1);
    assert.ok(state.dispX.some(value => value !== 0), mode);
    if (mode !== "swirl") assert.equal(state.dispX[8 * 16 + 8], mode === "pull" ? 2 : -2);
    const edited = Array.from(state.dispX);
    services.history.undo();
    assert.ok(state.dispX.every(value => value === 0));
    services.history.redo();
    assert.deepEqual(Array.from(state.dispX), edited);
    services.history.reset();
    assert.ok(state.dispX.every(value => value === 0));
    services.history.undo();
    assert.deepEqual(Array.from(state.dispX), edited);
  }
});

test("density paints light and dark, and survives quality changes with history", () => {
  const { state, services } = boot();
  state.mode = "density"; state.radius = 4;
  services.history.pushHistory();
  services.brushes.applyDrag(8, 8, 0, 0);
  assert.ok(state.tone[8 * 16 + 8] > 0);
  state.darkenStroke = true;
  services.brushes.applyDrag(8, 8, 0, 0);
  services.brushes.applyDrag(8, 8, 0, 0);
  assert.ok(state.tone[8 * 16 + 8] < 0);
  state.maxWorkDim = 8;
  services.workspace.fitWorkspace();
  assert.equal(state.workW, 8);
  assert.ok(state.tone.some(value => value < 0));
  services.history.undo();
  assert.ok(state.tone.every(value => value === 0));
  assert.ok([...state.dispX, ...state.dispY, ...state.tone].every(Number.isFinite));
});

test("feature controls apply selected-region adjustments and selection UI", async () => {
  const { state, services, $ } = boot();
  state.features = [{ name: "Left eye", pts: [{x: 5,y: 5},{x: 9,y: 5},{x: 9,y: 9},{x: 5,y: 9}] }];
  state.selectedFeatures.add(0); state.activeFeature = 0;
  services.ui.updateSelectionStatus();
  assert.equal($("applyFeature").disabled, false);
  assert.equal($("brushPanel").hidden, true);
  $("featureScale").value = "20";
  await $("applyFeature").emit("click");
  assert.ok(state.dispX.some(value => value !== 0));
  assert.equal(state.history.length, 1);
  services.history.undo();
  assert.ok(state.dispX.every(value => value === 0));
});

test("face feather control updates selected masks and supports undo and redo", async () => {
  const { state, services, $ } = boot();
  const pts = [{x: 2,y: 2},{x: 6,y: 2},{x: 6,y: 6},{x: 2,y: 6}];
  state.features = ["Left eyebrow", "Right eyebrow", "Mouth"].map(name => ({ name, pts }));
  state.selectedFeatures = new Set([0, 1]); state.activeFeature = 0;
  services.ui.updateSelectionStatus();
  assert.equal($("featureFeather").disabled, false);
  $("featureFeather").value = "12.5";
  await $("featureFeather").emit("input");
  await $("featureFeather").emit("change");
  assert.equal(services.masks.feather(0), 12.5);
  assert.equal(services.masks.feather(1), 12.5);
  assert.equal(services.masks.feather(2), 0);
  services.history.undo();
  assert.equal(services.masks.feather(0), 0);
  assert.equal($("featureFeatherVal").textContent, "0 px");
  services.history.redo();
  assert.equal(services.masks.feather(1), 12.5);
  assert.equal($("featureFeatherVal").textContent, "12.5 px");
});

test("field sampling covers single-pixel dimensions and clamps coordinates", () => {
  const { sampleField } = boot().services.workspace;
  assert.equal(sampleField([7], 1, 1, 99, -2), 7);
  assert.equal(sampleField([0, 10], 1, 2, 0, .5), 5);
  assert.equal(sampleField([0, 10], 2, 1, .5, 0), 5);
  assert.equal(sampleField([0, 10, 20, 30], 2, 2, .5, .5), 15);
  assert.equal(sampleField([0, 10, 20, 30], 2, 2, 99, 99), 30);
});

test("export completes and re-enables the download control", async () => {
  const { $, state } = boot();
  await $("btnDownload").emit("click");
  assert.equal($("btnDownload").disabled, false);
  assert.match(state.lastStatus, /^Saved 16×16 PNG/);
});

test("loading another image clears edits, selection and redo history", () => {
  const { state, services } = boot();
  services.history.pushHistory();
  services.brushes.applyDrag(8, 8, 2, 1);
  services.history.undo();
  state.features = [{name: "Eye", pts: []}];
  state.selectedFeatures.add(0);
  services["image-input"].setOriginal({width: 16,height: 16});
  assert.equal(state.history.length, 0);
  assert.equal(state.redoHistory.length, 0);
  assert.equal(state.features.length, 0);
  assert.equal(state.selectedFeatures.size, 0);
  assert.ok(state.dispX.every(value => value === 0));
});

test("pointer gestures and keyboard shortcuts route across components", async () => {
  const { $, state, window } = boot();
  const event = { clientX: 8, clientY: 8, pointerType: "mouse", button: 0, pointerId: 1, preventDefault() {} };
  await $("overlay").emit("pointerdown", event);
  await $("overlay").emit("pointermove", { ...event, clientX: 10 });
  await $("overlay").emit("pointerup", event);
  assert.ok(state.dispX.some(value => value !== 0));
  const key = { target: $("stage"), preventDefault() {} };
  await window.emit("keydown", { ...key, key: "p", code: "KeyP" });
  assert.equal(state.peekDown, true);
  assert.equal($("view").pixels, state.srcData);
  await window.emit("keyup", { ...key, key: "p", code: "KeyP" });
  assert.equal(state.peekDown, false);
  assert.equal($("view").pixels, state.outData);
  await window.emit("keydown", { ...key, key: "ArrowUp", code: "ArrowUp" });
  assert.equal(state.zoom, 1.25);
  await window.emit("keydown", { ...key, key: "z", code: "KeyZ", metaKey: true });
  assert.ok(state.dispX.every(value => value === 0));
});

test("language selection updates dynamic status with an English fallback", async () => {
  const { $, state, services } = boot();
  services.ui.setStatus("Nothing to undo.");
  $("language").value = "fr";
  await $("language").emit("change");
  assert.equal(state.language, "fr");
  assert.notEqual($("status").textContent, "Nothing to undo.");
  assert.equal(services.ui.tr("Untranslated example"), "Untranslated example");
  $("language").value = "en";
  await $("language").emit("change");
  assert.equal($("status").textContent, "Nothing to undo.");
});

test("clone stamp samples visible pixels, preserves its stroke source, and supports history", () => {
  const { state, services, $ } = boot();
  state.tool = "clone"; state.radius = 1;
  $("cloneOpacity").value = "100"; $("cloneHardness").value = "100"; $("cloneAligned").checked = true;
  assert.equal(services.brushes.startClone({x:8,y:8}, false), false);
  services.brushes.startClone({x:2,y:2}, true);
  const source = Array.from(state.outData.data.slice((2*16+2)*4,(2*16+2)*4+4));
  assert.equal(services.brushes.startClone({x:8,y:8}, false), true);
  assert.deepEqual(Array.from(state.outData.data.slice((8*16+8)*4,(8*16+8)*4+4)), source);
  const strokeSource = state.cloneStroke.slice();
  services.brushes.cloneDrag(12,8,4,0);
  assert.deepEqual(state.cloneStroke, strokeSource);
  assert.ok(state.clone[3][8*16+10] > 0, "continuous stroke fills gaps");
  services.history.undo();
  assert.equal(state.clone, null);
  services.history.redo();
  assert.equal(state.clone[3][8*16+8], 1);
  state.maxWorkDim = 8; services.workspace.fitWorkspace();
  assert.equal(state.clone[0].length, 64);
  assert.ok(state.clone[3].some(v => v > 0));
  services.history.reset(); assert.equal(state.clone, null);
  services.history.undo(); assert.ok(state.clone);
  services["image-input"].setOriginal({width:16,height:16});
  assert.equal(state.clone, null); assert.equal(state.cloneSource, null);
});

test("clone opacity blends and source bounds do not smear edge pixels", () => {
  const { state, services, $ } = boot();
  state.radius=1; $("cloneOpacity").value="50"; $("cloneHardness").value="100";
  services.brushes.startClone({x:0,y:0}, true);
  services.brushes.startClone({x:8,y:8}, false);
  assert.equal(state.clone[3][8*16+8], .5);
  assert.equal(state.clone[3][8*16+7], 0);
  assert.ok(state.outData.data[(8*16+8)*4] < state.srcData.data[(8*16+8)*4]);
});


test("clone pixels are included in project fields and PNG rendering", async () => {
  const { state, services, $ } = boot();
  state.radius=1; $("cloneOpacity").value="100"; $("cloneHardness").value="100";
  services.brushes.startClone({x:2,y:2}, true);
  services.brushes.startClone({x:8,y:8}, false);
  const project=services.project.snapshot();
  const fields=services.project.validate(project);
  assert.deepEqual(Array.from(fields.clone[0]), Array.from(state.clone[0]));
  const canvas=await services.export.renderCanvas();
  assert.equal(canvas.pixels.data[(8*16+8)*4], state.outData.data[(8*16+8)*4]);
});


test("clone sampling cursor follows Option press, pointer modifiers, release and blur", async () => {
  const { state, $, window } = boot();
  state.tool = "clone";
  const key = { key: "Alt", target: $("stage"), preventDefault() {} };
  await window.emit("keydown", key);
  assert.equal($("overlay").style.cursor, "crosshair");
  await $("overlay").emit("pointermove", { clientX: 8, clientY: 8, altKey: true });
  assert.equal($("overlay").style.cursor, "crosshair");
  await window.emit("keyup", key);
  assert.equal($("overlay").style.cursor, "");
  await window.emit("keydown", key);
  await window.emit("blur");
  assert.equal(state.altDown, false);
  assert.equal($("overlay").style.cursor, "");
  state.tool = "distort";
  await window.emit("keydown", key);
  assert.equal($("overlay").style.cursor, "");
});

test("clone blend modes combine sampled and destination colors with opacity", () => {
  for (const mode of ["normal", "multiply", "screen", "darken", "lighten"]) {
    const { state, services, $ } = boot();
    state.radius = 1;
    $("cloneBlend").value = mode;
    $("cloneOpacity").value = "50";
    $("cloneHardness").value = "100";
    const source = Array.from(state.outData.data.slice((2*16+2)*4, (2*16+2)*4+3));
    const target = Array.from(state.outData.data.slice((8*16+8)*4, (8*16+8)*4+3));
    services.brushes.startClone({x:2,y:2}, true);
    services.brushes.startClone({x:8,y:8}, false);
    for (let ch=0;ch<3;ch++) {
      const s=source[ch], d=target[ch];
      const blended = {normal:s, multiply:s*d/255, screen:255-(255-s)*(255-d)/255, darken:Math.min(s,d), lighten:Math.max(s,d)}[mode];
      assert.ok(Math.abs(state.outData.data[(8*16+8)*4+ch] - (d+blended)/2) <= 1, mode);
    }
    services.history.undo();
    assert.deepEqual(Array.from(state.outData.data.slice((8*16+8)*4, (8*16+8)*4+3)), target);
  }
});

// An independent module deliberately has no face, mask, brush, or displacement state.
const genericModule = `
window.ImageEditor.registerModule({
  id: "test-tools", projectExtension: "test-image", accept: "image/*",
  components: ["ui", "workspace", "overlay", "viewport", "history", "image-input", "controls", "interaction", "export", "project"],
  createState: () => ({ amount: 0 }),
  resetImage: ({ state }) => { state.amount = 0; }
});
window.ImageEditor.registerModuleComponent("test-tools", "workspace", ({state, dom, services}) => ({
  natSize: () => ({w: state.orig?.width || 0, h: state.orig?.height || 0}),
  fitWorkspace() {
    state.workW = dom.view.width = dom.overlay.width = state.orig.width;
    state.workH = dom.view.height = dom.overlay.height = state.orig.height;
    state.srcData = new ImageData(state.workW, state.workH);
    services.viewport.applyZoom();
  },
  requestFullRender() {}
}));
window.ImageEditor.registerModuleComponent("test-tools", "overlay", () => ({drawBrush() {}}));
window.ImageEditor.registerModuleComponent("test-tools", "history", ({state}) => ({
  capture: () => state.amount, bytes: () => 8,
  restore: value => { state.amount = value; }, reset: () => { state.amount = 0; }
}));
window.ImageEditor.registerModuleComponent("test-tools", "project", ({state}) => ({
  snapshot: () => ({format: "test-image", amount: state.amount}),
  load: value => { state.amount = value.amount; }
}));
window.ImageEditor.registerModuleComponent("test-tools", "renderer", ({state}) => ({
  renderCanvas: async () => {const c = document.createElement("canvas"); c.width=state.workW; c.height=state.workH; return c;}
}));
`;

test("generic shell supports a different module without loading Retouch tooling", async () => {
  const { state, services, module, $, window } = boot(genericModule);
  assert.equal(module.id, "test-tools");
  assert.equal(state.features, undefined);
  assert.equal(state.dispX, undefined);
  assert.equal(services.masks, undefined);
  assert.equal($("btnDemo").hidden, true);
  services.history.pushHistory(); state.amount = 10;
  services.history.undo(); assert.equal(state.amount, 0);
  services.history.redo(); assert.equal(state.amount, 10);
  services.history.reset(); assert.equal(state.amount, 0);
  services.history.undo(); assert.equal(state.amount, 10);
  const saved = services.project.snapshot();
  state.amount = 20; services.project.load(saved); assert.equal(state.amount, 10);
  services.controls.updateImageInfo();
  const key = {target: {closest: () => null}, preventDefault() {}};
  await window.emit("keydown", {...key, key: "ArrowUp", code: "ArrowUp"});
  assert.equal(state.zoom, 1.25);
  await $("btnDownload").click();
  assert.equal($("btnDownload").disabled, false);
  services["image-input"].setOriginal({width:8,height:8}, {name:"another.png"});
  assert.equal(state.amount, 0); assert.equal(state.history.length, 0);
  assert.equal($("imageFilename").textContent, "another.png");
});

test("file guards reject spoofed types and oversized dimensions before decoding", async () => {
  const { state, services } = boot();
  const safety = services["file-safety"], original = state.orig;
  assert.throws(() => safety.fileSize({size: safety.FILE_BYTES_MAX+1}), /256 MB/);
  assert.throws(() => safety.fileSize({size: 0}), /nonempty/);
  assert.throws(() => safety.rasterHeader(new TextEncoder().encode('<svg onload="alert(1)"/>').buffer), /Unsupported/);
  const png = Buffer.from(new Element().toDataURL().split(",")[1], "base64");
  const asBuffer = bytes => Uint8Array.from(bytes).buffer;
  assert.equal(safety.rasterHeader(asBuffer(png)).format, "PNG");
  png.writeUInt32BE(100000,16);
  assert.throws(() => safety.rasterHeader(asBuffer(png)), /dimensions/);
  const psd = Buffer.alloc(26); psd.write("8BPS"); psd.writeUInt16BE(1,4);
  psd.writeUInt32BE(10000,14); psd.writeUInt32BE(10000,18);
  assert.throws(() => safety.psdHeader(asBuffer(psd)), /dimensions/);
  psd.writeUInt32BE(10,14); psd.writeUInt32BE(10,18);
  assert.doesNotThrow(() => safety.psdHeader(asBuffer(psd)));
  await services["image-input"].loadFile({size:safety.FILE_BYTES_MAX+1,name:"huge.psd"});
  assert.equal(state.orig, original);
});

test("project rejects forged embedded PNG dimensions and excessive mask complexity", () => {
  const { services } = boot();
  const project = services.project.snapshot();
  assert.doesNotThrow(() => services.project.validate(project));
  project.image.width++;
  assert.throws(() => services.project.validate(project), /header mismatch/);
  project.image.width--;
  project.features = [{name:"Unsafe", pts:Array.from({length:2001}, () => ({x:0,y:0}))}];
  assert.throws(() => services.project.validate(project), /Invalid project/);
});

test("PSD dimensions are rejected before invoking the parser", async () => {
  const { services, window } = boot();
  let parsed = false;
  window.agPsd = {readPsd() {parsed = true;}};
  const data = new ArrayBuffer(26), header = new DataView(data);
  header.setUint32(0,0x38425053); header.setUint16(4,1);
  header.setUint32(14,30000); header.setUint32(18,30000);
  await assert.rejects(services["psd-import"].load(data), /dimensions/);
  assert.equal(parsed, false);
});

test("compressed PSD metadata is bounded while streaming", async () => {
  const { services, context } = boot();
  const compressed = require("node:zlib").gzipSync(Buffer.from("x".repeat(1024))).toString("base64");
  context.DOMParser = class {
    parseFromString() { return {getElementsByTagNameNS(ns,name) {
      return name === "project" ? [{textContent:compressed}] : [{textContent:"gzip-base64"}];
    }}; }
  };
  services["file-safety"].FILE_BYTES_MAX = 64;
  await assert.rejects(services["psd-import"].embedded("<x/>"), /Expanded PSD metadata/);
});

test("overlapping opens cannot overwrite the current image", async () => {
  const { services, state } = boot();
  const original = state.orig;
  let calls = 0, rejectHeader;
  services["file-safety"].inspectRaster = () => { calls++; return new Promise((resolve,reject) => {rejectHeader=reject;}); };
  const pending = services["image-input"].loadFile({name:"first.png",size:100});
  await services["image-input"].loadFile({name:"second.png",size:100});
  assert.equal(calls,1);
  rejectHeader(Error("Invalid header")); await pending;
  assert.equal(state.orig,original);
});

function psdFixture(withMask = false) {
  const ag = require(path.join(root,"js/vendor/ag-psd-34.2.3.js"));
  ag.initializeCanvas(() => {throw Error("Unexpected canvas allocation");}, (width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)}));
  const imageData = {width:2,height:2,data:new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,255,255,255,255])};
  const knots = [[0,0],[2,0],[1,2]].map(([x,y])=>({linked:false,points:[x,y,x,y,x,y]}));
  const children = withMask ? [{name:"Test mask",imageData,vectorMask:{fillStartsWithAllPixels:false,paths:[{open:false,operation:"combine",fillRule:"non-zero",knots}]}}] : [];
  return ag.writePsd({width:2,height:2,imageData,children});
}

// Run the actual browser worker source and bundled parser in an isolated Node worker.
function realPsdWorker(context, tracked) {
  const {Worker: NodeWorker} = require("node:worker_threads");
  context.Worker = class {
    constructor() {
      this.worker = new NodeWorker(`
        const {parentPort,workerData} = require('node:worker_threads');
        const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
        const sandbox={ArrayBuffer,Uint8Array,Uint8ClampedArray,DataView,console};
        sandbox.self=sandbox;
        const ctx=vm.createContext(sandbox);
        sandbox.importScripts=(url)=>vm.runInContext(fs.readFileSync(path.resolve(path.dirname(workerData),url),'utf8'),ctx);
        sandbox.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
        vm.runInContext(fs.readFileSync(workerData,'utf8'),ctx);
        parentPort.on('message',data=>sandbox.onmessage({data}));
      `, {eval:true,workerData:path.join(root,"js/modules/retouch/psd-worker.js")});
      this.worker.on("message", data => this.onmessage?.({data}));
      this.worker.on("error", error => this.onerror?.(error));
      tracked.push(this);
    }
    postMessage(data,transfer) {this.worker.postMessage(data,transfer);}
    terminate() {this.terminated=true; this.worker.terminate();}
  };
}

test("actual PSD parser runs in a worker and returns transferable pixels", async () => {
  const {services,state,context,window} = boot(), workers=[];
  realPsdWorker(context,workers);
  window.agPsd = {readPsd() {throw Error("Main-thread parser must never run");}};
  const buffer=psdFixture();
  const result=await services["psd-import"].load(buffer);
  assert.equal(result.exact,false);
  assert.equal(buffer.byteLength,0,"input buffer transferred rather than copied");
  assert.equal(state.orig.width,2); assert.equal(state.orig.height,2);
  assert.deepEqual(Array.from(state.orig.pixels.data),[255,0,0,255,0,255,0,255,0,0,255,255,255,255,255,255]);
  assert.equal(workers[0].terminated,true);
});

test("worker parser failure preserves the current image and terminates", async () => {
  const {services,state,context} = boot(), original=state.orig, workers=[];
  realPsdWorker(context,workers);
  await assert.rejects(services["psd-import"].load(psdFixture().slice(0,26)));
  assert.equal(state.orig,original); assert.equal(workers[0].terminated,true);
});

test("PSD parsing timeout terminates the worker and preserves the current image", async () => {
  const {services,state,context} = boot(), original=state.orig;
  let worker, timeout;
  context.Worker=class {
    constructor() {worker=this;}
    postMessage() {}
    terminate() {this.terminated=true;}
  };
  context.setTimeout=(callback,ms)=>{timeout=ms;queueMicrotask(callback);return 1;};
  context.clearTimeout=()=>{};
  await assert.rejects(services["psd-import"].load(psdFixture()), /timed out/);
  assert.equal(timeout,15000); assert.equal(worker.terminated,true);
  assert.equal(worker.onmessage,null); assert.equal(state.orig,original);
});

test("PSD worker startup errors fail closed without synchronous parsing", async () => {
  const {services,state,context,window} = boot(), original=state.orig;
  context.Worker=class {constructor(){throw Error("Worker blocked");}};
  window.agPsd={readPsd(){assert.fail("Must not fall back to main-thread parsing");}};
  await assert.rejects(services["psd-import"].load(psdFixture()), /Worker blocked/);
  assert.equal(state.orig,original);
});


test("PSD worker preserves native vector masks for editable import", async () => {
  const {services,state,context} = boot(), workers=[];
  realPsdWorker(context,workers);
  await services["psd-import"].load(psdFixture(true));
  assert.equal(state.features.length,1);
  assert.equal(state.features[0].name,"Test mask");
  assert.equal(state.features[0].mask.shapes[0].nodes.length,3);
  assert.equal(state.features[0].mask.shapes[0].nodes[1].x,2);
  assert.equal(workers[0].terminated,true);
});

test("Beauty boots its own UI and paints, undoes, redoes, exports and resets", async () => {
  const app=boot(null,"beauty-editor.html");
  const {state,services,$}=app;
  assert.equal(app.module.id,"beauty");
  assert.equal(app.module.has("masks"),false);
  state.beautyRefine=true;state.beautyTool="teeth";state.beautyRadius=150;
  const before=Array.from(state.outData.data);
  await $("overlay").emit("pointerdown",{clientX:8,clientY:8,pointerId:1,preventDefault() {}});
  await $("overlay").emit("pointerup",{pointerId:1});
  const painted=Array.from(state.outData.data);
  assert.notDeepEqual(painted,before);
  assert.equal(state.beautyStrokes.length,1);
  services.history.undo();assert.deepEqual(Array.from(state.outData.data),before);
  services.history.redo();assert.deepEqual(Array.from(state.outData.data),painted);
  const exported=await services.export.renderCanvas();assert.deepEqual(Array.from(exported.pixels.data),painted);
  state.maxWorkDim=8;services.workspace.fitWorkspace();
  assert.equal(state.beautyStrokes.length,1);
  services.history.undo();assert.equal(state.beautyStrokes.length,0);
  services.history.redo();assert.equal(state.beautyStrokes.length,1);
  const project=services.project.snapshot();services.project.validate(project);
  vm.runInContext(`Image = class { set src(value) { this.naturalWidth=16; this.naturalHeight=16; this.onload(); } };`,app.context);
  services.history.reset();
  await services.project.load(project);
  assert.equal(state.beautyStrokes.length,1);
  assert.equal(state.history.length,0);
  assert.throws(()=>services.project.validate({...project,beauty:{version:1,strokes:[{...project.beauty.strokes[0],radius:Infinity}]}}),/Invalid/);
  services.history.reset();assert.equal(state.beautyStrokes.length,0);
  services.history.undo();assert.equal(state.beautyStrokes.length,1);
  services["image-input"].setOriginal({width:16,height:16});
  assert.equal(state.beautyStrokes.length,0);assert.equal(state.history.length,0);
});

test("Beauty treatments preserve alpha and leave pixels outside the brush untouched",()=>{
  const {services}=boot(null,"beauty-editor.html");
  for(const tool of services.effects.tools) {
    const image={width:9,height:9,data:new Uint8ClampedArray(9*9*4)};
    for(let i=0;i<image.data.length;i+=4) image.data.set([160,130,90,255],i);
    const center=(4*9+4)*4;image.data.set([95,70,45,180],center);
    const before=Array.from(image.data);
    services.effects.dab(image,{tool,radius:.3,strength:.8,color:"#4080c0",brightness:.3},{x:4/9,y:4/9});
    assert.notDeepEqual(Array.from(image.data.slice(center,center+3)),before.slice(center,center+3),tool);
    assert.deepEqual(Array.from(image.data.slice(0,4)),before.slice(0,4));
    for(let i=3;i<image.data.length;i+=4) assert.equal(image.data[i],before[i]);
    assert.ok(Array.from(image.data).every(Number.isFinite));
  }
});

test("embedded project data preserves both modules through Retouch → Beauty → Retouch",async()=>{
  const retouch=boot();
  retouch.state.dispX[20]=1.25;retouch.state.tone[30]=.12;
  retouch.state.documentModules={"future-tool":{version:1,settings:{amount:.65}}};
  const original=retouch.services.project.snapshot();
  const beauty=boot(null,"beauty-editor.html");
  vm.runInContext(`Image = class { set src(value) { this.naturalWidth=16; this.naturalHeight=16; this.onload(); } };`,beauty.context);
  await beauty.services.project.load(original);
  assert.equal(beauty.module.definition.projectExtension,"psd");
  for(const app of [retouch,beauty]) {
    const handlers=app.module.definition.fileHandlers;
    assert.ok(handlers.some(h=>h.matches({name:"photo.psd"})));
    assert.ok(!handlers.some(h=>h.matches({name:"photo.portrait"})));
    assert.ok(!app.module.definition.accept.includes(".portrait"));
    assert.ok(!handlers.some(h=>h.matches({name:"photo.unsupported"})));
  }
  beauty.state.beautyRefine=true;beauty.state.beautyTool="iris";
  await beauty.$("overlay").emit("pointerdown",{clientX:8,clientY:8,pointerId:1,preventDefault(){}});
  await beauty.$("overlay").emit("pointerup",{pointerId:1});
  const shared=beauty.services.project.snapshot();
  assert.equal(shared.workspace.x,original.workspace.x);
  assert.equal(shared.workspace.tone,original.workspace.tone);
  assert.deepEqual(shared.features,original.features);
  assert.equal(shared.beauty.strokes.length,1);
  vm.runInContext(`Image = class { set src(value) { this.naturalWidth=16; this.naturalHeight=16; this.onload(); } };`,retouch.context);
  await retouch.services.project.load(shared);
  assert.equal(retouch.state.dispX[20],1.25);
  assert.equal(retouch.state.beautyStrokes.length,1);
  const displayed=Array.from(retouch.$("view").pixels.data);
  const savedStrokes=retouch.state.beautyStrokes;retouch.state.beautyStrokes=[];
  retouch.services.workspace.requestFullRender();
  assert.notDeepEqual(Array.from(retouch.$("view").pixels.data),displayed);
  retouch.state.beautyStrokes=savedStrokes;
  retouch.state.tone[40]=.25;
  const again=retouch.services.project.snapshot();
  assert.equal(again.moduleData["future-tool"].settings.amount,.65);
  await beauty.services.project.load(again);
  assert.equal(beauty.state.beautyStrokes.length,1);
  assert.equal(beauty.services.project.snapshot().workspace.tone,again.workspace.tone);
  assert.throws(()=>retouch.services.project.validate({...again,beauty:{version:1,strokes:[{tool:"invalid"}]}}),/Invalid/);
  beauty.services["image-input"].setOriginal({width:16,height:16});
  const fresh=beauty.services.project.snapshot();
  assert.ok(Array.from(retouch.services.project.decode(fresh.workspace.x,256)).every(v=>v===0));
  assert.equal(fresh.beauty.strokes.length,0);
});

test("Beauty opens PSD merged pixels using the shared worker and preserves edits on failure",async()=>{
  const app=boot(null,"beauty-editor.html"),workers=[];
  realPsdWorker(app.context,workers);
  const buffer=psdFixture();
  await app.services.project.openPsd({name:"portrait.psd",size:buffer.byteLength,arrayBuffer:async()=>buffer});
  assert.equal(app.state.workW,2);assert.equal(app.state.imageInfo.format,"PSD");
  assert.equal(workers[0].terminated,true);
  const previous=app.state.orig;
  await assert.rejects(app.services.project.openPsd({name:"bad.psd",size:26,arrayBuffer:async()=>new ArrayBuffer(26)}),/Invalid/);
  assert.equal(app.state.orig,previous);
});

test("local-file PSD import loads a self-contained Blob worker and releases its URL",async()=>{
  const {Worker:NodeWorker}=require("node:worker_threads");
  const {resolveObjectURL}=require("node:buffer");
  const app=boot(null,"beauty-editor.html");
  const document=app.context.document;
  document.baseURI="file://"+path.join(root,"beauty-editor.html");
  const createElement=document.createElement;
  let loaded=0,removed=0,terminated=0,sourceUrl;
  document.createElement=tag=>{
    const element=createElement(tag);
    if(tag==="script") element.remove=()=>{removed++;};
    return element;
  };
  document.head={append(script){
    loaded++;
    const filename=require("node:url").fileURLToPath(script.src);
    vm.runInContext(fs.readFileSync(filename,"utf8"),app.context,{filename});
    queueMicrotask(()=>script.emit("load"));
  }};
  app.context.Worker=class {
    constructor(url) {
      sourceUrl=url;
      assert.match(url,/^blob:/);
      const blob=resolveObjectURL(url);
      assert.ok(blob,"worker URL must still be live during startup");
      this.ready=blob.text().then(source=>{
        assert.ok(!source.includes('importScripts("../../vendor/'));
        this.worker=new NodeWorker(`
          const {parentPort,workerData}=require('node:worker_threads');
          const vm=require('node:vm');
          const sandbox={ArrayBuffer,Uint8Array,Uint8ClampedArray,DataView,console};
          sandbox.self=sandbox;
          sandbox.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
          const context=vm.createContext(sandbox);
          vm.runInContext(workerData,context);
          parentPort.on('message',data=>sandbox.onmessage({data}));
        `,{eval:true,workerData:source});
        this.worker.on("message",data=>this.onmessage?.({data}));
        this.worker.on("error",error=>this.onerror?.(error));
      });
    }
    postMessage(data,transfer) {this.ready.then(()=>this.worker.postMessage(data,transfer));}
    terminate(){terminated++;this.worker.terminate();}
  };
  const buffer=psdFixture();
  await app.services.project.openPsd({name:"local.psd",size:buffer.byteLength,arrayBuffer:async()=>buffer});
  assert.equal(app.state.workW,2);assert.equal(app.state.workH,2);
  assert.equal(loaded,1);assert.equal(removed,1);assert.equal(terminated,1);
  assert.equal(resolveObjectURL(sourceUrl),undefined,"Blob URL is revoked on completion");
  const second=psdFixture();
  await app.services.project.openPsd({name:"second.psd",size:second.byteLength,arrayBuffer:async()=>second});
  assert.equal(loaded,1,"the inert parser bundle is reused");assert.equal(terminated,2);
  const previous=app.state.orig;
  app.context.Worker=class {constructor(url){sourceUrl=url;throw Error("Worker blocked");}};
  const third=psdFixture();
  await assert.rejects(app.services.project.openPsd({name:"third.psd",size:third.byteLength,arrayBuffer:async()=>third}),/Worker blocked/);
  assert.equal(app.state.orig,previous);
  assert.equal(resolveObjectURL(sourceUrl),undefined,"startup failure also revokes the Blob URL");
});

test("generated local PSD worker matches the parser and worker sources",()=>{
  const {execFileSync}=require("node:child_process");
  execFileSync(process.execPath,[path.join(root,"scripts/build-psd-local-worker.cjs"),"--check"]);
});

test("automatic Beauty targets skin, compact blemishes, teeth and iris while protecting background, pupils and lips",()=>{
  const {portraitFixture}=require("./beauty-fixture.cjs");
  const {services}=boot(null,"beauty-editor.html"),engine=services.effects.automatic;
  const fixture=portraitFixture(),original={width:fixture.width,height:fixture.height,data:fixture.data.slice()};
  const auto={version:1,landmarks:fixture.landmarks,settings:{...engine.natural(),brightness:.3,iris:.8}};
  engine.validate(auto);engine.apply(fixture,auto);
  assert.deepEqual(fixture.pixel(fixture,.02,.02),fixture.pixel(original,.02,.02),"background stays unchanged");
  assert.deepEqual(fixture.pixel(fixture,.35,.4),fixture.pixel(original,.35,.4),"pupil stays unchanged");
  assert.deepEqual(fixture.pixel(fixture,.5,.75),fixture.pixel(original,.5,.75),"lip stays unchanged");
  assert.notDeepEqual(fixture.pixel(fixture,.7,.55),fixture.pixel(original,.7,.55),"skin is treated");
  const tooth=fixture.pixel(fixture,.5,.7),oldTooth=fixture.pixel(original,.5,.7);
  assert.ok(tooth[2]>oldTooth[2],"yellow teeth are neutralized");
  assert.ok(Math.abs(tooth[0]-tooth[2])<Math.abs(oldTooth[0]-oldTooth[2]),"tooth color cast decreases");
  const iris=fixture.pixel(fixture,.375,.4),oldIris=fixture.pixel(original,.375,.4);
  assert.ok(iris[2]-iris[0]>oldIris[2]-oldIris[0],"only the detected iris receives the selected hue");
  const blemishOnly={width:fixture.width,height:fixture.height,data:original.data.slice()};
  engine.apply(blemishOnly,{...auto,settings:{...engine.defaults(),blemishes:1}});
  assert.ok(fixture.pixel(blemishOnly,.4,.54)[1]>fixture.pixel(original,.4,.54)[1],"compact red spot is reduced automatically");
  for(let i=3;i<fixture.data.length;i+=4) assert.equal(fixture.data[i],original.data[i]);
  const disabled={width:fixture.width,height:fixture.height,data:original.data.slice()};
  engine.apply(disabled,{...auto,settings:engine.defaults()});assert.deepEqual(disabled.data,original.data);
});

test("face analysis and sliders need no painting; undo, quality and shared projects retain automatic settings",async()=>{
  const {portraitFixture}=require("./beauty-fixture.cjs");
  const fixture=portraitFixture(16,16),app=boot(null,"beauty-editor.html");
  app.services.detector.find=async()=>fixture.landmarks;
  await app.$("beautyNatural").emit("click");
  assert.equal(app.state.beautyStrokes.length,0);
  assert.equal(app.state.beautyAuto.landmarks.length,478);
  assert.equal(app.state.beautyAuto.settings.smooth,.4);
  assert.equal(app.state.beautyRefine,false,"the automatic filter does not require a brush");
  const preview=Array.from(app.state.outData.data);
  const exported=await app.services.export.renderCanvas();
  assert.deepEqual(Array.from(exported.pixels.data),preview,"automatic PNG rendering matches the preview at the same resolution");
  const count=app.state.history.length;
  await app.$("beauty_smooth").emit("input",{target:{value:"65"}});
  await app.$("beauty_smooth").emit("input",{target:{value:"70"}});
  await app.$("beauty_smooth").emit("change");
  assert.equal(app.state.history.length,count+1,"one history entry per slider gesture");
  assert.equal(app.state.beautyAuto.settings.smooth,.7);
  app.services.history.undo();assert.equal(app.state.beautyAuto.settings.smooth,.4);
  app.services.history.redo();assert.equal(app.state.beautyAuto.settings.smooth,.7);
  app.state.maxWorkDim=8;app.services.workspace.fitWorkspace();
  assert.equal(app.state.beautyAuto.settings.smooth,.7);
  await app.$("beauty_forehead").emit("input",{target:{value:"80"}});
  await app.$("beauty_forehead").emit("change");
  app.services.history.undo();assert.equal(app.state.beautyAuto.settings.forehead,.5);
  app.services.history.redo();assert.equal(app.state.beautyAuto.settings.forehead,.8);
  const project=app.services.project.snapshot();
  assert.equal(project.beauty.automatic.settings.forehead,.8);
  assert.equal(project.beauty.version,2);
  const retouch=boot();
  vm.runInContext(`Image=class {set src(v){this.naturalWidth=16;this.naturalHeight=16;this.onload();}}`,retouch.context);
  await retouch.services.project.load(project);
  assert.equal(retouch.state.beautyAuto.settings.smooth,.7);
  assert.equal(retouch.state.beautyAuto.settings.forehead,.8);
  const saved=retouch.services.project.snapshot();
  vm.runInContext(`Image=class {set src(v){this.naturalWidth=16;this.naturalHeight=16;this.onload();}}`,app.context);
  await app.services.project.load(saved);
  assert.equal(app.state.beautyAuto.settings.smooth,.7);
  assert.equal(app.state.beautyAuto.landmarks.length,478);
  assert.equal(app.state.beautyAuto.settings.forehead,.8);
  app.services.history.reset();assert.equal(app.state.beautyAuto.settings.smooth,0);
  app.services.history.undo();assert.equal(app.state.beautyAuto.settings.smooth,.7);
  const corrupted=structuredClone(saved);corrupted.beauty.automatic.landmarks[0].x=Infinity;
  assert.throws(()=>app.services.project.validate(corrupted),/Invalid Beauty landmarks/);
});

test("face analysis ignores stale results, handles no face and permits retry after errors",async()=>{
  const app=boot(null,"beauty-editor.html");
  let resolve;app.services.detector.find=()=>new Promise(r=>{resolve=r;});
  const pending=app.services.detector.analyze(true);
  app.services["image-input"].setOriginal({width:16,height:16});resolve(null);await pending;
  assert.equal(app.state.beautyAuto.landmarks,null);assert.equal(app.state.beautyDetecting,false);
  app.services.detector.find=async()=>null;await app.services.detector.analyze(true);
  assert.match(app.state.lastStatus,/No face detected/);assert.equal(app.$("beauty_smooth").disabled,true);
  app.services.detector.find=async()=>{throw Error("offline");};await app.services.detector.analyze(true);
  assert.match(app.state.lastStatus,/offline/);assert.equal(app.state.beautyDetecting,false);
  app.services.detector.find=async()=>require("./beauty-fixture.cjs").portraitFixture().landmarks;
  await app.services.detector.analyze(true);assert.equal(app.state.beautyAuto.landmarks.length,478);
});

test("forehead coverage reaches above the detected oval and rejects nearby dark hair",()=>{
  const {services}=boot(null,"beauty-editor.html"),engine=services.effects.automatic;
  const fixture=require("./beauty-fixture.cjs").portraitFixture();
  for(const [index,weight] of [[10,1],[338,.97],[297,.85],[332,.65],[284,.4],[251,.18],[389,.05],[109,.97],[67,.85],[103,.65],[54,.4],[21,.18],[162,.05]]) fixture.landmarks[index].y+=.15*weight;
  for(let y=19;y<27;y++) for(let x=94;x<106;x++) fixture.data.set([15,13,12,255],(y*fixture.width+x)*4);
  const p0=engine.prepare(fixture,fixture.landmarks,0),p1=engine.prepare(fixture,fixture.landmarks,.5),p2=engine.prepare(fixture,fixture.landmarks,1);
  const forehead=Math.floor(.16*fixture.height)*fixture.width+Math.floor(.5*fixture.width);
  const hair=22*fixture.width+100;
  assert.equal(p0.skin[forehead],0);
  assert.ok(p1.skin[forehead]>.8,"default extension covers exposed upper forehead");
  assert.ok(p2.skin[hair]<.01,"dark hair does not receive the extended skin filter");
  const original=fixture.data.slice();
  engine.apply(fixture,{version:1,landmarks:fixture.landmarks,settings:{...engine.defaults(),forehead:1,warmth:.8}});
  assert.notDeepEqual(Array.from(fixture.data.slice(forehead*4,forehead*4+3)),Array.from(original.slice(forehead*4,forehead*4+3)));
  assert.deepEqual(Array.from(fixture.data.slice(hair*4,hair*4+4)),Array.from(original.slice(hair*4,hair*4+4)));
});

test("skin warmth visibly shifts warm/cool chroma while retaining perceptual lightness and protecting other regions",()=>{
  const {services}=boot(null,"beauty-editor.html"),engine=services.effects.automatic;
  const fixture=require("./beauty-fixture.cjs").portraitFixture();
  const original={width:fixture.width,height:fixture.height,data:fixture.data.slice()};
  function lightness(rgb) {
    const [r,g,b]=rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
    return .2104542553*Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b)+.793617785*Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b)-.0040720468*Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  }
  const before=fixture.pixel(original,.7,.55),outputs=[];
  for(const warmth of [-1,1]) {
    const result={width:fixture.width,height:fixture.height,data:original.data.slice()};
    engine.apply(result,{version:1,landmarks:fixture.landmarks,settings:{...engine.defaults(),warmth}});
    const after=fixture.pixel(result,.7,.55);outputs.push(after);
    assert.ok(Math.abs(lightness(after)-lightness(before))<.003,"lightness stays stable");
    assert.ok(Math.max(...after.slice(0,3).map((v,c)=>Math.abs(v-before[c])))>15,"control has a visible range");
    for(const [x,y] of [[.02,.02],[.35,.4],[.5,.75]]) assert.deepEqual(fixture.pixel(result,x,y),fixture.pixel(original,x,y));
  }
  assert.ok(outputs[1][0]-outputs[1][2]>outputs[0][0]-outputs[0][2]);
});

test("eye-whites control reaches a brighter neutral result without changing irises or pupils",()=>{
  const {services}=boot(null,"beauty-editor.html"),engine=services.effects.automatic;
  const fixture=require("./beauty-fixture.cjs").portraitFixture(),original={width:fixture.width,height:fixture.height,data:fixture.data.slice()};
  const results=[];
  for(const whites of [0,.5,1]) {
    const result={width:fixture.width,height:fixture.height,data:original.data.slice()};
    engine.apply(result,{version:1,landmarks:fixture.landmarks,settings:{...engine.defaults(),whites}});
    results.push(fixture.pixel(result,.28,.4));
    for(const [x,y] of [[.35,.4],[.375,.4],[.5,.75],[.02,.02]]) assert.deepEqual(fixture.pixel(result,x,y),fixture.pixel(original,x,y));
  }
  const luminance=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  assert.ok(luminance(results[2])-luminance(results[0])>25,"maximum whitening is substantially brighter");
  assert.ok(luminance(results[1])>luminance(results[0])&&luminance(results[1])<luminance(results[2]));
  assert.ok(Math.max(...results[2].slice(0,3))-Math.min(...results[2].slice(0,3))<5,"red/yellow cast is neutralized");
});

function enableEmbeddedPsd(app) {
  app.context.DOMParser=class {
    parseFromString(xml) {return {getElementsByTagNameNS(_ns,name){
      const match=xml.match(new RegExp('<portrait:'+name+'>([^<]*)</portrait:'+name+'>'));
      return match?[{textContent:match[1],getAttribute:()=>null}]:[];
    }};}
  };
  vm.runInContext(`Image=class {set src(v){this.naturalWidth=16;this.naturalHeight=16;this.onload();}}`,app.context);
  realPsdWorker(app.context,[]);
}

test("real PSD files preserve Retouch masks and Beauty settings through both modules",async()=>{
  const retouch=boot();enableEmbeddedPsd(retouch);
  retouch.state.dispX[20]=1.25;retouch.state.tone[30]=.12;
  retouch.state.features=[{name:"Mask",pts:[{x:3,y:3},{x:12,y:3},{x:9,y:12}]}];
  const bytes=await retouch.services["psd-export"].create();
  assert.equal(String.fromCharCode(...bytes.slice(0,4)),"8BPS");
  const beauty=boot(null,"beauty-editor.html");enableEmbeddedPsd(beauty);
  const opened=await beauty.services["psd-import"].load(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  assert.equal(opened.exact,true);
  assert.equal(beauty.state.retouchProject.features.length,1);
  assert.equal(beauty.services.project.snapshot().workspace.x,retouch.services.project.snapshot().workspace.x);
  beauty.state.beautyAuto={version:1,landmarks:require("./beauty-fixture.cjs").portraitFixture().landmarks,settings:{...beauty.services.effects.automatic.natural(),forehead:.8}};
  const updated=await beauty.services["psd-export"].create();
  const result=await retouch.services["psd-import"].load(updated.buffer.slice(updated.byteOffset,updated.byteOffset+updated.byteLength));
  assert.equal(result.exact,true);assert.equal(retouch.state.features.length,1);
  assert.equal(retouch.state.dispX[20],1.25);
  assert.equal(retouch.state.beautyAuto.settings.forehead,.8);
  assert.equal(retouch.state.beautyAuto.settings.smooth,.4);
});

function sessionStorageFixture() {
  const records=new Map(),options={failWrite:false};
  const db={close(){},createObjectStore(){},transaction(){
    const tx={objectStore(){return {
      get(key){const req={};queueMicrotask(()=>{req.result=structuredClone(records.get(key));req.onsuccess();});return req;},
      put(value,key){queueMicrotask(()=>{
        if(options.failWrite){tx.error=Error("Storage quota exceeded");tx.onabort();}
        else {records.set(key,structuredClone(value));tx.oncomplete();}
      });}
    };}};return tx;
  }};
  return {records,options,indexedDB:{open(){const request={};queueMicrotask(()=>{request.result=db;request.onsuccess();});return request;}}};
}
function modulePage(entry,href,storage,initialImage=true) {
  const navigated=[];
  const app=boot(null,entry,{initialImage,window:{location:{href,assign:url=>navigated.push(url)},indexedDB:storage.indexedDB,crypto:{randomUUID:()=>"test-session"}},globals:{Uint8Array,Uint8ClampedArray,ArrayBuffer}});
  enableEmbeddedPsd(app);return {...app,navigated};
}

test("module links flatten a real PSD into the next working base while preserving the original",async()=>{
  const storage=sessionStorageFixture();
  const retouch=modulePage("photo-distortion-editor.html","file:///editor/photo-distortion-editor.html",storage);
  retouch.state.tone[30]=.2;retouch.state.imageInfo={name:"portrait.jpg",format:"JPEG",bytes:1234};
  retouch.state.language="fr";retouch.state.maxWorkDim=512;
  assert.equal(await retouch.services["module-session"].switchTo("beauty"),true);
  assert.equal(retouch.navigated.length,1);
  const record=storage.records.get("test-session");
  assert.equal(String.fromCharCode(...record.psd.slice(0,4)),"8BPS");
  const next=new URL(retouch.navigated[0]);
  assert.equal(next.pathname,"/editor/photo-distortion-editor.html","same file path retains local-file storage access");
  assert.equal(next.searchParams.get("module"),"beauty");
  const beauty=modulePage("photo-distortion-editor.html",next.href,storage,false);
  assert.equal(beauty.module.id,"beauty");
  await beauty.services["module-session"].ready;
  assert.equal(beauty.state.imageInfo.name,"portrait.jpg");assert.equal(beauty.state.language,"fr");
  assert.equal(beauty.state.maxWorkDim,512);
  assert.ok(Array.from(retouch.services.project.decode(beauty.services.project.snapshot().workspace.tone,256)).every(v=>v===0),"prior density is baked rather than reapplied");
  assert.equal(beauty.state.documentOriginal.png,retouch.services.project.snapshot().image.png);
  beauty.state.beautyAuto={version:1,landmarks:require("./beauty-fixture.cjs").portraitFixture().landmarks,settings:{...beauty.services.effects.automatic.natural(),forehead:.85}};
  assert.equal(await beauty.services["module-session"].switchTo("retouch"),true);
  const returned=modulePage("photo-distortion-editor.html",beauty.navigated[0],storage,false);
  await returned.services["module-session"].ready;
  assert.equal(returned.state.beautyAuto,null,"Beauty is baked into the new Retouch base");
  assert.equal(returned.state.documentOriginal.png,beauty.state.documentOriginal.png);
  assert.equal(returned.state.imageInfo.name,"portrait.jpg");
  assert.equal(storage.records.size,1,"switches replace the same tab's saved PSD");
});

test("module switching stays on the current image when browser save or PSD export fails",async()=>{
  const storage=sessionStorageFixture();storage.options.failWrite=true;
  const app=modulePage("beauty-editor.html","https://example.test/beauty-editor.html",storage);
  const original=app.state.orig;
  assert.equal(await app.services["module-session"].switchTo("retouch"),false);
  assert.equal(app.navigated.length,0);assert.equal(app.state.orig,original);
  assert.match(app.state.lastStatus,/quota/);assert.equal(app.services["module-session"].isBusy(),false);
  storage.options.failWrite=false;
  app.services["psd-export"].create=async()=>{throw Error("Export failed");};
  assert.equal(await app.services["module-session"].switchTo("retouch"),false);
  assert.equal(app.navigated.length,0);assert.equal(app.state.orig,original);
  assert.match(app.state.lastStatus,/Export failed/);
});

test("future modules appear in the registry navigation and inherit PSD switching without a hardcoded pair",async()=>{
  const storage=sessionStorageFixture(),app=modulePage("photo-distortion-editor.html","https://example.test/photo-distortion-editor.html",storage);
  app.window.ImageEditor.registerModule({id:"future-tools",title:"Future tools",components:[]});
  app.services["module-session"].refreshNav();
  assert.ok(app.$("moduleNav").children.some(child=>child.textContent==="Future tools"));
  assert.equal(await app.services["module-session"].switchTo("future-tools"),true);
  assert.equal(new URL(app.navigated[0]).searchParams.get("module"),"future-tools");
  assert.equal(String.fromCharCode(...storage.records.get("test-session").psd.slice(0,4)),"8BPS");
});

test("the shell preserves unknown module states in PSD and restores registered module state hooks",async()=>{
  const storage=sessionStorageFixture(),source=modulePage("photo-distortion-editor.html","https://example.test/photo-distortion-editor.html",storage);
  source.state.documentModules={"future-tools":{version:1,strength:.85}};
  source.module.definition.captureDocumentState=()=>({version:1,customSetting:"saved by shell"});
  const firstPsd=await source.services["psd-export"].create();
  const target=modulePage("beauty-editor.html","https://example.test/beauty-editor.html",storage,false);
  await target.services["psd-import"].load(firstPsd.buffer.slice(firstPsd.byteOffset,firstPsd.byteOffset+firstPsd.byteLength));
  assert.equal(target.state.documentModules["future-tools"].strength,.85);
  const secondPsd=await target.services["psd-export"].create();
  const back=modulePage("photo-distortion-editor.html","https://example.test/photo-distortion-editor.html",storage,false);
  back.module.definition.restoreDocumentState=(data,{state})=>{state.customSetting=data.customSetting;};
  await back.services["psd-import"].load(secondPsd.buffer.slice(secondPsd.byteOffset,secondPsd.byteOffset+secondPsd.byteLength));
  assert.equal(back.state.customSetting,"saved by shell");
  assert.equal(back.state.documentModules["future-tools"].strength,.85);
});

test("a future module's pixel renderer stays visible in Retouch and Beauty without applying twice",async()=>{
  const storage=sessionStorageFixture(),source=modulePage("photo-distortion-editor.html","https://example.test/photo-distortion-editor.html",storage);
  function install(app) {
    const starts=[];
    app.window.ImageEditor.registerModule({id:"future-glow",title:"Glow",components:[],renderDocument(image,data){
      starts.push(image.data[0]);for(let i=0;i<image.data.length;i+=4) image.data[i]+=data.amount;
    }});return starts;
  }
  install(source);source.state.documentModules={"future-glow":{amount:10}};
  source.services.workspace.requestFullRender();assert.equal(source.$("view").pixels.data[0],10);
  assert.equal((await source.services.export.renderCanvas()).pixels.data[0],10);
  await source.services["module-session"].switchTo("beauty");
  const target=modulePage("photo-distortion-editor.html",source.navigated[0],storage,false),starts=install(target);
  await target.services["module-session"].ready;
  assert.equal(target.state.outData.data[0],10);
  assert.equal((await target.services.export.renderCanvas()).pixels.data[0],10);
  assert.equal(starts.length,0,"baked future edits are not reprocessed after switching");
  assert.equal(Object.keys(target.state.documentModules).length,0);
});

test("Save PSD downloads only a PSD from both module pages",async()=>{
  for(const entry of ["photo-distortion-editor.html","beauty-editor.html"]) {
    const app=boot(null,entry);enableEmbeddedPsd(app);
    const createElement=app.context.document.createElement,downloads=[];
    app.context.document.createElement=tag=>{
      const element=createElement(tag);if(tag==="a") element.click=()=>downloads.push(element.download);return element;
    };
    await app.$("btnSaveProject").click();
    assert.equal(downloads.length,1);assert.match(downloads[0],/\.psd$/);
    assert.equal(app.$("btnSaveProject").disabled,false);
    assert.ok(!app.module.definition.fileHandlers.some(h=>h.matches({name:"old.unsupported"})));
  }
});

test("a Beauty-to-Retouch switch preserves the finished pixels and removes Beauty from the brush redraw path",async()=>{
  const storage=sessionStorageFixture(),source=modulePage("beauty-editor.html","https://example.test/beauty-editor.html",storage);
  source.state.beautyAuto={version:1,landmarks:require("./beauty-fixture.cjs").portraitFixture().landmarks,settings:{...source.services.effects.automatic.natural(),brightness:.25}};
  source.services.workspace.requestFullRender();
  const finished=Array.from(source.state.outData.data);
  const png=source.services.project.snapshot().image.png;
  const marker="data:image/png;base64,"+Buffer.concat([Buffer.from(png.slice(22),"base64"),Buffer.from("original backup")]).toString("base64");
  source.state.documentOriginal={width:16,height:16,png:marker};
  await source.services["module-session"].switchTo("retouch");
  const target=modulePage("beauty-editor.html",source.navigated[0],storage,false);
  await target.services["module-session"].ready;
  assert.deepEqual(Array.from(target.state.srcData.data),finished,"the finished Beauty pixels become the new working source");
  assert.equal(target.state.beautyAuto,null);assert.equal(target.state.beautyStrokes.length,0);
  assert.equal(target.state.documentOriginal.png,marker,"the true original remains separate from the baked working base");
  const engine=target.module.create("beauty-effects").automatic,apply=engine.apply;
  let calls=0;engine.apply=(...args)=>{calls++;return apply(...args);};
  target.state.dragging=true;target.state.faceMode=false;target.state.radius=3;
  for(let i=0;i<12;i++) target.services.brushes.applyDrag(8,8,1,.5);
  target.state.dragging=false;
  assert.equal(calls,0,"brush movement never recomputes the prior Beauty pass");
  assert.ok(Array.from(target.state.dispX).some(value=>value!==0),"the Retouch brush still edits the flattened result");
  const snapshot=target.services.project.snapshot();assert.equal(snapshot.originalImage.png,marker);
  const corrupt=structuredClone(snapshot);corrupt.originalImage.width=17;
  assert.throws(()=>target.services.project.validate(corrupt),/dimensions mismatch/);
});

test("webcam applies tracking to successive frames, clears a missing face and freezes on stop", async () => {
  let stopped = 0;
  const track = { stop() { stopped++; }, addEventListener() {} };
  const timers = [];
  const app = boot(null, "beauty-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia(options) {
      assert.equal(options.audio, false);
      return { getTracks: () => [track] };
    } } },
    setTimeout(callback) { timers.push(callback); return timers.length; }, clearTimeout() {}
  } });
  const landmarks = [{ x: .5, y: .5 }];
  app.services["face-detector"].find = async () => landmarks;
  // Exercise loop orchestration independently of the face geometry fixtures.
  let rendered = 0;
  app.services.workspace.requestFullRender = () => { rendered++; };
  await app.services.webcam.start();
  assert.equal(app.services.webcam.isActive(), true, app.state.lastStatus);
  assert.equal(app.state.orig, app.services.webcam.source);
  assert.equal(app.state.beautyAuto.landmarks, landmarks);
  assert.ok(rendered >= 1);
  assert.equal(app.$("beautyRefine").disabled, true);
  app.services["face-detector"].find = async () => null;
  await timers.shift()();
  assert.equal(app.state.beautyAuto.landmarks, null);
  const source = app.state.orig;
  app.services.webcam.stop();
  assert.equal(stopped, 1);
  assert.equal(app.services.webcam.isActive(), false);
  assert.equal(app.state.orig, source);
  const frames = rendered;
  await timers.shift()();
  assert.equal(rendered, frames);
});

test("webcam cancellation releases a late permission result without replacing the image", async () => {
  let resolvePermission, stopped = 0;
  const app = boot(null, "beauty-editor.html", { globals: {
    navigator: { mediaDevices: { getUserMedia: () => new Promise(resolve => { resolvePermission = resolve; }) } }
  } });
  const source = app.state.orig;
  const opening = app.services.webcam.start();
  app.services.webcam.stop();
  resolvePermission({ getTracks: () => [{ stop() { stopped++; } }] });
  await opening;
  assert.equal(stopped, 1);
  assert.equal(app.state.orig, source);
  assert.equal(app.services.webcam.isActive(), false);
});

test("webcam handles denied permission and missing camera support", async () => {
  const app = boot(null, "beauty-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() { throw Object.assign(Error("denied"), { name: "NotAllowedError" }); } } }
  } });
  const source = app.state.orig;
  await app.services.webcam.start();
  assert.match(app.state.lastStatus, /permission was denied/);
  assert.equal(app.state.orig, source);
  assert.equal(app.services.webcam.isActive(), false);
  app.context.navigator.mediaDevices = undefined;
  await app.services.webcam.start();
  assert.match(app.state.lastStatus, /localhost or HTTPS/);
});

test("replacing a webcam frame stops its tracks and ignores in-flight detection", async () => {
  let resolveDetection, stopped = 0;
  const app = boot(null, "beauty-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() { return { getTracks: () => [{ stop() { stopped++; }, addEventListener() {} }] }; } } }
  } });
  app.services["face-detector"].find = () => new Promise(resolve => { resolveDetection = resolve; });
  const opening = app.services.webcam.start();
  while (!resolveDetection) await Promise.resolve();
  const replacement = { width: 20, height: 20 };
  app.services["image-input"].setOriginal(replacement);
  resolveDetection([{ x: .1, y: .1 }]);
  await opening;
  assert.equal(stopped, 1);
  assert.equal(app.state.orig, replacement);
  assert.equal(app.state.beautyAuto.landmarks, null);
  assert.equal(app.services.webcam.isActive(), false);
});

test("Retouch webcam renders fresh pixels while preserving distortions, tone, clone layers and history", async () => {
  const timers = [];
  let stopped = 0;
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() {
      return { getTracks: () => [{ stop() { stopped++; }, addEventListener() {} }] };
    } } },
    setTimeout(callback) { timers.push(callback); return timers.length; }, clearTimeout() {}
  } });
  app.$("retouchCameraMode").value = "fixed";
  const camera = app.services.webcam.source;
  let base = 40;
  camera.getContext("2d").drawImage = () => {
    const pixels = new app.context.ImageData(16, 16);
    for (let i = 0; i < 256; i++) {
      pixels.data[i * 4] = base + i % 16;
      pixels.data[i * 4 + 3] = 255;
    }
    camera.pixels = pixels;
  };
  await app.services.webcam.start();
  assert.equal(app.services.webcam.isActive(), true, app.state.lastStatus);
  assert.equal(app.$("btnDetectEyes").disabled, true);
  assert.equal(app.state.faceMode, false);
  const { state, services } = app;
  state.radius = 4;
  services.history.pushHistory();
  services.brushes.applyDrag(8, 8, 2, 0);
  const displacement = Array.from(state.dispX);
  state.tone[8 * 16 + 8] = .1;
  state.clone = Array.from({ length: 4 }, () => new Float32Array(256));
  state.clone[0][0] = 80;
  state.clone[3][0] = .5;
  const clone = state.clone;
  base = 100;
  await timers.shift()();
  assert.equal(state.srcData.data[0], 100);
  assert.equal(state.outData.data[0], 130);
  assert.deepEqual(Array.from(state.dispX), displacement);
  assert.equal(state.clone, clone);
  assert.ok(state.outData.data[(8 * 16 + 8) * 4] > 108);
  services.history.undo();
  assert.ok(state.dispX.every(value => value === 0));
  services.history.redo();
  assert.deepEqual(Array.from(state.dispX), displacement);
  await services.features.detectFeatures();
  assert.match(state.lastStatus, /Stop the camera/);
  const source = state.orig;
  services.webcam.stop();
  assert.equal(stopped, 1);
  assert.equal(state.orig, source);
  assert.equal(app.$("btnDetectEyes").disabled, false);
  assert.deepEqual(Array.from(state.dispX), displacement);
  await timers.shift()();
  assert.equal(services.webcam.isActive(), false);
});

test("Retouch webcam resumes image editing after a disconnected camera", async () => {
  let ended, stopped = 0;
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() {
      return { getTracks: () => [{ stop() { stopped++; }, addEventListener(type, callback) { ended = callback; } }] };
    } } }, setTimeout() { return 1; }, clearTimeout() {}
  } });
  app.$("retouchCameraMode").value = "fixed";
  await app.services.webcam.start();
  assert.equal(typeof ended, "function", app.state.lastStatus);
  ended();
  assert.equal(stopped, 1);
  assert.equal(app.services.webcam.isActive(), false);
  assert.equal(app.$("btnDetectEyes").disabled, false);
  assert.match(app.state.lastStatus, /disconnected/);
});

function cameraLandmarks(x = .5, y = .4, scale = 1, angle = 0) {
  const points = Array.from({ length: 478 }, () => ({ x, y }));
  const dx = .2 * scale * Math.cos(angle), dy = .2 * scale * Math.sin(angle);
  points[33] = { x: x - dx, y: y - dy };
  points[263] = { x: x + dx, y: y + dy };
  return points;
}

test("tracked fields translate, scale and rotate without changing canonical edits or smearing borders", () => {
  const { context } = boot();
  const math = context.window.editorTrackingMath;
  const reference = math.pose(cameraLandmarks(.4, .4));
  const state = { workW: 40, workH: 40, cameraTracking: { mode: "face", reference, current: reference },
    dispX: new Float32Array(1600), dispY: new Float32Array(1600), tone: new Float32Array(1600), clone: null };
  state.dispX[16 * 40 + 16] = 2;
  state.tone[16 * 40 + 16] = .25;
  state.cameraTracking.current = math.pose(cameraLandmarks(.6, .4));
  let fields = math.fields(state);
  assert.ok(Math.abs(fields.x[16 * 40 + 24] - 2) < .001);
  assert.equal(fields.x[16 * 40 + 16], 0);
  state.cameraTracking.current = math.pose(cameraLandmarks(.4, .4, 2, Math.PI / 2));
  fields = math.fields(state);
  assert.ok(Math.abs(fields.x[16 * 40 + 16]) < .001);
  assert.ok(Math.abs(fields.y[16 * 40 + 16] - 4) < .001);
  assert.equal(state.dispX[16 * 40 + 16], 2);
  assert.equal(math.sample(state.tone, 40, 40, -1, 16), 0);
  state.cameraTracking.current = null;
  fields = math.fields(state);
  assert.ok(fields.x.every(value => value === 0));
  assert.ok(fields.tone.every(value => value === 0));
});

test("Retouch follows face position, ignores edits with no face and keeps undo after freezing", async () => {
  const timers = [];
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() {
      return { getTracks: () => [{ stop() {}, addEventListener() {} }] };
    } } }, setTimeout(callback) { timers.push(callback); return timers.length; }, clearTimeout() {}
  } });
  let landmarks = cameraLandmarks(.4, .4);
  app.services["face-detector"].find = async () => landmarks;
  await app.services.webcam.start();
  const { state, services } = app, math = app.window.editorTrackingMath;
  state.radius = 3;
  services.history.pushHistory();
  services.brushes.applyDrag(6, 6, 1, 0);
  const saved = Array.from(state.dispX);
  landmarks = cameraLandmarks(.6, .4);
  await timers.shift()();
  assert.deepEqual(Array.from(state.dispX), saved);
  const m = math.matrix(state.cameraTracking, state.workW, state.workH);
  assert.ok(Math.abs(m.x - 3.2) < .001);
  const projected = math.fields(state);
  const snapshot = services.project.snapshot();
  const savedFields = services.project.decode(snapshot.workspace.x, state.workW * state.workH);
  assert.deepEqual(Array.from(savedFields), Array.from(projected.x));
  assert.deepEqual(Array.from(state.dispX), saved);
  const atFace = services.webcam.toReference({ x: 9.2, y: 6 });
  assert.ok(Math.abs(atFace.x - 6) < .001);
  services.brushes.applyDrag(9.2, 6, 1, 0);
  assert.ok(state.dispX[6 * 16 + 6] > saved[6 * 16 + 6]);
  landmarks = null;
  await timers.shift()();
  const before = Array.from(state.dispX);
  services.brushes.applyDrag(9.2, 6, 10, 0);
  assert.deepEqual(Array.from(state.dispX), before);
  assert.ok(math.fields(state).x.every(value => value === 0));
  landmarks = cameraLandmarks(.6, .4);
  await timers.shift()();
  services.webcam.stop();
  assert.equal(state.cameraTracking, null);
  assert.ok(state.dispX.some(value => value !== 0));
  services.history.undo();
  assert.ok(state.dispX.every(value => value === 0));
  services.history.redo();
  assert.ok(state.dispX.some(value => value !== 0));
});

test("Retouch fixed-layer toggle bakes the current pose and does not drift across repeated frames", async () => {
  const timers = [];
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() { return { getTracks: () => [{ stop() {}, addEventListener() {} }] }; } } },
    setTimeout(callback) { timers.push(callback); return timers.length; }, clearTimeout() {}
  } });
  let landmarks = cameraLandmarks(.4, .4);
  app.services["face-detector"].find = async () => landmarks;
  await app.services.webcam.start();
  app.state.dispX[6 * 16 + 6] = 2;
  landmarks = cameraLandmarks(.6, .4);
  for (let i = 0; i < 10; i++) await timers.shift()();
  assert.equal(app.state.dispX[6 * 16 + 6], 2);
  app.$("retouchCameraMode").value = "fixed";
  await app.$("retouchCameraMode").emit("change");
  const fixed = Array.from(app.state.dispX);
  landmarks = cameraLandmarks(.2, .4);
  await timers.shift()();
  assert.deepEqual(Array.from(app.state.dispX), fixed);
  assert.equal(app.state.cameraTracking.mode, "fixed");
  app.services.webcam.stop();
});


test("Retouch image detection uses the shared face detector", async () => {
  const app = boot();
  let calls = 0;
  app.services["face-detector"].find = async source => {
    calls++;
    assert.equal(source, app.state.orig);
    return cameraLandmarks();
  };
  await app.services.features.detectFeatures();
  assert.equal(calls, 1);
  assert.equal(app.state.features.length, 6);
  assert.equal(app.state.detecting, false);
});

test("webcam PNG capture exports the displayed frame without releasing the camera", async () => {
  let stops = 0;
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { async getUserMedia() {
      return { getTracks: () => [{ stop() { stops++; }, addEventListener() {} }] };
    } } }, setTimeout() { return 1; }, clearTimeout() {}
  } });
  app.$("retouchCameraMode").value = "fixed";
  let exported;
  app.services.export.downloadCanvas = (canvas, prefix) => { exported = {canvas, prefix}; };
  assert.equal(app.$("webcamCapture").disabled, true);
  await app.services.webcam.start();
  assert.equal(app.$("webcamCapture").disabled, false);
  await app.$("webcamCapture").emit("click");
  assert.equal(exported.prefix, "webcam");
  assert.equal(exported.canvas.width, app.dom.view.width);
  assert.equal(exported.canvas.height, app.dom.view.height);
  assert.equal(app.services.webcam.isActive(), true);
  assert.equal(stops, 0);
  app.services.webcam.stop();
  assert.equal(app.$("webcamCapture").disabled, false);
  assert.ok(app.services.webcam.captureImage());
  app.services["image-input"].setOriginal({width: 20, height: 20});
  assert.equal(app.$("webcamCapture").disabled, true);
  assert.equal(app.services.webcam.captureImage(), null);
});

test("switching modules during camera permission startup preserves the request and opens the selected module", async () => {
  let release, acquisitions = 0, stops = 0, initialized = 0, resumed = 0;
  const app = boot(null, "photo-distortion-editor.html", { globals: {
    navigator: { mediaDevices: { getUserMedia() {
      acquisitions++;
      return new Promise(resolve => { release = resolve; });
    } } }
  } });
  const session = app.services.webcam.session;
  const target = { id: "beauty", state: {}, services: app.services, filter: { startingStatus: "Ready" },
    initialize() { initialized++; }, render() {}, resume() { resumed++; }, refresh() {}, status() {} };
  session.clients.set("beauty", target);
  const starting = app.services.webcam.start();
  assert.equal(session.pending, true);
  assert.equal(await session.switchTo("beauty"), true);
  assert.equal(session.active, target);
  assert.equal(initialized, 0);
  release({ getTracks: () => [{ stop() { stops++; }, addEventListener() {} }] });
  await starting;
  assert.equal(initialized, 1);
  assert.equal(resumed, 1);
  assert.equal(acquisitions, 1);
  assert.equal(stops, 0);
  assert.equal(session.pending, false);
  app.services.webcam.stop();
  assert.equal(stops, 1);
});

test("failed live panel initialization restores the visible interactive editor and keeps its stream", async () => {
  const app = boot();
  const session = app.services.webcam.session;
  const previous = session.clients.get("retouch");
  session.active = previous;
  session.stream = { getTracks: () => [] };
  previous.resume = () => {};
  const cachedFrame = { hidden: true };
  session.frames.set("beauty", cachedFrame);
  session.clients.set("beauty", { id: "beauty", state: {},
    initialize() { throw Error("Synthetic initialization failure"); }, refresh() {} });
  assert.equal(await session.switchTo("beauty"), false);
  assert.equal(session.active, previous);
  assert.equal(app.context.document.body.inert, false);
  assert.equal(cachedFrame.hidden, true);
  assert.ok(session.stream);
  assert.equal(session.switching, false);
});
