/* One namespace for component registration; editor internals stay in closures. */
(() => {
  "use strict";
  const factories = new Map();
  const modules = new Map();
  const moduleFactories = new Map();
  function registerModule(definition) {
    if (!definition.id || modules.has(definition.id)) throw Error("Duplicate or invalid module");
    modules.set(definition.id, definition);
  }
  function registerModuleComponent(id, name, factory) {
    if (!moduleFactories.has(id)) moduleFactories.set(id, new Map());
    const entries = moduleFactories.get(id);
    if (entries.has(name)) throw Error("Duplicate module component: " + name);
    entries.set(name, factory);
  }
  let started = false;
  function register(name, factory) {
    if (factories.has(name)) throw new Error("Duplicate editor component: " + name);
    factories.set(name, factory);
  }
  function start(options) {
    if (started) throw new Error("The editor has already started.");
    const definition = modules.get(options.module);
    if (!definition) throw Error("Unknown editor module: " + options.module);
    const order = ["file-safety", ...(options.components || definition.components)];
    const $ = id => document.getElementById(id);
    const view = $("view"), overlay = $("overlay");
    const dom = { $, view, overlay, frame: $("frame"), stage: $("stage"),
      dropzone: $("dropzone"), statusEl: $("status"),
      octx: view.getContext("2d"), bctx: overlay.getContext("2d") };
    definition.mount?.({ document, $ });
    $("moduleHelp").textContent = definition.help || "";
    const state = Object.assign(createState(), definition.createState?.() || {});
    const module = { id: definition.id, definition, services: Object.create(null) };
    const services = Object.create(null);
    const context = { state, dom, services, module };
    module.context = context;
    module.has = name => moduleFactories.get(module.id)?.has(name) || false;
    module.create = name => {
      const factory = moduleFactories.get(module.id)?.get(name);
      if (!factory) throw Error("Missing module component: " + name);
      return (module.services[name] ||= factory(context));
    };
    for (const name of order) {
      const factory = factories.get(name) || moduleFactories.get(module.id)?.get(name);
      if (!factory) throw new Error("Missing editor component: " + name);
      services[name] = factories.has(name) ? factory(context) : module.create(name);
    }
    definition.ready?.(context);
    started = true;
    return Object.freeze(context);
  }
  function createState() {
    return {
      language: "en",
      lastStatus: "",
      orig: null,
      imageInfo: null,
      workW: 0,
      workH: 0,
      srcData: null,
      outData: null,
      maxWorkDim: 1024,
      zoom: 1,
      history: [],
      redoHistory: [],
      dragging: false,
      lastX: 0,
      lastY: 0,
      hoverX: -1,
      hoverY: -1,
      spaceDown: false,
      peekDown: false,
      panning: false,
      panX: 0,
      panY: 0,

    };
  }
  window.ImageEditor = Object.freeze({ register, registerModule, registerModuleComponent, start });
  // Compatibility for existing integrations. New modules use ImageEditor.
  window.PortraitEditor = window.ImageEditor;
})();
