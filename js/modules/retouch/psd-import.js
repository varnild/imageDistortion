/* Native PSD paths are authoritative on import. Private XMP carries the original
   editor document; Photoshop-edited pixels fall back to the merged PSD image. */
"use strict";
const retouchPsdWorkerUrl = new URL("psd-worker.js", document.currentScript?.src || "http://localhost/js/modules/retouch/psd-import.js");
window.ImageEditor.registerModuleComponent("retouch", "psd-import", ({ state, dom, services }) => {
  const NS = "https://sebasphot.local/portrait-editor/1.0/";
  function hash(canvas) {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let value = 2166136261;
    for (const byte of pixels) value = Math.imul(value ^ byte, 16777619);
    return `${canvas.width}:${canvas.height}:${value >>> 0}`;
  }
  function base64(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  async function metadata(doc) {
    const data = { version: 1, compositeHash: hash(doc.canvas), project: services.project.snapshot(),
      layers: state.features.map((feature, index) => ({ id: 1000 + index, name: services.ui.tr(feature.name), index })) };
    let bytes = new TextEncoder().encode(JSON.stringify(data)), encoding = "base64";
    if (typeof CompressionStream !== "undefined") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer()); encoding = "gzip-base64";
    }
    return `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:portrait="${NS}"><portrait:encoding>${encoding}</portrait:encoding><portrait:project>${base64(bytes)}</portrait:project></rdf:Description></rdf:RDF></x:xmpmeta>`;
  }
  async function embedded(xmp) {
    if (!xmp) return null;
    const limit = services["file-safety"].FILE_BYTES_MAX;
    if (xmp.length > limit) throw Error("PSD metadata is too large");
    const xml = new DOMParser().parseFromString(xmp, "application/xml");
    const element = xml.getElementsByTagNameNS(NS, "project")[0];
    if (!element) return null;
    let bytes = Uint8Array.from(atob(element.textContent.trim()), c => c.charCodeAt(0));
    if ((xml.getElementsByTagNameNS(NS, "encoding")[0]?.textContent || element.getAttribute("encoding")) === "gzip-base64") {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const reader = stream.getReader(), chunks = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > limit) { await reader.cancel(); throw Error("Expanded PSD metadata is too large"); }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    }
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data.version !== 1 || !Array.isArray(data.layers) || data.layers.length > 100 || !data.layers.every(layer => layer && Number.isInteger(layer.id) && typeof layer.name === "string" && layer.name.length <= 256)) throw Error("Invalid embedded editor document");
    services.project.validate(data.project);
    return data;
  }
  function allLayers(doc) {
    const layers = [], pending = [...(doc.children || [])];
    let count = 0;
    while (pending.length) {
      if (++count > 1000) throw Error("PSD has too many layers");
      const layer = pending.pop();
      if (layer.vectorMask) layers.push(layer);
      if (layer.children) {
        if (pending.length + layer.children.length > 1000) throw Error("PSD has too many layers");
        pending.push(...layer.children);
      }
    }
    return layers;
  }
  function nativeMask(layer, sx = 1, sy = 1) {
    const vector = layer.vectorMask;
    if (!vector || vector.invert || vector.fillStartsWithAllPixels) return null;
    if (!Array.isArray(vector.paths) || vector.paths.length > 100 || vector.paths.reduce((sum, path) => sum + (path.knots?.length || 0), 0) > 20000) throw Error("PSD mask is too complex");
    const shapes = vector.paths.filter(p => !p.open && p.knots.length >= 3).map(p => ({
      op: p.operation === "combine" || !p.operation ? "union" : p.operation,
      nodes: p.knots.map(k => ({
        x: k.points[2] * sx, y: k.points[3] * sy,
        in: { x: k.points[0] * sx, y: k.points[1] * sy },
        out: { x: k.points[4] * sx, y: k.points[5] * sy }
      }))
    }));
    if (!shapes.length || !shapes.every(s => ["union", "subtract", "intersect", "exclude"].includes(s.op) &&
      s.nodes.every(n => [n.x, n.y, n.in.x, n.in.y, n.out.x, n.out.y].every(Number.isFinite)))) return null;
    return { feather: Math.max(0, Math.min(50, (layer.mask?.vectorMaskFeather || 0) * sx)), shapes };
  }
  // PSD stores coordinates as 8.24 fixed-point fractions of document size.
  function sameMask(a, b) {
    if (!a || !b || a.shapes.length !== b.shapes.length || Math.abs(a.feather - b.feather) > .001) return false;
    return a.shapes.every((s, i) => {
      const t = b.shapes[i];
      return (i === 0 || s.op === t.op) && s.nodes.length === t.nodes.length && s.nodes.every((n, j) => {
        const m = t.nodes[j];
        return Math.abs(n.x-m.x)<.002 && Math.abs(n.y-m.y)<.002 &&
          Math.abs(n.in.x-m.in.x)<.002 && Math.abs(n.in.y-m.in.y)<.002 &&
          Math.abs(n.out.x-m.out.x)<.002 && Math.abs(n.out.y-m.out.y)<.002;
      });
    });
  }
  function canonicalName(name) {
    const english = Object.keys(window.editorMessages.fr).find(key => window.editorMessages.fr[key] === name);
    return english || name || "Mask";
  }
  function feature(layer, model) {
    return { name: canonicalName(layer.name), pts: model.shapes[0].nodes.map(n => ({ x: n.x, y: n.y })), originalMask: structuredClone(model), mask: model };
  }
  function parseInWorker(buffer) {
    return new Promise((resolve, reject) => {
      let worker, timer;
      const finish = (error, doc) => {
        clearTimeout(timer);
        if (worker) {
          worker.onmessage = worker.onerror = worker.onmessageerror = null;
          worker.terminate();
        }
        if (error) reject(error); else resolve(doc);
      };
      try {
        worker = new Worker(retouchPsdWorkerUrl);
        timer = setTimeout(() => finish(Error("PSD parsing timed out after 15 seconds.")), 15000);
        worker.onerror = event => { event.preventDefault?.(); finish(Error("PSD worker failed. Serve the editor over HTTP if local-file workers are blocked.")); };
        worker.onmessageerror = () => finish(Error("Could not read PSD worker output."));
        worker.onmessage = ({data}) => {
          if (!data?.ok) { finish(Error(data?.error || "Could not parse PSD.")); return; }
          finish(null, data.doc);
        };
        // Transfer ownership instead of duplicating the input's memory.
        worker.postMessage(buffer, [buffer]);
      } catch (error) { finish(error); }
    });
  }
  async function load(buffer) {
    if (buffer.byteLength > services["file-safety"].FILE_BYTES_MAX) throw Error("PSD is too large");
    services["file-safety"].psdHeader(buffer);
    services.ui.setStatus("Opening PSD…");
    const doc = await parseInWorker(buffer);
    services["file-safety"].dimensions(doc.width, doc.height);
    const image = doc.imageData;
    if (!image || image.width !== doc.width || image.height !== doc.height || image.data.length !== doc.width * doc.height * 4) throw Error("Invalid PSD worker output");
    doc.canvas = document.createElement("canvas");
    doc.canvas.width = doc.width; doc.canvas.height = doc.height;
    const pixels = new ImageData(doc.width, doc.height); pixels.data.set(image.data);
    doc.canvas.getContext("2d").putImageData(pixels, 0, 0);
    delete doc.imageData;
    if (!doc.canvas || doc.width < 1 || doc.height < 1 || doc.width > 30000 || doc.height > 30000) throw Error("PSD has no supported merged image");
    const layers = allLayers(doc);
    let data = null;
    try { data = await embedded(doc.imageResources?.xmpMetadata); }
    catch (error) { console.warn("PSD editor metadata unavailable; importing native PSD content.", error); }
    const exportScale = data ? Math.min(1, 4096 / Math.max(data.project.image.width, data.project.image.height)) : 1;
    const exact = data && hash(doc.canvas) === data.compositeHash &&
      doc.width === Math.round(data.project.image.width * exportScale) &&
      doc.height === Math.round(data.project.image.height * exportScale);
    let skipped = 0;
    if (exact) {
      const project = data.project, sx = project.image.width / doc.width, sy = project.image.height / doc.height;
      const used = new Set();
      // Remove a feature if its corresponding native mask was deleted in Photoshop.
      const mapped = data.layers.map(ref => {
        const layer = layers.find(l => l.id === ref.id) || layers.find(l => !used.has(l) && l.name === ref.name);
        if (!layer) return null; used.add(layer);
        const model = nativeMask(layer, sx, sy);
        if (!model) { skipped++; return null; }
        const old = project.features[ref.index];
        if (!old) return null;
        const baseline = project.session?.index === ref.index ? project.session.model : old.mask;
        const changed = !sameMask(model, baseline);
        return { oldIndex: ref.index, feature: { ...old, ...(changed ? { mask: model } : {}) }, changed, model };
      }).filter(Boolean);
      // Include vector masks added in Photoshop after export.
      for (const layer of layers) if (!used.has(layer)) {
        const model = nativeMask(layer, sx, sy);
        if (model) mapped.push({ oldIndex: -1, feature: feature(layer, model), changed: true }); else skipped++;
      }
      const remap = index => index < 0 ? -1 : mapped.findIndex(m => m.oldIndex === index);
      project.features = mapped.map(m => m.feature);
      project.selected = project.selected.map(remap).filter(i => i >= 0);
      project.faceSelection = project.faceSelection.map(remap).filter(i => i >= 0);
      project.active = remap(project.active); project.faceActive = remap(project.faceActive);
      if (project.session) {
        const index = remap(project.session.index);
        if (index < 0 || mapped[index].changed) project.session = null; else project.session.index = index;
      }
      await services.project.load(project);
    } else {
      // A Photoshop pixel edit must remain visible; it becomes the new base image.
      const features = [];
      for (const layer of layers) { const model = nativeMask(layer); if (model) features.push(feature(layer, model)); else skipped++; }
      services["image-input"].setOriginal(doc.canvas);
      state.features = features; state.faceMode = true;
      services.ui.updateSelectionStatus(); services.overlay.drawBrush();
    }
    services.ui.setStatus(skipped ? "PSD opened. Some unsupported masks were skipped; the merged image is preserved." :
      exact ? "PSD opened — editable masks and editor distortion restored." : "PSD opened — merged image and editable vector masks imported.");
    return { exact: !!exact, skipped };
  }
  async function openFile(file) {
    try {
      services["file-safety"].fileSize(file);
      const result = await load(await file.arrayBuffer());
      state.imageInfo = { name: file.name, format: "PSD", bytes: file.size };
      services.ui.updateFilename();
      return result;
    }
    catch (error) { console.error(error); services.ui.setStatus("Could not open PSD: " + error.message); }
  }
  return { metadata, embedded, nativeMask, sameMask, load, openFile };
});
