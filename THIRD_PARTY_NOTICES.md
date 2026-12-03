# Third-party notices

The editor's first-party code is licensed under GPL-3.0-or-later. This does not replace the original licenses of third-party code, models, or user-supplied images. Preserve these notices, the bundled license texts, and the notices inside the unmodified vendor bundle when redistributing the project.

The dependency inventory is in [DEPENDENCIES.md](DEPENDENCIES.md).

## Code included in the PSD bundle

The unmodified `js/vendor/ag-psd-34.2.3.js` browser bundle includes the following components:

| Component | Attribution | License text |
| --- | --- | --- |
| ag-psd 34.2.3 | Copyright 2016 Agamnentzar | [MIT and upstream attribution](js/vendor/ag-psd.LICENSE) |
| base64-js | Copyright 2014 Jameson Little | [MIT](js/vendor/licenses/base64-js.LICENSE) |
| buffer browser shim | Feross Aboukhadijeh and other contributors | [MIT](js/vendor/licenses/buffer.LICENSE) |
| ieee754 | Copyright 2008 Fair Oaks Labs, Inc.; bundle credits Feross Aboukhadijeh | [BSD-3-Clause](js/vendor/licenses/ieee754.LICENSE) |
| pako | Copyright 2014–2017 Vitaly Puzrin and Andrei Tuputcyn | [MIT](js/vendor/licenses/pako.LICENSE) |
| zlib-derived code in pako | Jean-loup Gailly, Mark Adler, Vitaly Puzrin and Andrey Tupitsin; original date ranges retained in source | [Zlib notice reproduced from the bundle](js/vendor/licenses/zlib.LICENSE) |
| JPEG decoder based on jpeg-js | Copyright 2011 notmasteryet | [Apache-2.0](js/vendor/licenses/Apache-2.0.txt); attribution retained in the decoder's source header |
| PDF.js-derived CMYK conversion coefficients | Copyright 2012 Mozilla Foundation | [Apache-2.0](js/vendor/licenses/Apache-2.0.txt); attribution retained in the source and ag-psd license |

The upstream bundle has not been modified. Standalone license copies supplement the source notices; they do not change the bundle's licensing. Upstream image or brush sample assets are not included in this project.

## MediaPipe and model assets

Face detection loads `@mediapipe/tasks-vision` 0.10.14 and its WebAssembly assets from jsDelivr, and the version-1 float16 Face Landmarker model bundle from Google. These assets are not stored in this repository.

MediaPipe is a Google project distributed under Apache-2.0. Its [upstream license](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE) includes additional notices for particular source directories. A copy of the Apache-2.0 terms is included [here](js/vendor/licenses/Apache-2.0.txt).

The Face Landmarker combines face detection, FaceMesh landmarks, and blendshape prediction. Google's [model documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) links the upstream model cards; the [FaceMesh V2 card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf) states Apache-2.0 licensing. Model assets retain their upstream terms and attribution. Downloading them at runtime does not make them first-party GPL code. If bundling or self-hosting these assets in a future release, include their applicable upstream license and third-party notices with that distribution.

## GPLv3 compatibility

The identified MIT, BSD-3-Clause, Zlib, and Apache-2.0 components can be included in a GPLv3 project while preserving their notices. Apache-2.0 compatibility is with GPLv3, not GPLv2-only; see the [Apache Software Foundation's explanation](https://www.apache.org/licenses/GPL-compatibility). This inventory records the current components and is not a certification of all future dependency releases.

## Oklab color-conversion equations

Beauty’s skin-temperature adjustment uses the Oklab conversion matrices published by Björn Ottosson in [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/). The reference implementation is offered in the public domain (and alternatively under MIT). The editor’s JavaScript adjustment and gamut-compression code are first-party code.
