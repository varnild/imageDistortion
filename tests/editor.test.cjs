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
      drawImage: source => { this.source = source; },
      getImageData: (_x, _y, width, height) => {
        const image = { width, height, data: new Uint8ClampedArray(width * height * 4) };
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
  toDataURL() { return "data:image/png;base64,simulated"; }
}

function boot() {
  const nodes = new Map();
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  const document = new Element();
  Object.assign(document, {
    body: new Element(), documentElement: new Element(), getElementById: $,
    createTreeWalker: () => ({ nextNode: () => false }),
    createElement: () => new Element(), createTextNode: text => ({ textContent: text })
  });
  const window = new Element();
  const context = vm.createContext({ window, document, console, setTimeout, URL,
    structuredClone, Path2D: class {moveTo(){} bezierCurveTo(){} closePath(){}}, Option: class {}, Image: Element, NodeFilter: { SHOW_TEXT: 4 },
    ImageData: class { constructor(width, height) { this.width = width; this.height = height; this.data = new Uint8ClampedArray(width * height * 4); } }
  });
  const html = fs.readFileSync(path.join(root, "photo-distortion-editor.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
  let app;
  for (const script of scripts) {
    if (script === "local-demo-private.js") continue;
    const filename = path.join(root, script);
    assert.ok(fs.existsSync(filename), `Missing script: ${script}`);
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    if (script === "js/core.js") {
      const api = window.PortraitEditor;
      window.PortraitEditor = { ...api, start(order) { app = api.start(order); return app; } };
    }
  }
  app.services["image-input"].setOriginal({ width: 16, height: 16 });
  return { ...app, $, window };
}

test("all scripts load; startup and component registration are guarded", () => {
  const app = boot();
  assert.equal(app.state.workW, 16);
  assert.equal(Object.keys(app.services).length, 17);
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
