"use strict";
// Parse untrusted PSDs off the UI thread. The caller terminates this worker.
importScripts("../../vendor/ag-psd-34.2.3.js");
const FILE_MAX = 256 * 1024 * 1024;
function dimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 30000 || height > 30000 || width * height > 40000000) throw Error("PSD dimensions exceed the supported limits.");
}
self.agPsd.initializeCanvas(
  () => { throw Error("PSD requested an unsupported canvas allocation."); },
  (width, height) => { dimensions(width, height); return {width, height, data:new Uint8ClampedArray(width * height * 4)}; }
);
self.onmessage = ({data: buffer}) => {
  try {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 26 || buffer.byteLength > FILE_MAX) throw Error("Invalid PSD size.");
    const header = new DataView(buffer);
    if (header.getUint32(0) !== 0x38425053 || header.getUint16(4) !== 1) throw Error("Invalid PSD header.");
    dimensions(header.getUint32(18), header.getUint32(14));
    const doc = self.agPsd.readPsd(buffer, {
      useImageData: true, skipThumbnail: true, skipLayerImageData: true, skipLinkedFilesData: true
    });
    dimensions(doc.width, doc.height);
    const image = doc.imageData;
    if (!image || image.width !== doc.width || image.height !== doc.height || image.data.length !== doc.width * doc.height * 4) throw Error("PSD has no supported merged image.");
    const layers = [], pending = [...(doc.children || [])];
    let count = 0, nodes = 0;
    while (pending.length) {
      if (++count > 1000) throw Error("PSD has too many layers.");
      const layer = pending.pop();
      if (layer.vectorMask) {
        const paths = layer.vectorMask.paths;
        if (!Array.isArray(paths) || paths.length > 100) throw Error("PSD mask is too complex.");
        for (const path of paths) {
          nodes += path.knots?.length || 0;
          if (nodes > 20000) throw Error("PSD masks are too complex.");
        }
        layers.push({id:layer.id, name:String(layer.name || "Mask").slice(0,256), vectorMask:layer.vectorMask, mask:{vectorMaskFeather:layer.mask?.vectorMaskFeather}});
      }
      if (layer.children) {
        if (pending.length + layer.children.length > 1000) throw Error("PSD has too many layers.");
        pending.push(...layer.children);
      }
    }
    const xmpMetadata = doc.imageResources?.xmpMetadata;
    if (xmpMetadata && (typeof xmpMetadata !== "string" || xmpMetadata.length > FILE_MAX)) throw Error("PSD metadata is too large.");
    self.postMessage({ok:true, doc:{width:doc.width, height:doc.height, imageData:image, children:layers, imageResources:{xmpMetadata}}}, [image.data.buffer]);
  } catch (error) {
    self.postMessage({ok:false, error:String(error.message || "Could not parse PSD.").slice(0,512)});
  }
};
