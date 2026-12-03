# Dependencies

This is a plain HTML/CSS/JavaScript application with no build step or package installation. The tree below describes the shipped browser bundle and the assets loaded by the face detector. It is maintained manually from the application imports, bundle contents, and upstream package metadata.

## Runtime tree

```text
Portrait Distortion Editor [GPL-3.0-or-later]
├── Browser APIs [provided by the user's browser]
│   ├── Canvas 2D / Path2D — rendering, Bézier paths and mask coverage
│   ├── Pointer, keyboard and file APIs — interaction and local files
│   ├── CompressionStream / DecompressionStream — embedded PSD project data
│   └── IndexedDB — local PSD storage during module switching
├── ag-psd 34.2.3 [MIT; bundled locally]
│   ├── base64-js 1.5.1 [MIT]
│   ├── buffer [MIT; embedded browser shim]
│   │   ├── base64-js [shared with the entry above]
│   │   └── ieee754 [BSD-3-Clause]
│   ├── pako 2.1.0 [MIT]
│   │   └── zlib-derived implementation [Zlib]
│   ├── JPEG decoder derived from jpeg-js [Apache-2.0]
│   └── PDF.js-derived CMYK conversion coefficients [Apache-2.0]
└── MediaPipe face detection [downloaded when Detect face is used]
    ├── @mediapipe/tasks-vision 0.10.14 [Apache-2.0]
    │   ├── vision_bundle.mjs — JavaScript API
    │   └── wasm/ — WebAssembly runtime and loader
    └── face_landmarker.task [float16, version 1; Google model bundle]
        ├── Face detector — BlazeFace short-range
        ├── Face landmarks — FaceMesh V2
        └── Blendshape prediction model
```

The ag-psd package declares exact versions for `base64-js` and `pako`. Versions of `buffer` and `ieee754` are not recorded in the distributed bundle; they are deliberately left unspecified here. The bundle hash below identifies the exact code shipped. The JPEG decoder and color coefficients are embedded source, not separate package installations.

Google publishes Apache-2.0 model licensing in its upstream model cards. The model bundle is fetched directly from Google and is not committed or relicensed under the editor's GPL. See the [Face Landmarker model documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) and [FaceMesh V2 model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf). Runtime and model updates require checking their upstream license notices again.

## Files and network access

| Dependency | Location | When needed |
| --- | --- | --- |
| PSD library and its embedded components | `js/vendor/ag-psd-34.2.3.js` | Loaded locally at startup for PSD export; HTTP import workers load their own copy on demand. For file-origin pages, `js/vendor/psd-worker-local.js` supplies an inert, self-contained parser/worker function on first PSD import, executed only inside a Blob worker (15-second parsing timeout). |
| MediaPipe JavaScript API | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs` | Face detection. |
| MediaPipe WebAssembly assets | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/` | Face detection. |
| Face Landmarker model | `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task` | Face detection. |

Beauty uses the same pinned MediaPipe assets for its automatic face, eye, iris, and inner-mouth regions. It downloads them on the first Analyze face / Apply natural beauty action and reuses the initialized model for that page. Saved Beauty landmarks and settings render without the detector. Editing images or saved masks and exchanging projects/PSDs does not require the detector. There is no external Boolean-geometry library: the editor retains vector source paths and evaluates their operations using Canvas compositing.

**Vendored bundle SHA-256:**

```text
bf80aad81eb33589811e58bddddaad667d924d05ef2a5fdb9d290b8873ed56da
```

## Development tools

- **Node.js:** runs `node --test tests/editor.test.cjs`; the tests use built-in modules only.
- **Chrome:** runs `tests/browser-masks.html` for real Canvas and interaction checks.
- **Python 3 (optional):** provides a local HTTP server. It is not an application dependency.

These tools are installed separately and are not redistributed with the editor. There is no npm dependency tree or lockfile because the application loads its checked-in scripts directly.

## Licenses and updates

First-party code is GPL-3.0-or-later. Dependencies retain their own licenses and copyright notices. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

When updating a dependency:

1. Pin the new version or model asset version in the application.
2. Inspect the new bundle for embedded dependencies and changed license terms.
3. Preserve the upstream notices and update the license files.
4. Update this tree and the bundle hash.
5. Run the component and browser checks, including PSD round trips for PSD-library changes.

The local-file PSD worker bundle is generated from the unmodified vendored parser and `js/modules/retouch/psd-worker.js`. Regenerate it with `node scripts/build-psd-local-worker.cjs`; `--check` verifies it matches those sources. It introduces no additional dependencies.
