/* Photoshop export uses native vector masks, not flattened outline drawings. */
"use strict";
const createEditorPsdExport = ({ state, dom, services, module }) => {
  const { $ } = dom;
  function vectorMask(model, sx, sy) {
    return {
      fillStartsWithAllPixels: false,
      paths: model.shapes.map((shape, index) => ({
        open: false,
        operation: index === 0 || shape.op === "union" ? "combine" : shape.op,
        fillRule: "non-zero",
        knots: shape.nodes.map(n => ({
          linked: false,
          // PSD knot order: incoming handle, anchor, outgoing handle.
          points: [n.in.x * sx, n.in.y * sy, n.x * sx, n.y * sy, n.out.x * sx, n.out.y * sy]
        }))
      }))
    };
  }
  async function documentData() {
    if (!state.orig) return null;
    const project=services.project.snapshot();
    project.moduleData=structuredClone(state.documentModules||project.moduleData||{});
    if(module.definition.captureDocumentState) project.moduleData[module.id]=structuredClone(module.definition.captureDocumentState({state,services,dom,module}));
    const rendered = await services.export.renderCanvas();
    const width = rendered.width, height = rendered.height;
    const natural = {w:project.image.width,h:project.image.height}, sx = width / natural.w, sy = height / natural.h;
    const original = document.createElement("canvas"); original.width = width; original.height = height;
    let source=services.project.sourceImage?.()||state.orig;
    if(project.originalImage||!services.project.sourceImage) source=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error("Could not read the original image."));image.src=(project.originalImage||project.image).png;});
    original.getContext("2d").drawImage(source, 0, 0, width, height);
    const tr = services.ui.tr;
    const layers = project.features.map((feature, index) => {
      const model = project.session?.index === index ? project.session.model : (feature.mask || services["mask-model"].original(feature));
      return {
        id: 1000 + index, name: tr(feature.name), canvas: rendered, left: 0, top: 0,
        vectorMask: vectorMask(model, sx, sy),
        // Parameters on the native vector mask; no second raster mask is applied.
        mask: { defaultColor: 255, fromVectorData: true, vectorMaskDensity: 1, vectorMaskFeather: model.feather * sx }
      };
    });
    const doc = {
      width, height, canvas: rendered,
      children: [
        ...(layers.length ? [{ name: tr("Editable feature masks"), hidden: true, opened: true, children: layers }] : []),
        { name: tr("Edited image"), canvas: rendered, left: 0, top: 0 },
        { name: tr("Original image"), canvas: original, left: 0, top: 0, hidden: true }
      ]
    };
    doc.imageResources = { xmpMetadata: await services["psd-import"].metadata(doc,project) };
    return doc;
  }
  async function create() {
    const doc = await documentData();
    if (!doc) return null;
    return window.agPsd.writePsdUint8Array(doc, { noBackground: true });
  }
  return { vectorMask, documentData, create };
};
window.ImageEditor.register("psd-export", createEditorPsdExport);
