# Portrait Distortion Editor

A browser-based photo editor for stretching and swirling images. Select facial features to reshape them with gestures, or use the freehand brush anywhere on the image.

## Get started

Open `photo-distortion-editor.html` in a modern browser. There is no build step. Upload, drop, or paste an image, or select **Try demo**.

The editor processes images in your browser. **Detect face features** loads the MediaPipe JavaScript runtime and face model from the network; the editing code does not upload the photo to those services. Detection requires network access unless the resources are cached.

## Edit an image

- Choose **Pull**, **Push**, or **Swirl**, then drag on the photo. Use **Radius** and **Strength** to adjust the brush.
- Select **Detect face features**, then click an outlined eye, eyebrow, or mouth. Drag outward to expand, inward to contract, or around the selected feature to rotate. The dashed circle is a guide for where to start a drag; Radius still controls the effect's reach.
- **Shift-click** other outlined features to add or remove them from the selection. A drag applies the gesture to each selected feature. A normal click selects one feature; **Esc** clears the selection.
- Use the zoom controls or scroll over the image. Hold **Space** to view the original, and use **Undo** or **Redo** to step through edits.
- Choose **Download PNG** to export. The output's longest side is capped at 4096 pixels.

The feature outlines are detected from the original image and do not follow large distortions. Detection works best with a clear, front-facing face, and currently finds at most one face.

## Project files

- `photo-distortion-editor.html`, `.css`, and `.js`: the main editor.
- `distortion.html` and `distortion.css`: a separate older mesh demo.
- `SPEC.md`: a map of the editor's code and behavior for future development.
- `JAVASCRIPT_GUIDELINES.md`: general development guidance.

For a quick JavaScript syntax check, run `node --check photo-distortion-editor.js`. Interactive features should also be checked in a browser.
