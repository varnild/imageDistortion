/* One namespace for component registration; editor internals stay in closures. */
(() => {
  "use strict";
  const factories = new Map();
  const modules = new Map();
  const moduleFactories = new Map();
  function registerModule(definition) {
    if (!/^[a-z][a-z0-9-]*$/.test(definition.id) || modules.has(definition.id)) throw Error("Duplicate or invalid module");
    modules.set(definition.id, definition);
  }
  function registerModuleComponent(id, name, factory) {
    if (!moduleFactories.has(id)) moduleFactories.set(id, new Map());
    const entries = moduleFactories.get(id);
    if (entries.has(name)) throw Error("Duplicate module component: " + name);
    entries.set(name, factory);
  }
  // Detached adapters reuse a module's codecs/renderers without mounting its UI.
  function createModuleContext(id, base) {
    const definition = modules.get(id);
    if (!definition) throw Error("Unknown editor module: " + id);
    const state = Object.assign(createState(), definition.createState?.() || {});
    const services = { ...base.services };
    const module = { id, definition, services: Object.create(null) };
    const context = { state, services, dom: base.dom, module };
    module.has = name => moduleFactories.get(id)?.has(name) || false;
    module.create = name => {
      const factory = moduleFactories.get(id)?.get(name);
      if (!factory) throw Error("Missing module component: " + name);
      return module.services[name] ||= factory(context);
    };
    return context;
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
    const sharedBefore=["file-safety","mask-model","psd-reader"].filter(name=>factories.has(name));
    const sharedAfter=["psd-export","psd-import","module-session"].filter(name=>factories.has(name));
    const order=[...sharedBefore,...(options.components||definition.components).filter(name=>!sharedBefore.includes(name)&&!sharedAfter.includes(name)),...sharedAfter];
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
      documentModules: {},
      documentOriginal: null,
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
  const listModules=()=>Array.from(modules.values(),m=>({id:m.id,title:m.title||m.id,order:m.order??100})).sort((a,b)=>a.order-b.order);
  function modulePayload(context) {
    const payload={...context.state.documentModules};
    if(context.module.definition.captureDocumentState) payload[context.module.id]=context.module.definition.captureDocumentState(context);
    return payload;
  }
  function hasModuleEffects(context) {
    if(context.state.skipDocumentEffects) return false;
    const payload=modulePayload(context);
    return Array.from(modules.values()).some(definition=>definition.renderDocument&&Object.hasOwn(payload,definition.id));
  }
  function applyModuleEffects(image,context) {
    if(context.state.skipDocumentEffects) return image;
    const payload=modulePayload(context);
    for(const definition of Array.from(modules.values()).sort((a,b)=>(a.order??100)-(b.order??100))) {
      if(definition.renderDocument&&Object.hasOwn(payload,definition.id)) definition.renderDocument(image,payload[definition.id]);
    }
    return image;
  }
  window.ImageEditor = Object.freeze({ listModules, hasModuleEffects, applyModuleEffects, register, registerModule, registerModuleComponent, createModuleContext, start });
  // Compatibility for existing integrations. New modules use ImageEditor.
  window.PortraitEditor = window.ImageEditor;
})();
