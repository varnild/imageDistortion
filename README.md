# Modular Image Editor

A reusable browser-based image-editor shell, currently bundled with a Retouch module for distortion brushes, clone stamping, and editable facial masks. Refine detected outlines with Bézier controls, combine mask shapes, and exchange editable masks with Photoshop through PSD files.

The interface is available in **English and French**. No build step or application server is required.

## Quick start

1. Open **`photo-distortion-editor.html`** in a modern desktop browser.
2. Choose **Open**, drop a photo onto the canvas, or paste an image. **Try demo** loads a generated portrait.
3. Drag on the image to use the distortion brush, or choose **Detect face** to work on individual facial features.
4. Use **Save project** to keep your editable work, or download a PNG or PSD.

If your browser restricts loading resources from local files, serve the repository locally:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open [the editor on localhost](http://127.0.0.1:8000/photo-distortion-editor.html).

**Face detection requires an internet connection** to download MediaPipe code, WebAssembly files, and the face model. The editor's CSS, JavaScript, and PSD library are included in the repository. Loading an existing project or editing saved masks does not require running the detector again.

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
| `.portrait` | Continuing work in this editor | Original image, detected landmarks, editable masks and operations, feathering, distortion and density fields, brush settings, selection, view, and an unfinished mask session. |
| `.psd` | Working with Photoshop and returning to this editor | Rendered image layers and native vector masks, plus embedded editor data in new exports. |
| `.png` | Sharing the finished image | Rendered pixels; no editable masks or editor state. |

**Save project** downloads a `.portrait` file. **Open** accepts projects, PSD files, and browser-supported image formats such as PNG, JPEG, and WebP. These can also be dropped onto the editor.

Work is held in the current browser page until you save it. Undo/Redo history is not saved in either project format and starts fresh on import.

### Photoshop workflow

1. Choose **Download PSD**.
2. Open the file in Photoshop and expand **Editable feature masks**.
3. Select a feature layer's vector-mask thumbnail. Use Photoshop's Direct Selection tool to edit its anchors and handles.
4. Save the PSD, then upload it to this editor to continue.

The exported document contains:

- A visible **Distorted image** layer containing the rendered result.
- A hidden **Original image** backup.
- A hidden **Editable feature masks** group, with a named image layer and native vector mask for each feature. Enable the group or individual layers as needed.

Bézier handles, Boolean operations, and vector-mask feathering remain editable. Masks are exported even when face mode is hidden. Distortion itself is rendered into pixels; it is not exported as a Photoshop Liquify filter.

New PSD exports also embed the editor project in XMP metadata. When the merged pixels are unchanged, re-upload restores the original source and distortion fields while reading compatible native mask edits. Added and removed vector-mask layers are reflected in the feature list.

If Photoshop changed the merged pixels, or the file has no embedded editor data, the merged image becomes the new base and compatible vector masks are imported. This preserves the visible image without applying earlier distortion twice. Flattening or exporting through another application may remove the embedded metadata.

## File-opening limits

Files are processed in the browser. The opener checks signatures rather than trusting a filename or MIME label. Raster import accepts PNG, JPEG, WebP, GIF, and BMP; SVG and other formats are rejected. Files must be nonempty and at most 256 MiB, and source images must fit within 40 megapixels and 30,000 pixels per edge. JPEG dimensions may be swapped by EXIF orientation.

Project imports also check embedded PNG headers, bound mask complexity, and limit decoded edit fields to 256 MiB. PSD import checks its header before parsing and bounds expanded editor metadata to 256 MiB. Large projects that exceed these limits are rejected. PSD parsing runs in a dedicated worker that is terminated after 15 seconds, or immediately on success or failure. Decoded pixels are transferred back to the editor. Worker failure never falls back to parsing on the UI thread. Browser image decoding, project validation, and embedded project restoration remain outside the PSD parsing worker. If your browser blocks workers for local files, use the local HTTP server described above.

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

Open `tests/browser-masks.html` in Chrome, directly or through the local server, for Canvas and interaction checks. Results appear at the bottom of the page. The harness uses generated images and deterministic feature fixtures to test Boolean coverage, mask editing, history, zoom, pan, project files, PSD exchange, and both interface languages. It does not exercise the network-dependent face detector or launch Photoshop.

PSD support uses the bundled **ag-psd 34.2.3** library. See [the vendor notes](js/vendor/README.md) and [license](js/vendor/ag-psd.LICENSE) for attribution.

### Clone stamp

Choose the **Clone stamp** button (S). Alt/Option-click the image to choose a source, then click or drag to paint sampled pixels. Radius controls brush size; opacity controls blending; hardness controls edge softness. Blend mode offers Normal, Multiply, Screen, Darken, and Lighten. The yellow cross marks the source. Aligned source keeps the source offset across strokes; disable it to restart from the sampled point each stroke.

Clone strokes support undo/redo and reset, survive quality changes, and are included in saved projects, PNGs, and PSDs. Cloning samples the visible image at the start of each stroke. Clone paint sits above distortion edits; subsequent distortions affect the image below it.
