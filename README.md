# Modular Image Editor

A reusable browser-based image-editor shell, currently bundled with a Retouch module for distortion brushes, clone stamping, and editable facial masks. Refine detected outlines with Bézier controls, combine mask shapes, and exchange editable masks with Photoshop through PSD files.

The interface is available in **English and French**. No build step or application server is required.

## Live webcam filters

The webcam controls are at the top of both editor sidebars, above the module selector. Choose **Start camera** and allow camera access. **Export webcam image** saves the currently displayed filtered frame as a PNG while the camera keeps running; it also works on the last frozen frame.

In `beauty-editor.html`, the natural Beauty preset is applied automatically; adjust the skin, eye, and smile sliders while the camera runs. A single face is detected again for every processed frame, and the filter clears its regions when no face is visible.

In `photo-distortion-editor.html`, paint with Pull, Push, Swirl, Density, or Clone stamp while the webcam runs. Displacement, density, and cloned pixels persist across incoming frames, with undo and redo. **Follow face** (the default) anchors edits to the eye line and moves, scales, and rotates them with the detected face. The live effect disappears when no face is detected; painting resumes when a face returns. **Fixed layer** keeps edits at canvas positions. Switching between these modes preserves the current placement. Freeze the camera before detecting face features or editing masks.

While the camera is live, module links switch between cached Retouch and Beauty panels without navigating away or requesting the camera again. Both modules share one camera and one detector. Their settings and histories remain available, and the live preview combines Retouch followed by Beauty. Cached module panels inherit the owning page’s origin, so this handoff also works when opening the HTML file directly. Closing or reloading the owning tab ends the live session.

Use **Stop camera / freeze frame** to release the camera and keep the last frame for editing or PNG/PSD export. Opening another image or leaving the owning page also stops the camera. Live module switches keep it running. Spot refinement is available after stopping. This mode provides a live preview and still-frame export; it does not record video or create a virtual camera for other apps.

Tracking uses a single face and a two-dimensional eye-line transform; it does not reconstruct depth or compensate for large profile turns, expressions, or a different person entering the frame. Clone stamps carry painted pixels with the face, rather than sampling a new texture on every video frame.

Camera frames are processed locally, without microphone access. First use downloads the existing MediaPipe detector and face model. Camera access needs a supported browser and a secure context; serve the editor from `localhost` during development or use HTTPS. Preview frames are limited to 480 pixels on the longest edge, with frames processed sequentially to avoid overlapping work. Frame rate depends on the device and selected filters.

## Quick start

1. Open **`photo-distortion-editor.html`** in a modern desktop browser.
2. Choose **Open**, drop a photo onto the canvas, or paste an image. **Try demo** loads a generated portrait.
3. Drag on the image to use the distortion brush, or choose **Detect face** to work on individual facial features.
4. Use **Save PSD** to keep your editable work, or download a PNG for sharing.

If your browser restricts loading resources from local files, serve the repository locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open [the editor on localhost](http://127.0.0.1:8000/photo-distortion-editor.html).

**Face detection requires an internet connection** to download MediaPipe code, WebAssembly files, and the face model. The editor's CSS, JavaScript, and PSD library are included in the repository. Loading an existing project or editing saved masks does not require running the detector again.

## Beauty module

Open **`beauty-editor.html`**, or choose **Beauty** above the Retouch controls. Module links automatically save the current document as a PSD in local browser storage and load its flattened result as the next module’s working image. No download or manual reopen is needed. Prior effects become pixels, so a Beauty pass does not rerun on every Retouch brush movement. The original remains in the PSD backup.

Choose **Apply natural beauty** to analyze one face and apply a conservative preset automatically. **Analyze face** detects regions without changing your current strengths. The model downloads on first use; analysis runs in the browser. A clear, front-facing portrait works best. Once saved, detected landmarks and adjustments reopen without downloading or running the detector again.

Adjust independent sliders for **skin smoothing**, **blemish reduction**, **skin warmth**, **skin brightness**, **teeth whitening**, **eye whites**, and **eye color strength** with a color picker. Changes affect the detected regions immediately; no painting is required. Eye color starts at zero strength. **Forehead coverage** extends the detected oval upward toward the hairline; its default covers more exposed forehead, and the slider lets you adjust the fit. **Show regions** previews skin in red, eye whites in cyan, teeth in yellow, and irises in blue. The optional **Refine individual spots** tool heals isolated spots left after the automatic pass.

Skin masks exclude eyes, eyebrows, lips and nostrils, with feathered edges and a portrait-specific cheek-color match. The added forehead region uses stricter color and darkness checks to limit spill into hair; it estimates the hairline rather than detecting it. Warmth shifts skin chroma in Oklab at fixed perceptual lightness, with gamut compression to avoid clipping. Eye whitening has a stronger brightness curve and neutralizes redness independently of teeth whitening while preserving the iris, pupil and existing highlights. Smoothing reduces low-frequency unevenness while retaining source detail; the automatic blemish pass targets compact dark/red outliers. Whitening uses bright pixels inside the inner mouth or eye contours; iris color excludes the central pupil and protects strong highlights. These are conservative landmark and pixel heuristics, not semantic face parsing or generative reconstruction. Hair, facial hair, heavy makeup, closed eyes, glasses, unusual lighting and occlusion can confuse the selections. Inspect the region overlay and lower individual strengths when needed. Automatic blemish reduction can also affect small freckles; keep its strength low to preserve them.

Undo/Redo records each detection, preset, slider gesture, and optional healing stroke. Reset clears Beauty adjustments while retaining the detected face for further work. Holding P previews the image before Beauty. All modules save and open the same **PSD document**. A normal Save PSD/Open round trip retains the current editable Retouch fields and masks, Beauty settings, landmarks, and refinement strokes. Switching modules intentionally bakes the current effects into the new working base and starts fresh module adjustments; previous sliders cannot be adjusted after that switch. Save a PSD before switching if you want an editable checkpoint for that pass. The true original is retained separately, without accumulating a chain of flattened snapshots. Beauty applies after Retouch edits. Reanalyze the face in Beauty after substantial Retouch shape changes to update the regions. Beauty and Retouch use the same PSD reader and writer. PSDs saved by this editor restore editable settings and native masks in either module; ordinary PSDs import their merged image and compatible vector masks. PNG export replays the filter up to the 4096-pixel limit. No network connection is needed for PSD parsing or rendering saved Beauty adjustments.

## Editing a portrait

### Distortion brushes

Without face mode enabled, choose a brush and drag on the image:

| Brush | Effect |
| --- | --- |
| Pull | Moves pixels in the direction of the drag. |
| Push | Moves pixels against the direction of the drag. |
| Swirl | Twists pixels around the brush center. |
| Density | Lightens the image; hold Shift to darken. |

Adjust **Radius** and **Strength** to control the brush. **Undo**, **Redo**, and **Reset** operate on the image edits; Reset clears distortion and density changes.

### Facial features

**Detect face** finds the eyes, eyebrows, nose, and mouth of one face. A clear, front-facing portrait works best.

- Use the checkboxes or click the outlines to select features for distortion. Shift-click adds or removes features from the selection.
- Drag outside a selected outline to expand, contract, or rotate the feature. You can also use **Expand / contract**, the rotation control, and **Apply adjustment**.
- Choose **Edit mask** beside a feature to change its distortion region. Editing a mask does not check or uncheck that feature.
- **Exit face mode** hides the outlines and returns to the free brush. Your masks remain stored; **Resume face mode** brings them back.

Eye masks start with four anchors at the corners and upper/lower eyelids. Their Bézier handles are fitted to the detected eyelid landmarks. Adjust the fit manually when needed.

### Vector masks

Only one mask can be edited at a time. Its row is highlighted, the vector controls replace the feature adjustments, and image distortion is suspended.

| Action | How |
| --- | --- |
| Move an anchor | Drag its square point. |
| Adjust a curve | Select an anchor, then drag one of its round handles. |
| Insert an anchor | Double-click a path edge. |
| Delete an anchor | Select it and press Delete or Backspace. A closed path keeps at least three anchors. |
| Add a shape | Choose **Draw closed shape**, click the vertices, then click the first point to close it. |
| Edit another shape | Choose it in the **Shape** menu. |
| Soften the edge | Adjust **Edge feathering**; the green overlay previews the result. |

Choose an operation for each additional shape:

| Operation | Result |
| --- | --- |
| Add / Union | Adds the shape to the mask. |
| Subtract | Removes its area from the mask. |
| Intersect | Keeps only the overlap with the accumulated mask. |
| Exclude | Keeps areas covered by either mask, excluding their overlap. |

Operations run in shape-list order, starting with the first shape. Source shapes remain editable. The resulting coverage—including holes, disconnected regions, and feathering—controls the actual distortion region. Feathering is measured in original-image pixels.

**Apply mask** or **Enter** commits the mask. **Cancel** or **Escape** discards the session. Close any shape still being drawn before applying. **Reset mask** restores the detected outline, or the imported outline for a PSD without detection data.

Undo/Redo works within the mask session. A drag or feather-slider gesture is one step. Applying clears that session's history and records the completed mask as one step in the main editor history. Cancel discards the session history. Reopening a mask starts fresh.

## Navigation and shortcuts

Zoom follows the point under the mouse. Keyboard zoom and the +/- buttons use the last mouse position over the canvas, falling back to the viewport center. The displayed 100% is the initial fitted workspace view.

| Action | Shortcut |
| --- | --- |
| Zoom in / out | Wheel or trackpad; ↑ / ↓; Cmd/Ctrl + `+` / `−` |
| Fit and center the image | 100% button or Cmd/Ctrl + `0` |
| Pan | Space + drag, or Space + arrow keys |
| Peek at the original | Hold `P` |
| Edit the active facial mask | `V` |
| Apply / cancel mask editing | Enter / Escape |
| Clear feature selection outside mask editing | Escape |
| Undo | Cmd/Ctrl + `Z` |
| Redo | Cmd/Ctrl + Shift + `Z`, or Ctrl + `Y` |

Single-key canvas shortcuts apply when a form control is not focused. Zoom and pan remain available during mask editing.

## Saving and reopening work

| Format | Use it for | What it keeps |
| --- | --- | --- |
| `.psd` | Continuing work in any module or working in Photoshop | Rendered image layers, original-image backup, native vector masks, and embedded source pixels, module settings, detected regions, displacement/clone fields and unfinished mask sessions. |
| `.png` | Sharing the finished image | Rendered pixels; no editable masks or editor state. |

**Save PSD** downloads a standard `.psd` file from every module. **Open** accepts PSD files and browser-supported image formats such as PNG, JPEG, and WebP. These can also be dropped onto the editor.

Module switching saves a PSD into IndexedDB before navigating and imports its merged image as a new flattened working base in the selected module. Compatible feature masks remain available, while completed Beauty, distortion, clone, and future-module pixel effects are baked and cleared from the live processing pipeline. The same entry page is used with a module parameter, including for direct local-file use. Filename, language, zoom/pan, and quality are carried across. If export or storage fails, the switch is canceled and the current image stays open. This is a save-on-switch mechanism, not continuous autosave; use Save PSD for a portable copy. Undo/Redo history starts fresh after a switch or import.

### Photoshop workflow

1. Choose **Save PSD**.
2. Open the file in Photoshop and expand **Editable feature masks**.
3. Select a feature layer's vector-mask thumbnail. Use Photoshop's Direct Selection tool to edit its anchors and handles.
4. Save the PSD, then upload it to this editor to continue.

The exported document contains:

- A visible **Edited image** layer containing the rendered result.
- A hidden **Original image** backup.
- A hidden **Editable feature masks** group, with a named image layer and native vector mask for each feature. Enable the group or individual layers as needed.

Bézier handles, Boolean operations, and vector-mask feathering remain editable. Masks are exported even when face mode is hidden. Distortion itself is rendered into pixels; it is not exported as a Photoshop Liquify filter.

New PSD exports also embed the editor project in XMP metadata. When the merged pixels are unchanged, re-upload restores the original source and distortion fields while reading compatible native mask edits. Added and removed vector-mask layers are reflected in the feature list.

If Photoshop changed the merged pixels, or the file has no embedded editor data, the merged image becomes the new base and compatible vector masks are imported. This preserves the visible image without applying earlier distortion twice. Flattening or exporting through another application may remove the embedded metadata.

## File-opening limits

Files are processed in the browser. The opener checks signatures rather than trusting a filename or MIME label. Raster import accepts PNG, JPEG, WebP, GIF, and BMP; SVG and other formats are rejected. Files must be nonempty and at most 256 MiB, and source images must fit within 40 megapixels and 30,000 pixels per edge. JPEG dimensions may be swapped by EXIF orientation.

Project imports also check embedded PNG headers, bound mask complexity, and limit decoded edit fields to 256 MiB. PSD import checks its header before parsing and bounds expanded editor metadata to 256 MiB. Large projects that exceed these limits are rejected. PSD parsing runs in a dedicated worker that is terminated after 15 seconds, or immediately on success or failure. Decoded pixels are transferred back to the editor. Worker failure never falls back to parsing on the UI thread. Browser image decoding, project validation, and embedded project restoration remain outside the PSD parsing worker. When opened directly from disk, the editor loads a self-contained local worker bundle and starts it through a Blob URL, avoiding the browser’s restriction on file-origin worker scripts. HTTP pages use the regular worker script. If your browser blocks Blob workers too, use the local HTTP server described above.

## Limits and compatibility

- **Background removal is not implemented.** Facial masks control distortion regions.
- PNG and PSD exports have a maximum dimension of **4096 pixels**. Workspace quality controls editing resolution; export is rendered from the source up to that limit.
- PSD import requires a supported merged image. Text, smart objects, and layer pixels are represented by that image; this is not a general Photoshop layer editor.
- Inverted or initially filled PSD vector masks are skipped with a status message.
- Automatic face detection and mask placement may need manual correction.
- Browser tests and an independent PSD reader validate the file structure and masks. Direct testing in Photoshop has not been performed.

## License and dependencies

Copyright © 2026 Sebastien Varnild. The editor's first-party code is licensed under the **GNU General Public License, version 3 or any later version** (`GPL-3.0-or-later`). See [LICENSE](LICENSE) for the full terms. The software is provided without warranty, as described in that license.

Third-party components retain their original licenses. See the [dependency tree](DEPENDENCIES.md) for versions and loading behavior, and [third-party notices](THIRD_PARTY_NOTICES.md) for attribution and license texts.

## Development

The application uses plain HTML, CSS, JavaScript, and Canvas 2D. Shell components register through `window.ImageEditor`; tool implementations register against a module ID. The entry point selects the Retouch module, whose manifest assembles the services in dependency order. See [MODULES.md](MODULES.md) for the module contract and how to add other tool types. Paths are stored in original-image coordinates. Canvas compositing evaluates mask coverage for preview, hit testing, and distortion.

| Path | Purpose |
| --- | --- |
| `photo-distortion-editor.html` | Main interface and script loading. |
| `photo-distortion-editor.css` | Layout and control styles. |
| `photo-distortion-editor.js` | Application entry point. |
| `js/` | Generic shell: boot, navigation, settings, image loading, history policy, saving, and PNG downloads. |
| `js/modules/retouch/` | Retouch tool markup/styles, detection, masks, brushes, rendering, snapshots, and PSD support. |
| `messages-en.js`, `messages-fr.js` | Interface translations. |
| `js/vendor/` | Bundled PSD library and its license. |
| `tests/` | Component and real-browser checks. |

Read [JAVASCRIPT_GUIDELINES.md](JAVASCRIPT_GUIDELINES.md) before changing the application.

### Verification

Run component regression tests with Node.js:

```sh
node --test tests/editor.test.cjs
```

Run the webcam browser regression with Chrome installed (or set `CHROME_BIN` to a Chrome/Chromium executable):

```sh
node --test tests/browser-webcam.cjs
```

This test uses generated video frames and landmark fixtures. It clicks the module links in both directions for local HTML files and localhost, and checks one camera acquisition, shared detection, combined effects, retained history, exact displayed-frame PNG capture, top-of-sidebar camera placement, and camera cleanup. It does not access a physical camera or download a face model.

Open `tests/browser-masks.html` in Chrome, directly or through the local server, for Canvas and interaction checks. Results appear at the bottom of the page. The harness uses generated images and deterministic feature fixtures to test Boolean coverage, mask editing, history, zoom, pan, project files, PSD exchange, and both interface languages. It does not exercise the network-dependent face detector or launch Photoshop.

PSD support uses the bundled **ag-psd 34.2.3** library. See [the vendor notes](js/vendor/README.md) and [license](js/vendor/ag-psd.LICENSE) for attribution.

### Clone stamp

Choose the **Clone stamp** button (S). Alt/Option-click the image to choose a source, then click or drag to paint sampled pixels. Radius controls brush size; opacity controls blending; hardness controls edge softness. Blend mode offers Normal, Multiply, Screen, Darken, and Lighten. The yellow cross marks the source. Aligned source keeps the source offset across strokes; disable it to restart from the sampled point each stroke.

Clone strokes support undo/redo and reset, survive quality changes, and are included in saved projects, PNGs, and PSDs. Cloning samples the visible image at the start of each stroke. Clone paint sits above distortion edits; subsequent distortions affect the image below it.
