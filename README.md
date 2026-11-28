# Portrait Distortion Editor

Open `photo-distortion-editor.html` in a modern browser. All local editor dependencies are included. Face detection retains the original MediaPipe network dependency; image editing and the generated demo do not require the source project.

Each feature has an independent **Edit mask** button. **V** opens the active part. Drag anchors or handles; double-click a curve to insert an anchor; Delete/Backspace removes the selected anchor (minimum three). Select a shape to edit its operation. Operations are applied in list order against the accumulated mask, starting with the first shape. Draw additional polygons by clicking vertices and then the first vertex to close; their Bézier handles can subsequently be dragged.

The green overlay previews the resulting coverage, including edge feathering. Apply/Enter commits one undoable mask change; Cancel/Escape discards the session. Reset mask restores the detected curve within the session. Space-drag pans and zoom controls continue working during editing. Feathering is measured in original-image pixels.

Paths and operations are retained as vectors in original-image coordinates. Canvas compositing evaluates union, subtraction, intersection and exclusion at the current workspace resolution. Preview, picking and distortion share that coverage. Export retains the existing displacement-field rendering workflow.

Run `node --test tests/editor.test.cjs` for component regression tests. Open `tests/browser-masks.html` in Chrome for actual Canvas mask tests; results appear at the bottom of the page. The browser harness uses deterministic feature fixtures, so it does not depend on face detection or network access.

## Keeping editable work

**Save project** downloads a `.portrait` file; **Open project** reloads it (dragging a `.portrait` onto the editor also works). The versioned JSON embeds the original PNG image, detected landmarks, editable Bézier shapes and Boolean operations, feathering, displacement and density fields, brush settings, selection, zoom and pan. A pending mask session is saved separately from its committed mask so Apply and Cancel still work after reopening. Undo/Redo history starts fresh on reopen. PNG export remains a flattened image and cannot retain editable masks.

Exiting face mode now hides the outlines and enables the free brush without deleting masks. **Resume face mode** restores the masks and feature selection without rerunning detection.

New eye detections use all sixteen eyelid landmarks. Four anchors sit at the detected corners and upper/lower lid apices; each segment’s handles are fitted to its measured eyelid samples. The displayed outline, picking and distortion use the same fitted mask. Existing custom masks are kept; Reset mask rebuilds the four-anchor fit from that part’s stored landmarks.

## Photoshop export

**Download PSD** writes a Photoshop document with a visible **Distorted image** layer, a hidden **Original image** backup, and a hidden **Editable feature masks** group. Expand that group and select a layer’s vector-mask thumbnail to edit its anchors and handles using Photoshop’s Direct Selection tool. Enable the group or individual feature layers as needed. Each feature uses a separate copy of the rendered image clipped by its native vector mask; the group starts hidden to preserve the exported appearance.

Closed source paths, Union/Subtract/Intersect/Exclude operations, and vector-mask feathering are retained. Masks are exported even when face mode is hidden. The current closed paths in an active mask session are included; a new shape still being drawn must be closed first. Export uses the original image resolution up to the existing 4096-pixel maximum dimension.

The PSD contains rendered distortion pixels, not a Photoshop Liquify filter. New PSD exports also embed a compressed editor project so displacement/density editing can resume after re-upload. `.portrait` remains available as a dedicated project format. PSD support uses the locally bundled MIT-licensed ag-psd library (see `js/vendor/`).

## Reopening PSD files

Choose a `.psd` with **Upload image** or **Open project**, or drop it onto the editor. New exports embed the editor’s original image, masks, displacement/density fields, and pending mask session in private XMP metadata. Re-upload restores that document and reads the native PSD vector masks, including compatible mask changes made in Photoshop. Added or removed vector-mask layers are reflected in the feature list.

For earlier exports or PSDs without the embedded project, the merged image becomes the new editing base and compatible closed vector masks remain editable. If Photoshop changed the merged pixels, those pixels become the new base so earlier distortion is not applied again. Layer pixels, text, and smart objects are represented by the merged image; this is not a general Photoshop layer editor. Inverted/initially-filled masks are skipped with an import status message. A compatible merged image is required. Photoshop may remove custom metadata when flattening or using export commands; the merged-image import still works in that case. Undo history starts fresh on import.

## Undo while editing a mask

Undo/Redo buttons and Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, and Ctrl+Y operate on the current mask session. Anchor and handle drags and feather-slider gestures each count as one edit; inserted/deleted points, drawn shapes, Boolean operations and Reset mask can also be undone. Enter or Apply commits one change to the main editor history and purges the session history. Cancel/Escape discards the session and its history. Reopening a mask starts a fresh session; session history is not stored in `.portrait` or PSD files.

## Mouse-centered zoom

Wheel/trackpad zoom keeps the image point under the mouse fixed. Keyboard zoom and +/- buttons use the last mouse position over the canvas; without one they zoom around the viewport center. Space-drag pans, including during mask editing. Reset zoom (100% button or Cmd/Ctrl+0) fits and centers the image.
