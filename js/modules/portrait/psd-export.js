/* Photoshop export uses native vector masks, not flattened outline drawings. */
"use strict";
window.ImageEditor.registerModuleComponent("portrait", "psd-export", ({ state, dom, services }) => {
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
    const rendered = await services.export.renderCanvas();
    const width = rendered.width, height = rendered.height;
    const natural = services.workspace.natSize(), sx = width / natural.w, sy = height / natural.h;
    const original = document.createElement("canvas"); original.width = width; original.height = height;
    original.getContext("2d").drawImage(state.orig, 0, 0, width, height);
    const tr = services.ui.tr;
    const layers = state.features.map((feature, index) => {
      const model = state.maskSession?.index === index ? state.maskSession.model : (feature.mask || services.masks.original(index));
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
        { name: tr("Distorted image"), canvas: rendered, left: 0, top: 0 },
        { name: tr("Original image"), canvas: original, left: 0, top: 0, hidden: true }
      ]
    };
    doc.imageResources = { xmpMetadata: await services["psd-import"].metadata(doc) };
    return doc;
  }
  async function create() {
    const doc = await documentData();
    if (!doc) return null;
    return window.agPsd.writePsdUint8Array(doc, { noBackground: true });
  }
  $("btnPSD").addEventListener("click", async () => {
    if (!state.orig) { services.ui.setStatus("Upload or load an image first."); return; }
    const button = $("btnPSD"); button.disabled = true;
    try {
      services.ui.setStatus("Preparing Photoshop document…");
      const bytes = await create();
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/vnd.adobe.photoshop" }));
      const link = document.createElement("a"); link.href = url; link.download = "portrait-editable-masks.psd"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      services.ui.setStatus("PSD saved — expand Editable feature masks in Photoshop to edit the vector masks.");
    } catch (error) {
      console.error(error); services.ui.setStatus("Could not export PSD. Try a smaller image.");
    } finally { button.disabled = false; }
  });
  return { vectorMask, documentData, create };
});
