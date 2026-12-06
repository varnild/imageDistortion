/* Portable, versioned projects retain the source image, vector sources and edits.
   Displacement fields are encoded as little-endian float32 to avoid huge JSON arrays. */
"use strict";
window.ImageEditor.registerModuleComponent("retouch", "project", ({ state, dom, services, module }) => {
  const { $ } = dom;
  const safety = services["file-safety"];
  const FORMAT = "portrait-distortion-project";
  function encode(field) {
    const bytes = new Uint8Array(field.length * 4), data = new DataView(bytes.buffer);
    field.forEach((value, i) => data.setFloat32(i * 4, value, true));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(binary);
  }
  function decode(value, length) {
    if (typeof value !== "string" || value.length !== Math.ceil(length * 4 / 3) * 4) throw Error("Invalid field size");
    const binary = atob(value);
    if (binary.length !== length * 4) throw Error("Invalid field size");
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0)), data = new DataView(bytes.buffer);
    const result = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const value = data.getFloat32(i * 4, true);
      if (!Number.isFinite(value)) throw Error("Invalid field value");
      result[i] = value;
    }
    return result;
  }
  function snapshot() {
    if (!state.orig) throw Error("No image");
    const { w, h } = services.workspace.natSize();
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(state.orig, 0, 0);
    const fields = window.editorTrackingMath.fields(state);
    const session = state.maskSession;
    const bounds = dom.overlay.getBoundingClientRect(), stageBounds = dom.stage.getBoundingClientRect();
    const center = { x: (stageBounds.left + (dom.stage.clientLeft || 0) + dom.stage.clientWidth / 2 - bounds.left) / bounds.width,
      y: (stageBounds.top + (dom.stage.clientTop || 0) + dom.stage.clientHeight / 2 - bounds.top) / bounds.height };
    return {
      format: FORMAT, version: 1,
      moduleData: structuredClone(state.documentModules||{}),
      originalImage: state.documentOriginal||null,
      beauty: {version:2,strokes:structuredClone(state.beautyStrokes || []),automatic:structuredClone(state.beautyAuto || null)},
      image: { width: w, height: h, png: canvas.toDataURL("image/png") },
      workspace: { width: state.workW, height: state.workH, quality: state.maxWorkDim,
        clone: fields.clone?.map(encode) || null,
        x: encode(fields.x), y: encode(fields.y), tone: encode(fields.tone) },
      features: structuredClone(state.features), faceMode: state.faceMode !== false,
      selected: [...state.selectedFeatures], active: state.activeFeature,
      faceSelection: state.faceSelection || [], faceActive: state.faceActive ?? -1,
      brush: { mode: state.mode, radius: state.radius, strength: state.strength },
      view: { zoom: state.zoom, left: dom.stage.scrollLeft, top: dom.stage.scrollTop, center },
      session: session ? structuredClone({ index: session.index, model: session.model,
        shape: session.shape, point: session.point, draft: session.draft }) : null
    };
  }
  const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 10000000 && Math.abs(p.y) <= 10000000;
  function validMask(mask) {
    return mask && Number.isFinite(mask.feather) && mask.feather >= 0 && mask.feather <= 50 &&
      Array.isArray(mask.shapes) && mask.shapes.length > 0 && mask.shapes.length <= 100 &&
      mask.shapes.every(s => s && ["union", "subtract", "intersect", "exclude"].includes(s.op) &&
        Array.isArray(s.nodes) && s.nodes.length >= 3 && s.nodes.length <= 2000 &&
        s.nodes.every(n => point(n) && point(n.in) && point(n.out)));
  }
  function validate(project) {
    const p = project, w = p?.workspace;
    if(p?.originalImage) safety.imageRecord(p.originalImage);
    if(p?.moduleData!==undefined&&(!p.moduleData||typeof p.moduleData!=="object"||Array.isArray(p.moduleData)||Object.keys(p.moduleData).length>100)) throw Error("Invalid module state");
    if(p?.beauty) {
      if(![1,2].includes(p.beauty.version)) throw Error("Unsupported Beauty data");
      module.create("beauty-effects").validateStrokes(p.beauty.strokes);
      module.create("beauty-effects").automatic.validate(p.beauty.automatic);
    }
    if (p?.format !== FORMAT || p.version !== 1 || !w ||
        !Number.isInteger(w.width) || !Number.isInteger(w.height) || w.width < 1 || w.height < 1 ||
        w.width > 4096 || w.height > 4096 || !Number.isFinite(w.quality) || w.quality < 1 || w.quality > 4096 ||
        !p.image || !Number.isInteger(p.image.width) || !Number.isInteger(p.image.height) ||
        p.image.width < 1 || p.image.height < 1 || p.image.width * p.image.height > 40000000 ||
        typeof p.image.png !== "string" || p.image.png.length > safety.FILE_BYTES_MAX || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(p.image.png) ||
        !Array.isArray(p.features) || p.features.length > 100 ||
        !p.features.every(f => f && typeof f.name === "string" && f.name.length <= 256 && Array.isArray(f.pts) && f.pts.length >= 3 && f.pts.length <= 2000 && f.pts.every(point) &&
          (f.eyeCornerIndex === undefined || (Number.isInteger(f.eyeCornerIndex) && f.eyeCornerIndex > 1 && f.eyeCornerIndex < f.pts.length - 1)) &&
          (!f.originalMask || validMask(f.originalMask)) && (!f.mask || validMask(f.mask)))) throw Error("Invalid project");
    safety.dimensions(p.image.width, p.image.height);
    const png = p.image.png.slice("data:image/png;base64,".length);
    const headerBytes = Uint8Array.from(atob(png.slice(0, 44)), c => c.charCodeAt(0));
    const header = safety.rasterHeader(headerBytes.buffer);
    if (header.format !== "PNG" || header.width !== p.image.width || header.height !== p.image.height) throw Error("Project image header mismatch");
    let totalNodes = 0;
    for (const feature of p.features) {
      totalNodes += feature.pts.length;
      for (const mask of [feature.mask, feature.originalMask]) for (const shape of mask?.shapes || []) totalNodes += shape.nodes.length;
    }
    for (const shape of p.session?.model?.shapes || []) totalNodes += shape.nodes?.length || 0;
    if (totalNodes > 20000) throw Error("Project masks are too complex");
    const index = i => Number.isInteger(i) && i >= 0 && i < p.features.length;
    if (!Array.isArray(p.selected) || !p.selected.every(index) ||
        !Array.isArray(p.faceSelection) || !p.faceSelection.every(index) ||
        !(p.active === -1 || index(p.active)) || !(p.faceActive === -1 || index(p.faceActive)) ||
        !p.brush || !["pull", "push", "swirl", "density"].includes(p.brush.mode) ||
        !Number.isFinite(p.brush.radius) || p.brush.radius < 1 || p.brush.radius > 300 ||
        !Number.isFinite(p.brush.strength) || p.brush.strength < .1 || p.brush.strength > 3 ||
        !p.view || ![p.view.zoom, p.view.left, p.view.top].every(Number.isFinite) ||
        (p.view.center && ![p.view.center.x, p.view.center.y].every(Number.isFinite))) throw Error("Invalid project settings");
    if (p.session && (!index(p.session.index) || !validMask(p.session.model) ||
        !Number.isInteger(p.session.shape) || p.session.shape < 0 || p.session.shape >= p.session.model.shapes.length ||
        !Number.isInteger(p.session.point) || p.session.point < 0 || p.session.point >= p.session.model.shapes[p.session.shape].nodes.length ||
        (p.session.draft !== null && (!Array.isArray(p.session.draft) || p.session.draft.length > 2000 || !p.session.draft.every(point))))) throw Error("Invalid editing session");
    const size = w.width * w.height;
    if (size * 4 * (w.clone ? 7 : 3) > 256 * 1024 * 1024) throw Error("Project edit data exceeds the memory budget");
    if (w.clone && (!Array.isArray(w.clone) || w.clone.length !== 4)) throw Error("Invalid clone layer");
    return { clone: w.clone ? w.clone.map(f => decode(f, size)) : null, x: decode(w.x, size), y: decode(w.y, size), tone: decode(w.tone, size) };
  }
  async function load(project) {
    // Parse and decode everything before replacing the current document.
    if (typeof project === "string" && project.length > safety.FILE_BYTES_MAX) throw Error("Project is too large");
    const p = typeof project === "string" ? JSON.parse(project) : structuredClone(project);
    const fields = validate(p);
    const image = await new Promise((resolve, reject) => {
      const image = new Image(); image.onload = () => resolve(image); image.onerror = () => reject(Error("Invalid image")); image.src = p.image.png;
    });
    if (image.naturalWidth !== p.image.width || image.naturalHeight !== p.image.height) throw Error("Image dimensions mismatch");
    state.maxWorkDim = p.workspace.quality;
    services["image-input"].setOriginal(image);
    state.beautyStrokes=p.beauty?.strokes || [];
    state.beautyAuto=p.beauty?.automatic || null;
    state.documentModules=structuredClone(p.moduleData||{});
    state.documentOriginal=p.originalImage||null;
    if (state.workW === p.workspace.width && state.workH === p.workspace.height) {
      state.dispX.set(fields.x); state.dispY.set(fields.y); state.tone.set(fields.tone);
    } else {
      services.workspace.resampleDisp(p.workspace.width, p.workspace.height, fields.x, fields.y, state.workW, state.workH, state.dispX, state.dispY);
      services.workspace.resampleTone(fields.tone, p.workspace.width, p.workspace.height, state.tone, state.workW, state.workH);
    }
    state.clone = fields.clone ? fields.clone.map(f => { const target = new Float32Array(state.workW * state.workH); services.workspace.resampleTone(f, p.workspace.width, p.workspace.height, target, state.workW, state.workH); return target; }) : null;
    state.features = p.features; state.faceMode = p.faceMode;
    state.selectedFeatures = new Set(p.selected); state.activeFeature = p.active;
    state.faceSelection = p.faceSelection; state.faceActive = p.faceActive;
    state.mode = p.brush.mode; state.radius = p.brush.radius; state.strength = p.brush.strength;
    $("quality").value = state.maxWorkDim; $("radius").value = state.radius; $("radiusVal").textContent = state.radius;
    $("strength").value = state.strength; $("strengthVal").textContent = state.strength;
    for (const button of $("modeSeg").querySelectorAll("button")) button.classList.toggle("on", button.dataset.mode === state.mode);
    if (p.session) {
      state.faceMode = true; services.masks.begin(p.session.index);
      Object.assign(state.maskSession, { index: p.session.index, model: p.session.model, shape: p.session.shape, point: p.session.point, draft: p.session.draft, drag: null });
    }
    services.ui.updateSelectionStatus(); services.workspace.requestFullRender(); services.viewport.applyZoom(p.view.zoom);
    const bounds = dom.overlay.getBoundingClientRect(), stageBounds = dom.stage.getBoundingClientRect();
    // Older files stored scroll offsets for the centered, padded canvas layout.
    const center = p.view.center || {
      x: (dom.stage.clientWidth / 2 - 22 - Math.max(0, (dom.stage.clientWidth - 44 - bounds.width) / 2) + p.view.left) / bounds.width,
      y: (dom.stage.clientHeight / 2 - 22 - Math.max(0, (dom.stage.clientHeight - 44 - bounds.height) / 2) + p.view.top) / bounds.height
    };
    dom.stage.scrollLeft += bounds.left + center.x * bounds.width - stageBounds.left - (dom.stage.clientLeft || 0) - dom.stage.clientWidth / 2;
    dom.stage.scrollTop += bounds.top + center.y * bounds.height - stageBounds.top - (dom.stage.clientTop || 0) - dom.stage.clientHeight / 2;
    services.ui.setStatus("Project opened — image, masks and distortion restored.");
  }
  const openFile=file=>services["psd-import"].openFile(file);
  return { sourceImage:()=>state.orig, snapshot, load, validate, encode, decode, openFile };
});
