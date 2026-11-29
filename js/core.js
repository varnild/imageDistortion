/* One namespace for component registration; editor internals stay in closures. */
(() => {
  "use strict";
  const factories = new Map();
  let started = false;
  function register(name, factory) {
    if (factories.has(name)) throw new Error("Duplicate editor component: " + name);
    factories.set(name, factory);
  }
  function start(order) {
    if (started) throw new Error("The editor has already started.");
    const $ = id => document.getElementById(id);
    const view = $("view"), overlay = $("overlay");
    const dom = { $, view, overlay, frame: $("frame"), stage: $("stage"),
      dropzone: $("dropzone"), statusEl: $("status"),
      octx: view.getContext("2d"), bctx: overlay.getContext("2d") };
    const state = createState();
    const services = Object.create(null);
    const context = { state, dom, services };
    for (const name of order) {
      const factory = factories.get(name);
      if (!factory) throw new Error("Missing editor component: " + name);
      services[name] = factory(context);
    }
    started = true;
    return Object.freeze(context);
  }
  function createState() {
    return {
      language: "en",
      lastStatus: "",
      orig: null,
      workW: 0,
      workH: 0,
      srcData: null,
      dispX: null,
      dispY: null,
      tone: null,
      outData: null,
      tool: "distort",
      clone: null,
      cloneSource: null,
      altDown: false,
      cloneOffset: null,
      cloneStroke: null,
      mode: "pull",
      radius: 120,
      strength: 1,
      darkenStroke: false,
      maxWorkDim: 1024,
      zoom: 1,
      history: [],
      redoHistory: [],
      dragging: false,
      lastX: 0,
      lastY: 0,
      hoverX: -1,
      hoverY: -1,
      hoverFeature: -1,
      selectedFeatures: new Set(),
      spaceDown: false,
      peekDown: false,
      panning: false,
      panX: 0,
      panY: 0,
      faceMode: true,
      features: [],
      activeFeature: -1,
      detecting: false
    };
  }
  window.PortraitEditor = Object.freeze({ register, start });
})();
