# Photo Distortion Editor — Spec / Map for Agents

The optional `local-demo-private.png` and its data-URL wrapper `local-demo-private.js` are private, local-only demo assets and must never be committed or pushed. `.gitignore` excludes both. The wrapper allows pixel access when the page is opened from disk. If absent, Try demo falls back to the generated portrait.

Purpose of this file: help a future session navigate the project without reading all ~800 lines upfront. This is a map of the existing implementation, not a substitute for reading the relevant code or for the user's current requirements. Verify relevant details in the code; line numbers drift, so search for function names. After a behavior or architecture change, update the affected sections to reflect the final implementation. Run relevant checks and report any browser checks not performed.

For JavaScript work, also read `JAVASCRIPT_GUIDELINES.md` in this directory and apply the relevant guidance. The user's current instructions take precedence over both files.

## What this is
A single-page "photo distortion editor": load (or generate) a portrait, drag on it to pull/push/swirl the image around a brush, optionally anchor gestures to an eye, eyebrow, or mouth contour detected via MediaPipe Face Landmarker, then export a PNG capped at 4096 pixels on its longest side. Dark UI, no build step — plain HTML/CSS/JS opened directly in a browser.

## File inventory (workspace root)
| File | Role | Size |
|---|---|---|
| `photo-distortion-editor.html` | Main app markup: scrollable left control sidebar, stage/dropzone/frame with `#view` + `#overlay` canvases, status and shortcut help | — |
| `photo-distortion-editor.css` | Dark UI styles for the sidebar/canvas layout, controls, and dropzone | — |
| `photo-distortion-editor.js` | **All logic** — one IIFE + `"use strict"`, ~800 lines | 798 lines |
| `distortion.html` / `distortion.css` | Legacy standalone "Image Distortion Mesh (4×4)" demo — **not** the main app; do not confuse or edit unless asked | html is one long line (0 newlines), css 22 lines |
| `prompt-1/2/3-*.md` | Task specs for already-implemented features (region mask, eye-anchored brush, selection UX polish). **Stale context**: they describe a single self-contained HTML file; the code is actually split across .html/.css/.js. Do not treat them as current docs. | — |

## Main app architecture (`photo-distortion-editor.js`, IIFE)
DOM refs: `#view` = rendered image canvas; `#overlay` = brush/eye outlines. State: `orig` (source image or canvas), `srcData` (original pixels at working size), workW/workH, dispX/dispY Float32Array displacement fields in **work px**, mode (pull/push/swirl), radius 120 CSS px, strength 1, maxWorkDim 1024 (quality select 512–4096), zoom 1 (ZMIN=1, ZMAX=8).

Layout: `.editor-layout` is a full-height two-column shell. The left `.sidebar` holds every control in Image, Brush, View & quality, and History & export groups, plus status and shortcut help; it scrolls independently when needed. `#stage` is the flexible right canvas pane and scrolls for zoomed content. It has `min-width: 0`, so it consumes all remaining space. On narrow viewports the sidebar stays available (220px minimum); the canvas pane shrinks to the remaining width instead of hiding controls.

The language selector switches between English (initial default) and French. Translations live in `messages-en.js` and `messages-fr.js`, loaded before the editor script so the app also works when opened directly from disk. Dynamic status messages, feature labels, canvas labels and accessible names update with the selection.

Pipeline: `fitWorkspace()` scales orig to working size and rebuilds fields (preserves displacement via `resampleDisp` on quality change) → `applyDrag(x,y,dx,dy)` computes brush radius from CSS px × workW/rect.width and smoothstep falloff. With an eye selected, cursor movement is decomposed relative to its centroid into radial expansion/contraction and rotation, independent of mode, with a contour-based region mask. Otherwise the selected mode uses the cursor-centered brush. `renderRegion()` bilinear-samples srcData and puts it into view (raw srcData while P peeks original).

### Section map (approx. line numbers — grep for names)
| Lines | What |
|---|---|
| 1–60 | DOM refs, state, constants (ZMIN/ZMAX=1/8, HISTORY_MAX=15, HISTORY_BYTES_MAX=128MB), `setStatus`, selection status line, `syncDetectBtn` |
| ~61–115 | `fitWorkspace()` + `resampleDisp()` — working-size scaling & displacement resampling on quality change |
| ~117–148 | `renderRegion(x0,y0,x1,y1)` + `requestFullRender()` — bilinear sample → putImageData; P peeks original |
| ~150–229 | `applyDrag(x,y,dx,dy)` — brush math, falloff, eye anchoring, region mask |
| ~231–382 | Eye detection: LEFT_EYE/RIGHT_EYE landmark indices (MediaPipe 478-pt mesh), natural→work coords via `eyeWorkPts()`, selection toggle by clicking near an eye (`hitEye`, tol = max(10, workW*0.012)), Esc clears; MediaPipe Face Landmarker loaded from CDN (@mediapipe/tasks-vision@0.10.14, model from storage.googleapis.com — **network required**) |
| ~384–465 | `drawBrush()` overlay rendering + `applyZoom(z)` + `toWork(e)` rect-based pointer math (zoom keeps cursor point fixed; no other code changes needed for zoom) |
| ~467–520 | Pointer handlers on #overlay: drag start/move/end, hover highlight + pointer cursor, wheel zoom, resize |
| ~522–565 | History: `pushHistory()` / saveState / restoreState (resamples if size changed) / undo / redo / reset; stacks of {x,y,w,h} slices |
| ~567–663 | Input: upload button → fileInput; document dragover/drop; paste of clipboard images; demo button draws synthetic portrait canvas (880×1100) |
| ~665–740 | Controls: modeSeg, radius/strength sliders with live labels, quality change preserves displacement, zoom seg buttons, undo/redo/reset, keyboard shortcuts |
| ~742–798 | Export: full-res render capped at 4096px; samples work-space displacement via `sampleField` bilinear + resamples src pixels; chunked (96 rows) with progress status; downloads PNG named `distorted-portrait-<timestamp>.png` |

## Key invariants & conventions
- **Two coordinate systems**: natural image coords (MediaPipe landmarks, stored eyes) vs work px (displacement fields, srcData). Convert at draw/hit time via `eyeWorkPts()`; never mix them directly.
- Displacement semantics: dispX/dispY are per-pixel offsets in **work px** applied to bilinear sampling — not absolute positions.
- History slices {x,y,w,h} refer to work-space regions; restore resamples if working size changed (quality change).
- Brush radius is specified in CSS px and converted via `workW / rect.width` at drag time — keep this conversion consistent everywhere.
- Density is a separate brush mode: painting lightens the image, and holding Shift darkens it. The shared Strength slider controls the amount per brush stamp. A signed work-resolution brightness field is applied after displacement, included in undo/redo, reset, quality resampling, original peek, and full-resolution PNG export. Brightness is tied to displayed image coordinates rather than moving with later distortions.
- Face feature selection (eyes, eyebrows and mouth) uses the work-space centroid as the gesture origin: outward/inward drags expand/contract and tangential drags rotate; diagonal motion combines them. The existing `eyes`/`selectedEye` names now hold any of these regions. Hit testing prefers the closest contour, with interior hits taking priority. Mode buttons apply only when no feature is selected. Cursor distance is guarded near the center, and the region mask fades from the contour via `distToSeg`. A dashed guide beyond the feature hit area indicates where a drag can start; it is not the brush radius. The feature outline and center marker remain visible.
- Shift-click toggles any face feature in the selection. Gestures are measured relative to the selected feature closest to the drag start and applied to each selected feature's own center and mask. Normal clicks select one feature; Escape clears selection. One drag remains one undo step.
- Nose landmarks are selectable alongside the other features. Successful face detection opens a separate face panel in place of the brush panel; exiting face mode restores the brush panel and resets the face adjustment values. Checkboxes and canvas clicks both control feature selection. The face controls apply a relative expansion/contraction and rotation to every selected region as one undoable adjustment; their values remain after applying, and applying again adds another adjustment. The rotation angle can be entered numerically or set by dragging the clock hand.
- Zoom is rect-based pointer math only — do not add zoom handling elsewhere.
- Hold Space and drag to pan the stage, or use Space with arrow keys to scroll; Up/Down without Space zoom. Hold P to peek at the original. Keyboard navigation leaves focused controls' arrow and Space behavior intact.
- History cap: 15 entries / 128MB, push on drag start and reset; redo stack cleared on new action.
- Export renders at up to 4096px using `sampleField` bilinear interpolation of the work-space field — keep export math consistent with the interactive path.

## How to verify changes
1. Syntax: `node --check photo-distortion-editor.js` (the JS is a standalone file now, so this works directly — no extraction needed).
2. Behavior: open `photo-distortion-editor.html` in a browser; load/demo image → drag to distort → check eye detection (needs network for MediaPipe CDN + model) → undo/redo → export PNG.
3. Do **not** trust the prompt-*.md files as current docs — they describe an older single-file layout and are stale.

## Rules of engagement
- Edit `photo-distortion-editor.{html,css,js}` as needed and update this spec when relevant; leave legacy `distortion.*` alone unless asked.
- Keep the IIFE + "use strict" structure; keep everything in one JS file (no build step).
- When changing behavior, update this SPEC.md's section map/invariants if they drift.
