(() => {
"use strict";

const view = document.getElementById("view");
const overlay = document.getElementById("overlay");
const frame = document.getElementById("frame");
const stage = document.getElementById("stage");
const dropzone = document.getElementById("dropzone");
const octx = view.getContext("2d");
const bctx = overlay.getContext("2d");
const statusEl = document.getElementById("status");
const $ = id => document.getElementById(id);
let language = "en";
const tr = text => window.editorMessages[language][text] || text;
const translatedNodes = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  if (!node.parentElement.closest("script, output, #zoomVal, #status, #selectionStatus, #featureList, #btnDetectEyes, #language")) {
    const value = node.nodeValue;
    if (value.trim()) translatedNodes.push({ node, value });
  }
}
const translatedAttributes = [];
document.querySelectorAll("[title], [aria-label]").forEach(element => {
  if (element.id === "btnDetectEyes") return;
  for (const attr of ["title", "aria-label"]) if (element.hasAttribute(attr)) translatedAttributes.push({ element, attr, value: element.getAttribute(attr) });
});
let lastStatus = "";

let orig = null;            // source Image or canvas (full resolution)
let workW = 0, workH = 0;
let srcData = null;         // ImageData of original at working size
let dispX = null, dispY = null;   // displacement field (work px)
let tone = null;            // signed brightness adjustment in displayed work coordinates
let outData = null;         // rendered ImageData

let mode = "pull";
let radius = 120;           // CSS px
let strength = 1;
let darkenStroke = false;
let maxWorkDim = 1024;
let zoom = 1;
const ZMIN = 1, ZMAX = 8;

let history = [];
let redoHistory = [];
const HISTORY_MAX = 15;
const HISTORY_BYTES_MAX = 128 * 1024 * 1024;

let dragging = false, lastX = 0, lastY = 0;
let hoverX = -1, hoverY = -1;
let hoverEye = -1;   // index into eyes under the cursor, or -1
let selectedFeatures = new Set();
let spaceDown = false;
let peekDown = false, panning = false, panX = 0, panY = 0;

const tick = () => new Promise(r => setTimeout(r, 0));

function translateStatus(msg) {
  if (language === "en") return msg;
  if (msg.startsWith("Rendering full resolution… ")) return msg.replace("Rendering full resolution… ", "Rendu en pleine résolution… ");
  if (msg.startsWith("Saved ")) return msg.replace(/^Saved (\d+×\d+) PNG\..*$/, "PNG $1 enregistré. La déformation est conservée à l’export.");
  if (msg.startsWith("Could not run the face detector: ")) return msg.replace("Could not run the face detector: ", "Impossible de lancer la détection : ").replace(" — check your connection and try again.", " — vérifiez votre connexion et réessayez.");
  return tr(msg);
}
function setStatus(msg) { lastStatus = msg || ""; statusEl.textContent = translateStatus(lastStatus); }

const selectionStatusEl = document.getElementById("selectionStatus");
/* Persistent line showing which eye is selected (or that none is). */
function updateSelectionStatus() {
  if (!selectionStatusEl) return;
  const sel = selectedEye >= 0 && selectedEye < eyes.length ? eyes[selectedEye] : null;
  selectionStatusEl.textContent = sel ? tr("Selected: ") + [...selectedFeatures].map(i => tr(eyes[i].name)).join(", ") : tr("No feature selected");
  selectionStatusEl.classList.toggle("on", !!sel);
  for (const id of ["featureScale", "featureAngle", "angleDial", "applyFeature"]) $(id).disabled = !sel;
  for (const button of $("modeSeg").querySelectorAll("button")) button.disabled = !!sel;
  const list = $("featureList");
  list.replaceChildren();
  eyes.forEach((feature, i) => {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedFeatures.has(i);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selectedFeatures.add(i); else selectedFeatures.delete(i);
      selectedEye = checkbox.checked ? i : (selectedFeatures.values().next().value ?? -1);
      updateSelectionStatus();
      drawBrush();
    });
    label.append(checkbox, document.createTextNode(tr(feature.name)));
    list.append(label);
  });
  $("brushPanel").hidden = eyes.length > 0;
  $("featurePanel").hidden = eyes.length === 0;
}

/* Reflects the eye-selection toggle state on the Detect eyes button. */
function syncDetectBtn() {
  const btn = $("btnDetectEyes");
  if (!btn) return;
  const active = eyes.length > 0 && !detecting;
  btn.classList.toggle("on", active);
  btn.textContent = tr(active ? "✕ Exit face mode" : (detecting ? "Detecting face…" : "👁 Detect face"));
  btn.title = tr(active ? "Click again to remove face feature outlines" : "Detect eyes, eyebrows, nose and mouth (requires network on first use)");
}

/* ---------- workspace ---------- */

function fitWorkspace() {
  if (!orig) return;
  const { w: ow, h: oh } = natSize();
  const s = Math.min(1, maxWorkDim / Math.max(ow, oh));
  const w = Math.max(1, Math.round(ow * s));
  const h = Math.max(1, Math.round(oh * s));
  if (w === workW && h === workH && srcData) return;

  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const cx = c.getContext("2d");
  cx.drawImage(orig, 0, 0, w, h);
  const oldW = workW, oldH = workH;
  const oldDX = dispX, oldDY = dispY, oldTone = tone, oldSrc = srcData;
  srcData = cx.getImageData(0, 0, w, h);
  workW = w; workH = h;
  dispX = new Float32Array(w * h);
  dispY = new Float32Array(w * h);
  tone = new Float32Array(w * h);
  outData = new ImageData(w, h);
  if (oldDX && oldW) resampleDisp(oldW, oldH, oldDX, oldDY, oldSrc, w, h, dispX, dispY);
  if (oldTone && oldW) resampleTone(oldTone, oldW, oldH, tone, w, h);

  view.width = w; view.height = h;
  overlay.width = w; overlay.height = h;
  octx.putImageData(srcData, 0, 0);
  dropzone.style.display = "none";
  frame.style.display = "block";
  applyZoom();
  requestFullRender();
}

function resampleTone(source, ow, oh, target, nw, nh) {
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    target[y * nw + x] = sampleField(source, ow, oh, (x + 0.5) * ow / nw - 0.5, (y + 0.5) * oh / nh - 0.5);
  }
}

// Carry displacement (and current pixels) across a quality change.
function resampleDisp(ow, oh, odx, ody, osrc, nw, nh, ndx, ndy) {
  for (let y = 0; y < nh; y++) {
    let fy = (y + 0.5) * oh / nh;
    if (fy < 0) fy = 0; else if (fy > oh - 1) fy = oh - 1;
    let yi = fy | 0; const fyy = fy - yi;
    if (yi > oh - 2) { yi = oh - 2; }
    const fyy2 = fy - yi;
    for (let x = 0; x < nw; x++) {
      let fx = (x + 0.5) * ow / nw;
      if (fx < 0) fx = 0; else if (fx > ow - 1) fx = ow - 1;
      let xi = fx | 0;
      if (xi > ow - 2) xi = ow - 2;
      const fxx = fx - xi;
      const j = yi * ow + xi;
      const w0 = (1 - fxx) * (1 - fyy2), w1 = fxx * (1 - fyy2),
            w2 = (1 - fxx) * fyy2, w3 = fxx * fyy2;
      const i = y * nw + x;
      ndx[i] = (odx[j]*w0 + odx[j+1]*w1 + odx[j+ow]*w2 + odx[j+ow+1]*w3) * (nw / ow);
      ndy[i] = (ody[j]*w0 + ody[j+1]*w1 + ody[j+ow]*w2 + ody[j+ow+1]*w3) * (nh / oh);
    }
  }
}

/* ---------- rendering ---------- */

function renderRegion(x0, y0, x1, y1) {
  if (!srcData) return;
  const W = workW, H = workH;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0);
  x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
  const s = srcData.data, o = outData.data;
  for (let y = y0; y <= y1; y++) {
    let i = (y * W + x0) * 4;
    for (let x = x0; x <= x1; x++, i += 4) {
      let sx = x - dispX[i >> 2];
      let sy = y - dispY[i >> 2];
      if (sx < 0) sx = 0; else if (sx > W - 1) sx = W - 1;
      if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
      let xi = sx | 0, yi = sy | 0;
      let fx = sx - xi, fy = sy - yi;
      if (xi > W - 2) { xi = W - 2; fx = 1; }
      if (yi > H - 2) { yi = H - 2; fy = 1; }
      const j = (yi * W + xi) * 4;
      const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
            w2 = (1 - fx) * fy, w3 = fx * fy;
      o[i]     = s[j]     * w0 + s[j+4]   * w1 + s[j+W*4]   * w2 + s[j+W*4+4] * w3;
      o[i+1]   = s[j+1]   * w0 + s[j+5]   * w1 + s[j+W*4+1] * w2 + s[j+W*4+5] * w3;
      o[i+2]   = s[j+2]   * w0 + s[j+6]   * w1 + s[j+W*4+2] * w2 + s[j+W*4+6] * w3;
      const brightness = tone[i >> 2] * 255;
      o[i] += brightness; o[i+1] += brightness; o[i+2] += brightness;
      o[i+3]   = s[j+3]   * w0 + s[j+7]   * w1 + s[j+W*4+3] * w2 + s[j+W*4+7] * w3;
    }
  }
  octx.putImageData(peekDown ? srcData : outData, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

function requestFullRender() { renderRegion(0, 0, workW - 1, workH - 1); }

/* ---------- distortion ---------- */

function applyDrag(x, y, dx, dy) {
  if (!selectedFeatures.size && mode === "density") {
    const distance = Math.hypot(dx, dy);
    const r = Math.max(4, radius * workW / Math.max(1, view.getBoundingClientRect().width));
    const steps = Math.max(1, Math.ceil(distance / Math.max(1, r * 0.2)));
    for (let i = 1; i <= steps; i++) paintTone(x - dx + dx * i / steps, y - dy + dy * i / steps, r);
    return;
  }
  const gestureAnchor = selectedEyeAnchor();
  if (selectedFeatures.size > 1 && gestureAnchor) {
    const primary = selectedEye;
    for (const i of selectedFeatures) {
      selectedEye = i;
      applyDragRegion(x, y, dx, dy, gestureAnchor);
    }
    selectedEye = primary;
  } else {
    applyDragRegion(x, y, dx, dy, gestureAnchor);
  }
}

function paintTone(cx, cy, r) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(workW - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(workH - 1, Math.ceil(cy + r));
  const amount = (darkenStroke ? -1 : 1) * strength * 0.008;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = Math.hypot(x - cx, y - cy) / r;
    if (t >= 1) continue;
    const i = y * workW + x;
    tone[i] = Math.max(-1, Math.min(1, tone[i] + amount * (1 - 3 * t * t + 2 * t * t * t)));
  }
  renderRegion(x0, y0, x1, y1);
}

function applyDragRegion(x, y, dx, dy, gestureAnchor) {
  const W = workW, H = workH;
  const rect = view.getBoundingClientRect();
  const r = Math.max(4, radius * W / Math.max(1, rect.width));

  // Selected-eye gestures are measured at the cursor and applied around the eye.
  const anchor = selectedEyeAnchor();
  const cx = anchor ? anchor.x : x;
  const cy = anchor ? anchor.y : y;
  const vx = x - (gestureAnchor ? gestureAnchor.x : cx), vy = y - (gestureAnchor ? gestureAnchor.y : cy);
  const denom = Math.max(Math.hypot(vx, vy), r * 0.1);
  const radial = (dx * vx + dy * vy) / denom;
  const angular = (vx * dy - vy * dx) / (denom * denom);

  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
  const r2 = r * r, invR = 1 / r;

  // Region mask: when an eye is selected, only distort pixels within ~2–3× the
  // eye's radius of its contour, fading outward from the contour. No selection → no mask.
  let maskPts = null, maskRange = 0;
  if (selectedEye >= 0 && selectedEye < eyes.length) {
    const pts = eyeWorkPts(eyes[selectedEye]);
    if (pts.length >= 3) {
      let mcx = 0, mcy = 0;
      for (const p of pts) { mcx += p.x; mcy += p.y; }
      mcx /= pts.length; mcy /= pts.length;
      let R = 0;
      for (const p of pts) R = Math.max(R, Math.hypot(p.x - mcx, p.y - mcy));
      if (R > 0) { maskPts = pts; maskRange = 2.5 * R; }
    }
  }
  const tmpPt = { x: 0, y: 0 };

  for (let py = y0; py <= y1; py++) {
    const ddy = py - cy, ddy2 = ddy * ddy;
    let idx = py * W + x0;
    for (let px = x0; px <= x1; px++, idx++) {
      const ddx = px - cx;
      const d2 = ddx * ddx + ddy2;
      if (d2 >= r2) continue;
      const t = Math.sqrt(d2) * invR;
      let s = 1 - 3 * t * t + 2 * t * t * t;   // 1 at center → 0 at edge
      if (maskPts) {
        tmpPt.x = px; tmpPt.y = py;
        let dmin = Infinity;
        for (let j = 0; j < maskPts.length; j++) {
          const dd = distToSeg(tmpPt, maskPts[j], maskPts[(j + 1) % maskPts.length]);
          if (dd < dmin) dmin = dd;
        }
        if (dmin >= maskRange) continue;   // outside the eye region — no distortion
        s *= 1 - dmin / maskRange;         // fade outward from the contour
        if (s <= 0) continue;
      }
      if (anchor) {
        // renderRegion samples at position minus displacement, so these signs
        // move the visible image in the same direction as the gesture.
        const gain = strength * s;
        dispX[idx] += (radial * ddx / r - angular * ddy) * gain;
        dispY[idx] += (radial * ddy / r + angular * ddx) * gain;
      } else if (mode === "swirl") {
        // Normal, cursor-centered swirl when no eye is selected.
        const ang = -2.5 * strength * (dx * ddy - dy * ddx) / r2 * s;
        dispX[idx] += -ddy * ang;
        dispY[idx] += ddx * ang;
      } else {
        const amt = s * strength * (mode === "pull" ? 1 : -1);
        dispX[idx] += dx * amt;
        dispY[idx] += dy * amt;
      }
    }
  }
  renderRegion(x0, y0, x1, y1);   // only the brush area changed
}

/* ---------- eye detection & outlines ---------- */

// Eye contour landmark indices (MediaPipe Face Landmarker, 478-point mesh).
const LEFT_EYE = [362, 385, 387, 263, 373, 380, 381, 382];
const RIGHT_EYE = [33, 160, 158, 133, 153, 144, 145, 163];
const LEFT_BROW = [276, 283, 282, 295, 285, 300, 293, 334, 296, 336];
const RIGHT_BROW = [46, 53, 52, 65, 55, 70, 63, 105, 66, 107];
const MOUTH = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const NOSE = [168, 6, 197, 195, 5, 4, 45, 220, 115, 48, 64, 98, 97, 2, 326, 327, 294, 278, 344, 440, 275];
let eyes = [];            // Selectable face regions: [{ name, pts }] in natural-image coords
let selectedEye = -1;     // index into eyes, or -1
let detecting = false;

function natSize() {
  return { w: (orig && (orig.naturalWidth || orig.width)) || 0, h: (orig && (orig.naturalHeight || orig.height)) || 0 };
}

// Convert stored natural-image coords to work px for drawing/hit-testing.
function eyeWorkPts(eye) {
  const { w, h } = natSize();
  if (!w || !h) return [];
  return eye.pts.map(p => ({ x: p.x / w * workW, y: p.y / h * workH }));
}

// Work-space centroid of the selected eye — the anchor for anchored brushing.
function selectedEyeAnchor() {
  if (selectedEye < 0 || selectedEye >= eyes.length) return null;
  const pts = eyeWorkPts(eyes[selectedEye]);
  if (pts.length < 3) return null;
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  return { x: cx / pts.length, y: cy / pts.length };
}

function drawEyes() {
  if (!eyes.length || !orig) return;
  const rect = view.getBoundingClientRect();
  const k = overlay.width / Math.max(1, rect.width);
  for (let i = 0; i < eyes.length; i++) {
    const pts = eyeWorkPts(eyes[i]);
    if (pts.length < 3) continue;
    const sel = selectedFeatures.has(i);
    const hov = !sel && i === hoverEye;
    bctx.beginPath();
    const n = pts.length;
    let mx = (pts[0].x + pts[n - 1].x) / 2, my = (pts[0].y + pts[n - 1].y) / 2;
    bctx.moveTo(mx, my);
    for (let j = 0; j < n; j++) {
      const p = pts[j], q = pts[(j + 1) % n];
      bctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    bctx.closePath();
    if (hov) {
      // Subtle hover highlight — dashed bright stroke + light fill, distinct from both states.
      bctx.save();
      bctx.setLineDash([5 * k, 4 * k]);
      bctx.fillStyle = "rgba(255,255,255,.10)";
      bctx.strokeStyle = "rgba(230,236,255,.95)";
      bctx.lineWidth = Math.max(1.25, 2 * k);
      bctx.fill();
      bctx.stroke();
      bctx.restore();
    } else {
      bctx.fillStyle = sel ? "rgba(91,140,255,.22)" : "rgba(91,140,255,.08)";
      bctx.strokeStyle = sel ? "#5b8cff" : "rgba(139,147,167,.9)";
      bctx.lineWidth = Math.max(1.25, (sel ? 3 : 2) * k);
      bctx.fill();
      bctx.stroke();
    }
    if (sel) {
      const cx = pts.reduce((s, p) => s + p.x, 0) / n;
      const cy = Math.min(...pts.map(p => p.y)) - 8 * k;
      bctx.font = `${Math.max(10, 12 * k)}px -apple-system, sans-serif`;
      bctx.textAlign = "center";
      bctx.fillStyle = "#5b8cff";
      bctx.fillText(tr(eyes[i].name) + tr(" — selected"), cx, Math.max(12 * k, cy));
    }
  }
}

function distToSeg(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  let t = len2 ? ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = p.x - (a.x + abx * t), dy = p.y - (a.y + aby * t);
  return Math.hypot(dx, dy);
}
function pointInPoly(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function hitEye(p) {
  const tol = Math.max(10, workW * 0.012);
  let best = -1, bestDist = Infinity;
  for (let i = 0; i < eyes.length; i++) {
    const pts = eyeWorkPts(eyes[i]);
    if (pts.length < 3) continue;
    const inside = pointInPoly(p, pts);
    let distance = Infinity;
    for (let j = 0; j < pts.length; j++) {
      distance = Math.min(distance, distToSeg(p, pts[j], pts[(j + 1) % pts.length]));
    }
    const score = inside ? -distance : distance;
    if ((inside || distance < tol) && score < bestDist) { best = i; bestDist = score; }
  }
  return best;
}

async function detectEyes() {
  if (!orig) { setStatus("Upload or load an image first."); return; }
  if (detecting) return;
  detecting = true;
  const btn = $("btnDetectEyes"); btn.disabled = true;
  syncDetectBtn();
  try {
    setStatus("Loading face detector…");
    const mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
    const vision = await mod.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
    setStatus("Loading face model…");
    const landmarker = await mod.FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" },
      runningMode: "IMAGE", numFaces: 1
    });
    setStatus("Detecting face…");
    const result = landmarker.detect(orig);
    if (!result || !result.faceLandmarks || !result.faceLandmarks.length) {
      eyes = []; selectedEye = -1; selectedFeatures.clear(); updateSelectionStatus(); drawBrush();
      setStatus("No face detected — try a clearer, front-facing portrait.");
      return;
    }
    const lm = result.faceLandmarks[0];
    const { w, h } = natSize();
    eyes = [
      { name: "Left eye", pts: LEFT_EYE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
      { name: "Right eye", pts: RIGHT_EYE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
      { name: "Left eyebrow", pts: LEFT_BROW.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
      { name: "Right eyebrow", pts: RIGHT_BROW.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
      { name: "Mouth", pts: MOUTH.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) },
      { name: "Nose", pts: NOSE.map(i => ({ x: lm[i].x * w, y: lm[i].y * h })) }
    ];
    selectedEye = -1; selectedFeatures.clear();
    updateSelectionStatus();
    drawBrush();
    setStatus("Detected eyes, eyebrows, nose and mouth — click a feature to select it (click again to deselect).");
  } catch (err) {
    console.error(err);
    setStatus("Could not run the face detector: " + (err && err.message ? err.message : String(err)) + " — check your connection and try again.");
  } finally {
    detecting = false; btn.disabled = false;
    syncDetectBtn();
  }
}
$("btnDetectEyes").addEventListener("click", () => {
  if (eyes.length && !detecting) {
    eyes = []; selectedEye = -1; selectedFeatures.clear();
    $("featureScale").value = 0; $("featureScaleVal").textContent = "0%";
    $("featureAngle").value = 0; updateAngleDial();
    updateSelectionStatus();
    drawBrush();
    setStatus("Face feature outlines removed.");
    return;
  }
  detectEyes();
});

/* ---------- brush overlay ---------- */

function drawBrush() {
  syncDetectBtn();
  bctx.clearRect(0, 0, overlay.width, overlay.height);
  drawEyes();
  if (!orig) return;
  const rect = view.getBoundingClientRect();
  const k = overlay.width / Math.max(1, rect.width);

  // The guide sits beyond the eye hit area, where a drag can start.
  const anchor = selectedEyeAnchor();
  if (anchor) {
    for (const i of selectedFeatures) {
      if (i === selectedEye) continue;
      const other = eyeWorkPts(eyes[i]);
      const otherCenter = { x: other.reduce((sum, p) => sum + p.x, 0) / other.length, y: other.reduce((sum, p) => sum + p.y, 0) / other.length };
      const otherRadius = Math.max(...other.map(p => Math.hypot(p.x - otherCenter.x, p.y - otherCenter.y))) + Math.max(10, workW * 0.012) + 10 * k;
      bctx.save(); bctx.setLineDash([4 * k, 5 * k]);
      bctx.beginPath(); bctx.arc(otherCenter.x, otherCenter.y, otherRadius, 0, Math.PI * 2);
      bctx.lineWidth = Math.max(1, 1.5 * k); bctx.strokeStyle = "rgba(255,209,102,.8)"; bctx.stroke(); bctx.restore();
    }
    const pts = eyeWorkPts(eyes[selectedEye]);
    const eyeRadius = Math.max(...pts.map(p => Math.hypot(p.x - anchor.x, p.y - anchor.y)));
    const guideRadius = eyeRadius + Math.max(10, workW * 0.012) + 10 * k;
    bctx.save();
    bctx.setLineDash([4 * k, 5 * k]);
    bctx.beginPath();
    bctx.arc(anchor.x, anchor.y, guideRadius, 0, Math.PI * 2);
    bctx.lineWidth = Math.max(1, 1.5 * k);
    bctx.strokeStyle = "rgba(255,209,102,.8)";
    bctx.stroke();
    bctx.restore();
    const arm = Math.max(7, 9 * k), gap = Math.max(3, 4 * k);
    bctx.beginPath();
    bctx.moveTo(anchor.x - arm, anchor.y); bctx.lineTo(anchor.x - gap, anchor.y);
    bctx.moveTo(anchor.x + gap, anchor.y); bctx.lineTo(anchor.x + arm, anchor.y);
    bctx.moveTo(anchor.x, anchor.y - arm); bctx.lineTo(anchor.x, anchor.y - gap);
    bctx.moveTo(anchor.x, anchor.y + gap); bctx.lineTo(anchor.x, anchor.y + arm);
    bctx.lineWidth = Math.max(1.5, 2 * k);
    bctx.strokeStyle = "#ffd166";
    bctx.stroke();
    bctx.beginPath();
    bctx.arc(anchor.x, anchor.y, Math.max(2, 3 * k), 0, Math.PI * 2);
    bctx.fillStyle = "#ffd166";
    bctx.fill();

    // Small dot at the cursor so its position is still visible while anchored.
    if (hoverX >= 0) {
      bctx.beginPath();
      bctx.arc(hoverX, hoverY, Math.max(2, 3 * k), 0, Math.PI * 2);
      bctx.fillStyle = "rgba(91,140,255,.9)";
      bctx.fill();
    }
    return;
  }

  if (hoverX < 0) return;
  bctx.beginPath();
  bctx.arc(hoverX, hoverY, Math.max(3, radius * k), 0, Math.PI * 2);
  bctx.lineWidth = Math.max(1, 1.5 * k);
  bctx.strokeStyle = "rgba(91,140,255,.95)";
  bctx.stroke();
  bctx.fillStyle = "rgba(91,140,255,.07)";
  bctx.fill();
}

/* Resizes the on-screen image to fit the stage × zoom. Pointer math is
   rect-based (toWork/applyDrag/drawBrush), so no other code changes. */
function applyZoom(z) {
  if (z !== undefined) zoom = z;
  zoom = Math.max(ZMIN, Math.min(ZMAX, zoom));
  if (Math.abs(zoom - 1) < 0.02) zoom = 1;
  const zv = $("zoomVal"); if (zv) zv.textContent = Math.round(zoom * 100) + "%";
  if (!orig) return;
  const availW = Math.max(80, stage.clientWidth - 44);
  const availH = Math.max(80, stage.clientHeight - 44);
  const s = Math.min(1, availW / view.width, availH / view.height) * zoom;
  const w = Math.max(1, Math.round(view.width * s));
  const h = Math.max(1, Math.round(view.height * s));
  view.style.width = overlay.style.width = w + "px";
  view.style.height = overlay.style.height = h + "px";
  drawBrush();
}

function toWork(e) {
  const rect = overlay.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / Math.max(1, rect.width) * workW,
    y: (e.clientY - rect.top) / Math.max(1, rect.height) * workH
  };
}

overlay.addEventListener("pointerdown", e => {
  if (!orig) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  stage.focus({ preventScroll: true });
  if (spaceDown) {
    e.preventDefault();
    overlay.setPointerCapture(e.pointerId);
    panning = true; panX = e.clientX; panY = e.clientY;
    overlay.style.cursor = "grabbing";
    return;
  }
  const p = toWork(e);
  const hit = hitEye(p);
  if (hit >= 0) {
    if (e.shiftKey) {
      if (selectedFeatures.has(hit)) selectedFeatures.delete(hit);
      else selectedFeatures.add(hit);
      selectedEye = selectedFeatures.has(hit) ? hit : (selectedFeatures.values().next().value ?? -1);
    } else {
      const deselect = selectedFeatures.size === 1 && selectedFeatures.has(hit);
      selectedFeatures.clear();
      selectedEye = deselect ? -1 : hit;
      if (!deselect) selectedFeatures.add(hit);
    }
    updateSelectionStatus();
    drawBrush();
    setStatus(selectedEye >= 0
      ? "Drag outward to expand, inward to contract, or around the feature to rotate. Shift-click to add or remove features."
      : "Selection cleared.");
    e.preventDefault();
    return;
  }
  if (eyes.length && !selectedFeatures.size) {
    setStatus("Select a face feature first.");
    return;
  }
  e.preventDefault();
  if (selectedFeatures.size > 1) {
    let closest = Infinity;
    for (const i of selectedFeatures) {
      const pts = eyeWorkPts(eyes[i]);
      const cx = pts.reduce((sum, point) => sum + point.x, 0) / pts.length;
      const cy = pts.reduce((sum, point) => sum + point.y, 0) / pts.length;
      const distance = Math.hypot(p.x - cx, p.y - cy);
      if (distance < closest) { closest = distance; selectedEye = i; }
    }
  }
  overlay.setPointerCapture(e.pointerId);
  pushHistory();
  dragging = true; lastX = p.x; lastY = p.y;
  darkenStroke = e.shiftKey;
  if (mode === "density" && !selectedFeatures.size) applyDrag(p.x, p.y, 0, 0);
});
overlay.addEventListener("pointermove", e => {
  if (!orig) return;
  if (panning) {
    stage.scrollLeft -= e.clientX - panX;
    stage.scrollTop -= e.clientY - panY;
    panX = e.clientX; panY = e.clientY;
    return;
  }
  const p = toWork(e);
  hoverX = p.x; hoverY = p.y;
  hoverEye = hitEye(p);
  overlay.style.cursor = spaceDown ? "grab" : (hoverEye >= 0 ? "pointer" : "");
  if (dragging) {
    darkenStroke = e.shiftKey;
    let dx = p.x - lastX, dy = p.y - lastY;
    const cap = 60;
    dx = Math.max(-cap, Math.min(cap, dx));
    dy = Math.max(-cap, Math.min(cap, dy));
    lastX = p.x; lastY = p.y;
    applyDrag(p.x, p.y, dx, dy);
  }
  drawBrush();
});
const endDrag = () => { dragging = false; panning = false; overlay.style.cursor = spaceDown ? "grab" : ""; };
overlay.addEventListener("pointerup", endDrag);
overlay.addEventListener("pointercancel", endDrag);
overlay.addEventListener("pointerleave", () => { hoverX = -1; hoverEye = -1; overlay.style.cursor = ""; drawBrush(); });
window.addEventListener("resize", () => applyZoom());
stage.addEventListener("wheel", e => {
  if (!orig) return;
  e.preventDefault();
  const nz = Math.max(ZMIN, Math.min(ZMAX, zoom * Math.exp(-e.deltaY * 0.0022)));
  const r = overlay.getBoundingClientRect();
  const k = nz / zoom;
  applyZoom(nz);
  stage.scrollLeft += (e.clientX - r.left) * (1 - k);   // keep point under cursor fixed
  stage.scrollTop  += (e.clientY - r.top)  * (1 - k);
}, { passive: false });

/* ---------- history / reset ---------- */

function pushHistory() {
  if (!dispX) return;
  redoHistory = [];
  saveState(history);
}
function saveState(stack) {
  stack.push({ x: dispX.slice(), y: dispY.slice(), tone: tone.slice(), w: workW, h: workH });
  let bytes = stack.reduce((sum, item) => sum + item.x.byteLength + item.y.byteLength + item.tone.byteLength, 0);
  while (stack.length > 1 && (stack.length > HISTORY_MAX || bytes > HISTORY_BYTES_MAX)) {
    const oldest = stack.shift();
    bytes -= oldest.x.byteLength + oldest.y.byteLength + oldest.tone.byteLength;
  }
}
function restoreState(h) {
  if (h.w === workW && h.h === workH) {
    dispX.set(h.x); dispY.set(h.y); tone.set(h.tone);
  } else {
    resampleDisp(h.w, h.h, h.x, h.y, null, workW, workH, dispX, dispY);
    resampleTone(h.tone, h.w, h.h, tone, workW, workH);
  }
  requestFullRender();
}
function undo() {
  const h = history.pop();
  if (!h) { setStatus("Nothing to undo."); return; }
  saveState(redoHistory);
  restoreState(h);
  setStatus("Undone.");
}
function redo() {
  const h = redoHistory.pop();
  if (!h) { setStatus("Nothing to redo."); return; }
  saveState(history);
  restoreState(h);
  setStatus("Redone.");
}
function reset() {
  if (!dispX) return;
  pushHistory();
  dispX.fill(0); dispY.fill(0); tone.fill(0);
  requestFullRender();
  setStatus("Reset to original.");
}

/* ---------- input: upload / paste / drop / demo ---------- */

function setOriginal(source) {
  orig = source;
  // A new image must rebuild the workspace even when its dimensions match.
  workW = 0; workH = 0;
  srcData = null; dispX = null; dispY = null; tone = null; outData = null;
  eyes = []; selectedEye = -1; selectedFeatures.clear(); hoverEye = -1; overlay.style.cursor = "";
  updateSelectionStatus();
  history = [];
  redoHistory = [];
  zoom = 1;
  syncDetectBtn();
  fitWorkspace();
}

function loadFile(file) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    setStatus("Please choose an image file (PNG, JPG, WEBP, …)");
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    setOriginal(img);
    setStatus("Loaded. Drag to distort; hold Space to pan or P to peek at the original.");
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus("Could not read that image. Browsers support PNG / JPG / WebP — try re-saving as PNG.");
  };
  img.src = url;
}

$("btnUpload").addEventListener("click", () => $("fileInput").click());
$("fileInput").addEventListener("change", e => {
  if (e.target.files[0]) loadFile(e.target.files[0]);
  e.target.value = "";
});

document.addEventListener("dragover", e => { e.preventDefault(); dropzone.classList.add("over"); });
document.addEventListener("dragleave", e => { if (!e.relatedTarget) dropzone.classList.remove("over"); });
document.addEventListener("drop", e => {
  e.preventDefault(); dropzone.classList.remove("over");
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFile(f);
});

window.addEventListener("paste", e => {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const it of items) {
    if (it.type && it.type.startsWith("image/")) {
      const f = it.getAsFile();
      if (f) { loadFile(f); break; }
    }
  }
});

function loadGeneratedDemo() {
  const c = document.createElement("canvas");
  c.width = 880; c.height = 1100;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 1100);
  g.addColorStop(0, "#7fa8c9"); g.addColorStop(1, "#d9c3a0");
  x.fillStyle = g; x.fillRect(0, 0, 880, 1100);
  // soft blobs so distortion is visible
  for (let i = 0; i < 24; i++) {
    x.fillStyle = "rgba(255,255,255," + (0.02 + Math.random() * 0.05) + ")";
    x.beginPath();
    x.ellipse(Math.random() * 880, Math.random() * 1100, 40 + Math.random() * 120, 30 + Math.random() * 90, Math.random() * 3, 0, 7);
    x.fill();
  }
  x.fillStyle = "#e6b28c"; x.fillRect(392, 700, 96, 150);                 // neck
  x.fillStyle = "#3f5885";                                                    // shirt
  x.beginPath(); x.moveTo(130, 1100); x.quadraticCurveTo(150, 830, 440, 808);
  x.quadraticCurveTo(730, 830, 750, 1100); x.closePath(); x.fill();
  x.fillStyle = "#e6b28c"; x.beginPath(); x.ellipse(440, 560, 208, 262, 0, 0, 7); x.fill(); // face
  x.fillStyle = "#5a3d2b";                                                    // hair
  x.beginPath(); x.ellipse(440, 430, 224, 190, 0, Math.PI, 0); x.fill();
  x.fillRect(216, 430, 40, 180); x.fillRect(624, 430, 40, 180);
  x.fillStyle = "#2d2620";                                                    // eyes
  x.beginPath(); x.ellipse(360, 545, 26, 30, 0, 0, 7); x.ellipse(520, 545, 26, 30, 0, 0, 7); x.fill();
  x.fillStyle = "#fff";
  x.beginPath(); x.ellipse(368, 535, 8, 8, 0, 0, 7); x.ellipse(528, 535, 8, 8, 0, 0, 7); x.fill();
  x.fillStyle = "#5a3d2b"; x.lineWidth = 10; x.lineCap = "round";            // brows
  x.beginPath(); x.moveTo(322, 492); x.quadraticCurveTo(360, 478, 398, 492); x.stroke();
  x.beginPath(); x.moveTo(482, 492); x.quadraticCurveTo(520, 478, 558, 492); x.stroke();
  x.fillStyle = "#c9825e"; x.beginPath(); x.ellipse(440, 630, 14, 20, 0, 0, 7); x.fill(); // nose
  x.strokeStyle = "#a4553c"; x.lineWidth = 9;                                 // smile
  x.beginPath(); x.arc(440, 660, 88, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke();
  x.fillStyle = "rgba(214,106,90,.35)";                                       // cheeks
  x.beginPath(); x.ellipse(318, 630, 34, 20, 0, 0, 7); x.ellipse(562, 630, 34, 20, 0, 0, 7); x.fill();
  setOriginal(c);
  setStatus("Demo loaded. Drag to distort; hold Space to pan or P to peek at the original.");
}

$("btnDemo").addEventListener("click", () => {
  if (!window.localDemoImage) { loadGeneratedDemo(); return; }
  const image = new Image();
  image.onload = () => {
    try {
      setOriginal(image);
      setStatus("Demo loaded. Drag to distort; hold Space to pan or P to peek at the original.");
    } catch (error) {
      console.error("Could not load local demo image:", error);
      loadGeneratedDemo();
    }
  };
  image.onerror = loadGeneratedDemo;
  image.src = window.localDemoImage;
});

/* ---------- controls ---------- */

$("language").addEventListener("change", e => {
  language = e.target.value;
  document.documentElement.lang = language;
  document.title = tr("🖱️ Portrait Distortion Editor").replace("🖱️ ", "");
  for (const { node, value } of translatedNodes) {
    const trimmed = value.trim();
    node.nodeValue = window.editorMessages[language][value] || value.replace(trimmed, tr(trimmed));
  }
  for (const { element, attr, value } of translatedAttributes) element.setAttribute(attr, tr(value));
  setStatus(lastStatus);
  updateSelectionStatus();
  drawBrush();
});

$("featureScale").addEventListener("input", e => { $("featureScaleVal").textContent = e.target.value + "%"; });
function updateAngleDial() {
  const angle = Math.max(-180, Math.min(180, Number($("featureAngle").value) || 0));
  $("angleDial").style.setProperty("--angle", angle + "deg");
}
$("featureAngle").addEventListener("input", updateAngleDial);
function setAngleFromPointer(e) {
  const rect = $("angleDial").getBoundingClientRect();
  const x = e.clientX - (rect.left + rect.width / 2);
  const y = e.clientY - (rect.top + rect.height / 2);
  if (Math.hypot(x, y) < 3) return;
  $("featureAngle").value = Math.round(Math.atan2(x, -y) * 180 / Math.PI);
  updateAngleDial();
}
$("angleDial").addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  setAngleFromPointer(e);
});
$("angleDial").addEventListener("pointermove", e => {
  if (e.currentTarget.hasPointerCapture(e.pointerId)) setAngleFromPointer(e);
});
$("applyFeature").addEventListener("click", () => {
  if (!selectedFeatures.size) return;
  const scale = Number($("featureScale").value) / 100;
  const degrees = Math.max(-180, Math.min(180, Number($("featureAngle").value) || 0));
  if (!scale && !degrees) return;
  pushHistory();
  const primary = selectedEye;
  const r = Math.max(4, radius * workW / Math.max(1, view.getBoundingClientRect().width));
  for (const i of selectedFeatures) {
    selectedEye = i;
    const center = selectedEyeAnchor();
    if (center) applyDragRegion(center.x + r, center.y, scale * r / strength, degrees * Math.PI / 180 * r / strength, center);
  }
  selectedEye = primary;
  drawBrush();
  setStatus("Feature adjustment applied. Undo to revert.");
});

$("modeSeg").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  mode = b.dataset.mode;
  for (const btn of $("modeSeg").children) btn.classList.toggle("on", btn === b);
});
$("radius").addEventListener("input", e => {
  radius = +e.target.value;
  $("radiusVal").textContent = radius;
  drawBrush();
});
$("strength").addEventListener("input", e => {
  strength = +e.target.value;
  $("strengthVal").textContent = strength.toFixed(2).replace(/0$/, "");
});
$("quality").addEventListener("change", e => {
  if (!orig) return;
  maxWorkDim = +e.target.value;
  fitWorkspace();
  setStatus("Quality changed — distortion preserved.");
});
$("zoomSeg").addEventListener("click", e => {
  const b = e.target.closest("button[data-z]");
  if (!b || !orig) return;
  if (b.dataset.z === "in") applyZoom(zoom * 1.25);
  else if (b.dataset.z === "out") applyZoom(zoom / 1.25);
  else applyZoom(1);
});
$("btnUndo").addEventListener("click", undo);
$("btnRedo").addEventListener("click", redo);
$("btnReset").addEventListener("click", reset);

window.addEventListener("keydown", e => {
  const focusedControl = e.target.closest("button, select, input, textarea, [contenteditable]:not([contenteditable='false'])");
  if (e.key === "Escape") {
    selectedEye = -1; selectedFeatures.clear();
    updateSelectionStatus();
    drawBrush();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault(); if (e.shiftKey) redo(); else undo(); return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
    e.preventDefault(); redo(); return;
  }
  if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+" || e.key === "-")) {
    e.preventDefault(); applyZoom(zoom * (e.key === "-" ? 1 / 1.25 : 1.25)); return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "0") { e.preventDefault(); applyZoom(1); return; }
  if (!focusedControl && orig && e.code === "Space") {
    e.preventDefault();
    spaceDown = true;
    if (!dragging) overlay.style.cursor = "grab";
    return;
  }
  if (!focusedControl && orig && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.startsWith("Arrow")) {
    if (spaceDown) {
      const step = 40;
      if (e.key === "ArrowLeft") stage.scrollLeft -= step;
      else if (e.key === "ArrowRight") stage.scrollLeft += step;
      else if (e.key === "ArrowUp") stage.scrollTop -= step;
      else if (e.key === "ArrowDown") stage.scrollTop += step;
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      applyZoom(zoom * (e.key === "ArrowUp" ? 1.25 : 1 / 1.25));
    } else return;
    e.preventDefault();
    return;
  }
  if (!focusedControl && e.code === "KeyP" && orig && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    peekDown = true;
    octx.putImageData(srcData, 0, 0);
  }
});
window.addEventListener("keyup", e => {
  if (e.code === "Space" && spaceDown) {
    spaceDown = false;
    if (!panning) overlay.style.cursor = "";
  }
  if (e.code === "KeyP" && peekDown) {
    peekDown = false;
    requestFullRender();
  }
});
window.addEventListener("blur", () => {
  spaceDown = false; panning = false; dragging = false; overlay.style.cursor = "";
  if (peekDown) { peekDown = false; requestFullRender(); }
});

/* ---------- export ---------- */

function sampleField(f, W, H, x, y) {
  if (W === 1 && H === 1) return f[0];
  if (W === 1) {
    const y0 = Math.max(0, Math.min(H - 1, y));
    const i = Math.floor(y0), next = Math.min(H - 1, i + 1);
    return f[i] * (1 - (y0 - i)) + f[next] * (y0 - i);
  }
  if (H === 1) {
    const x0 = Math.max(0, Math.min(W - 1, x));
    const i = Math.floor(x0), next = Math.min(W - 1, i + 1);
    return f[i] * (1 - (x0 - i)) + f[next] * (x0 - i);
  }
  if (x < 0) x = 0; else if (x > W - 1) x = W - 1;
  if (y < 0) y = 0; else if (y > H - 1) y = H - 1;
  let xi = x | 0, yi = y | 0;
  let fx = x - xi, fy = y - yi;
  if (xi > W - 2) { xi = W - 2; fx = 1; }
  if (yi > H - 2) { yi = H - 2; fy = 1; }
  const j = yi * W + xi;
  const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
        w2 = (1 - fx) * fy, w3 = fx * fy;
  return f[j] * w0 + f[j + 1] * w1 + f[j + W] * w2 + f[j + W + 1] * w3;
}

$("btnDownload").addEventListener("click", async () => {
  if (!orig) return;
  const btn = $("btnDownload");
  btn.disabled = true;
  try {
    const { w: ow, h: oh } = natSize();
    const maxDim = 4096;
    const s = Math.min(1, maxDim / Math.max(ow, oh));
    const W = Math.max(1, Math.round(ow * s)), H = Math.max(1, Math.round(oh * s));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const cx = c.getContext("2d");
    cx.drawImage(orig, 0, 0, W, H);
    await tick();
    const src = cx.getImageData(0, 0, W, H).data;
    const out = new ImageData(W, H);
    const od = out.data;
    const kx = workW / W, ky = workH / H;
    const chunk = 96;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const wx = (x + 0.5) * kx, wy = (y + 0.5) * ky;
        const dX = sampleField(dispX, workW, workH, wx, wy);
        const dY = sampleField(dispY, workW, workH, wx, wy);
        let sx = x - dX / kx, sy = y - dY / ky;
        if (sx < 0) sx = 0; else if (sx > W - 1) sx = W - 1;
        if (sy < 0) sy = 0; else if (sy > H - 1) sy = H - 1;
        let xi = sx | 0, yi = sy | 0;
        let fx = sx - xi, fy = sy - yi;
        if (xi > W - 2) { xi = W - 2; fx = 1; }
        if (yi > H - 2) { yi = H - 2; fy = 1; }
        const j = (yi * W + xi) * 4;
        const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy),
              w2 = (1 - fx) * fy, w3 = fx * fy;
        od[i]   = src[j]     * w0 + src[j+4]    * w1 + src[j+W*4]    * w2 + src[j+W*4+4] * w3;
        od[i+1] = src[j+1]   * w0 + src[j+5]    * w1 + src[j+W*4+1]  * w2 + src[j+W*4+5] * w3;
        od[i+2] = src[j+2]   * w0 + src[j+6]    * w1 + src[j+W*4+2]  * w2 + src[j+W*4+6] * w3;
        const brightness = sampleField(tone, workW, workH, wx - 0.5, wy - 0.5) * 255;
        od[i] += brightness; od[i+1] += brightness; od[i+2] += brightness;
        od[i+3] = src[j+3]   * w0 + src[j+7]    * w1 + src[j+W*4+3]  * w2 + src[j+W*4+7] * w3;
      }
      if ((y % chunk) === 0) {
        setStatus("Rendering full resolution… " + Math.round((y / H) * 100) + "%");
        await tick();
      }
    }
    cx.putImageData(out, 0, 0);
    const a = document.createElement("a");
    a.download = "distorted-portrait-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".png";
    a.href = c.toDataURL("image/png");
    a.click();
    setStatus("Saved " + W + "×" + H + " PNG. Tip: distortions stay relative, so export from your favorite quality.");
  } finally {
    btn.disabled = false;
  }
});

})();
