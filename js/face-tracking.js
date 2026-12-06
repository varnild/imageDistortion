"use strict";
/* Similarity transforms anchor editable fields to the eye line without resampling
   the saved fields on every frame. All poses use normalized camera coordinates. */
window.createEditorFaceTracking = function () {
  function pose(landmarks) {
    const left = landmarks?.[33], right = landmarks?.[263];
    if (!left || !right || ![left.x, left.y, right.x, right.y].every(Number.isFinite)) return null;
    if (Math.hypot(right.x - left.x, right.y - left.y) < .02) return null;
    return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2, dx: right.x - left.x, dy: right.y - left.y };
  }
  function matrix(tracking, w, h, last = false) {
    if (!tracking || tracking.mode === "fixed") return { a: 1, b: 0, x: 0, y: 0 };
    const current = tracking.current || (last ? tracking.last : null), ref = tracking.reference;
    if (!current || !ref) return null;
    const rx = ref.dx * w, ry = ref.dy * h, cx = current.dx * w, cy = current.dy * h;
    const denominator = rx * rx + ry * ry;
    const a = (cx * rx + cy * ry) / denominator, b = (cy * rx - cx * ry) / denominator;
    return { a, b, x: current.x * w - a * ref.x * w + b * ref.y * h,
      y: current.y * h - b * ref.x * w - a * ref.y * h };
  }
  function point(m, p, inverse = false) {
    if (!m) return null;
    if (!inverse) return { x: m.a * p.x - m.b * p.y + m.x, y: m.b * p.x + m.a * p.y + m.y };
    const x = p.x - m.x, y = p.y - m.y, d = m.a * m.a + m.b * m.b;
    return { x: (m.a * x + m.b * y) / d, y: (-m.b * x + m.a * y) / d };
  }
  function sample(field, w, h, x, y) {
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0;
    const ix = Math.floor(x), iy = Math.floor(y), nx = Math.min(w - 1, ix + 1), ny = Math.min(h - 1, iy + 1);
    const fx = x - ix, fy = y - iy;
    return field[iy * w + ix] * (1 - fx) * (1 - fy) + field[iy * w + nx] * fx * (1 - fy)
      + field[ny * w + ix] * (1 - fx) * fy + field[ny * w + nx] * fx * fy;
  }
  function fields(state, last = false) {
    const tracking = state.cameraTracking, w = state.workW, h = state.workH;
    if (!tracking || tracking.mode === "fixed") return { x: state.dispX, y: state.dispY, tone: state.tone, clone: state.clone };
    const m = matrix(tracking, w, h, last), size = w * h;
    const out = { x: new Float32Array(size), y: new Float32Array(size), tone: new Float32Array(size),
      clone: state.clone ? state.clone.map(() => new Float32Array(size)) : null };
    if (!m) return out;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = point(m, { x, y }, true), i = y * w + x;
      const dx = sample(state.dispX, w, h, p.x, p.y), dy = sample(state.dispY, w, h, p.x, p.y);
      out.x[i] = m.a * dx - m.b * dy;
      out.y[i] = m.b * dx + m.a * dy;
      out.tone[i] = sample(state.tone, w, h, p.x, p.y);
      if (out.clone) for (let c = 0; c < 4; c++) out.clone[c][i] = sample(state.clone[c], w, h, p.x, p.y);
    }
    return out;
  }
  function bake(state) {
    if (!state.cameraTracking || state.cameraTracking.mode === "fixed") return;
    const apply = (item, w, h) => {
      const result = fields({ cameraTracking: state.cameraTracking, workW: w, workH: h,
        dispX: item.x, dispY: item.y, tone: item.tone, clone: item.clone }, true);
      Object.assign(item, result);
    };
    const current = { x: state.dispX, y: state.dispY, tone: state.tone, clone: state.clone };
    apply(current, state.workW, state.workH);
    state.dispX = current.x; state.dispY = current.y; state.tone = current.tone; state.clone = current.clone;
    for (const item of [...state.history, ...state.redoHistory]) apply(item, item.w, item.h);
    state.cloneSource = null; state.cloneOffset = null; state.cloneStroke = null; state.dragging = false;
  }
  return { pose, matrix, point, sample, fields, bake };
};
window.editorTrackingMath = window.createEditorFaceTracking();
/* Render the same editable Retouch fields into another module's working image. */
window.renderEditorRetouch = function (image, state) {
  const math = window.editorTrackingMath, f = math.fields(state), w = image.width, h = image.height;
  const sw = state.workW, sh = state.workH, out = new ImageData(w, h);
  const channels = Array.from({ length: 4 }, (_, c) => {
    const values = new Float32Array(w * h);
    for (let i = 0; i < values.length; i++) values[i] = image.data[i * 4 + c];
    return values;
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const wx = x * sw / w, wy = y * sh / h, i = (y * w + x) * 4;
    const sx = Math.max(0, Math.min(w - 1, x - math.sample(f.x, sw, sh, wx, wy) * w / sw));
    const sy = Math.max(0, Math.min(h - 1, y - math.sample(f.y, sw, sh, wx, wy) * h / sh));
    const tone = math.sample(f.tone, sw, sh, wx, wy) * 255;
    const alpha = f.clone ? math.sample(f.clone[3], sw, sh, wx, wy) : 0;
    for (let c = 0; c < 4; c++) {
      const color = Math.max(0, Math.min(255, math.sample(channels[c], w, h, sx, sy) + (c < 3 ? tone : 0)));
      out.data[i + c] = color * (1 - alpha) + (f.clone ? math.sample(f.clone[c], sw, sh, wx, wy) * (c === 3 ? 255 : 1) : 0);
    }
  }
  return out;
};
