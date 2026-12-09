# Sebasphot image editor

A browser photo editor with distortion brushes, clone stamping, editable face masks, and portrait retouching. It also works with a live webcam. Available in English and French.

Built with plain HTML, CSS, and JavaScript. No install or build step.

## Get started

Open `photo-distortion-editor.html` in a desktop browser, then open, drop, or paste a photo. **Try demo** loads a sample portrait.

For webcam access, or if your browser blocks local resources, run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the editor](http://127.0.0.1:8000/photo-distortion-editor.html). Camera access requires localhost or HTTPS.

Photos and camera frames are processed in your browser. Face detection needs an internet connection to download MediaPipe and its model on first use.

## Edit a photo

Choose **Retouch** or **Beauty** in the sidebar:

| Module | Tools |
| --- | --- |
| Retouch | Pull, push, swirl, lighten, darken, and clone stamp. Detect a face to adjust individual features. |
| Beauty | Skin smoothing, blemish reduction, warmth, brightness, teeth whitening, and eye adjustments. |

In Retouch, **Detect face** creates feature masks. Choose **Edit mask** to change their Bézier points, combine shapes, or soften edges. For clone stamping, Alt/Option-click to choose a source, then paint.

In Beauty, start with **Apply natural beauty**, then adjust the sliders. Use **Show regions** to check the selections and **Refine individual spots** for remaining blemishes.

Face tools work best with one clear, front-facing face. Check masks around hair, glasses, and closed eyes.

## Save and reopen

- **PNG** saves the finished image.
- **Save PSD** keeps editable settings and masks so you can continue later.
- **Open** accepts PSD, PNG, JPEG, WebP, GIF, and BMP.

Switching modules on a still image flattens the current effects into the next module’s working image and stores a local PSD backup. Save your own PSD before switching if you want to return to that pass’s sliders. There is no continuous autosave.

### Working with Photoshop

Exported PSDs contain the edited image, a hidden original, and an **Editable feature masks** group. Select a feature’s vector-mask thumbnail in Photoshop to edit its points.

Distortion is exported as pixels, not a Liquify filter. If another app changes the merged image or removes the editor metadata, reopening uses that image as the new base. Photoshop round trips have not been tested directly.

## Use a webcam

Choose **Start camera** and allow access. Adjust Retouch or Beauty while the preview runs; switching modules keeps the camera running and combines their effects.

Retouch follows the face by default. Choose **Fixed layer** to keep edits at canvas positions. **Export webcam image** saves the displayed frame as a PNG; **Stop camera / freeze frame** keeps it open for further editing. Video recording is not supported.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Zoom | Mouse wheel, ↑ / ↓, or Cmd/Ctrl + `+` / `−` |
| Fit image | Cmd/Ctrl + `0` |
| Pan | Space + drag |
| Preview original | Hold `P` |
| Clone stamp | `S` |
| Edit active face mask | `V` |
| Apply / cancel mask edits | Enter / Escape |
| Undo | Cmd/Ctrl + `Z` |
| Redo | Cmd/Ctrl + Shift + `Z` |

## Limits

- PNG and PSD exports are limited to 4096 pixels on the longest edge.
- Imports are limited to 256 MiB, 40 megapixels, and 30,000 pixels per edge. Complex PSD projects have additional limits.
- PSD import reads the merged image and compatible vector masks; it does not recreate every Photoshop layer type.
- Webcam tracking supports one face and may lose alignment during large turns or expressions.

## Development

Start with [JavaScript guidelines](JAVASCRIPT_GUIDELINES.md) and [the module guide](MODULES.md). Shared editor code lives in `js/`; Retouch tools live in `js/modules/retouch/`.

Run the component tests:

```sh
node --test tests/editor.test.cjs
```

Run the webcam regression tests with Chrome installed, or set `CHROME_BIN`:

```sh
node --test tests/browser-webcam.cjs
```

Open `tests/browser-masks.html` for browser checks of masks, history, navigation, and PSD exchange. The browser tests use generated images and face fixtures; they do not test a physical camera or the downloaded face detector.

## License

Copyright © 2026 Sebastien Varnild. Licensed under [GPL-3.0-or-later](LICENSE).

See [dependencies](DEPENDENCIES.md) and [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries and their licenses.
