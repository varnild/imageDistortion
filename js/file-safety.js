"use strict";
// Limits are applied before parsers, image decoding, and large allocations.
window.ImageEditor.register("file-safety", () => {
  const FILE_BYTES_MAX = 256 * 1024 * 1024;
  const PIXELS_MAX = 40000000, EDGE_MAX = 30000;
  function dimensions(width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width > EDGE_MAX || height > EDGE_MAX || width * height > PIXELS_MAX) throw Error("Image exceeds the supported dimensions (40 megapixels, 30000 pixels per edge).");
  }
  function fileSize(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > FILE_BYTES_MAX) throw Error("Choose a nonempty file smaller than 256 MB.");
  }
  function rasterHeader(buffer) {
    const bytes = new Uint8Array(buffer), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const text = (offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length));
    let width, height, format;
    if (bytes.length >= 24 && text(0, 8) === "\x89PNG\r\n\x1a\n" && text(12, 4) === "IHDR") {
      width = view.getUint32(16); height = view.getUint32(20); format = "PNG";
    } else if (bytes.length >= 10 && ["GIF87a", "GIF89a"].includes(text(0, 6))) {
      width = view.getUint16(6, true); height = view.getUint16(8, true); format = "GIF";
    } else if (bytes.length >= 30 && text(0, 4) === "RIFF" && text(8, 4) === "WEBP") {
      const chunk = text(12, 4);
      const uint24 = offset => bytes[offset] | bytes[offset+1] << 8 | bytes[offset+2] << 16;
      if (chunk === "VP8X") { width = uint24(24) + 1; height = uint24(27) + 1; }
      else if (chunk === "VP8 " && text(23, 3) === "\x9d\x01\x2a") { width = view.getUint16(26, true) & 16383; height = view.getUint16(28, true) & 16383; }
      else if (chunk === "VP8L" && bytes[20] === 47) { const bits = view.getUint32(21, true); width = (bits & 16383) + 1; height = ((bits >>> 14) & 16383) + 1; }
      format = "WEBP";
    } else if (bytes.length >= 26 && text(0, 2) === "BM") {
      const dib = view.getUint32(14, true);
      width = dib === 12 ? view.getUint16(18, true) : view.getInt32(18, true);
      height = dib === 12 ? view.getUint16(20, true) : Math.abs(view.getInt32(22, true)); format = "BMP";
    } else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) {
      let offset = 2;
      while (offset + 4 <= bytes.length) {
        if (bytes[offset++] !== 255) break;
        while (bytes[offset] === 255) offset++;
        const marker = bytes[offset++];
        if (marker === 217 || marker === 218) break;
        if (marker === 1 || marker >= 208 && marker <= 215) continue;
        if (offset + 2 > bytes.length) break;
        const length = view.getUint16(offset);
        if (length < 2 || offset + length > bytes.length) break;
        if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && length >= 8) {
          height = view.getUint16(offset+3); width = view.getUint16(offset+5); format = "JPEG"; break;
        }
        offset += length;
      }
    }
    if (!format) throw Error("Unsupported image. Choose PNG, JPEG, WebP, GIF, or BMP.");
    dimensions(width, height);
    return { width, height, format };
  }
  async function inspectRaster(file) {
    fileSize(file);
    return rasterHeader(await file.slice(0, 1024 * 1024).arrayBuffer());
  }
  function psdHeader(buffer) {
    const data = new DataView(buffer);
    if (data.byteLength < 26 || data.getUint32(0) !== 0x38425053 || data.getUint16(4) !== 1) throw Error("Invalid or unsupported PSD header.");
    dimensions(data.getUint32(18), data.getUint32(14));
  }
  function imageRecord(image) {
    if(!image||typeof image.png!=="string"||image.png.length>FILE_BYTES_MAX||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image.png)) throw Error("Invalid embedded image");
    dimensions(image.width,image.height);
    const bytes=Uint8Array.from(atob(image.png.slice(22,66)),c=>c.charCodeAt(0));
    const header=rasterHeader(bytes.buffer);
    if(header.format!=="PNG"||header.width!==image.width||header.height!==image.height) throw Error("Embedded image dimensions mismatch");
    return image;
  }
  return { imageRecord, FILE_BYTES_MAX, dimensions, fileSize, rasterHeader, inspectRaster, psdHeader };
});
