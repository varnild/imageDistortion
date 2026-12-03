# Bundled PSD support

`ag-psd-34.2.3.js` is the unmodified browser bundle from
https://unpkg.com/ag-psd@34.2.3/dist/bundle.js

Upstream: https://github.com/Agamnentzar/ag-psd
License: MIT; see `ag-psd.LICENSE` and notices included in the bundle.
SHA-256: `bf80aad81eb33589811e58bddddaad667d924d05ef2a5fdb9d290b8873ed56da`

It is served locally and does not require a CDN connection at runtime.

The bundle includes additional components under MIT, BSD-3-Clause, Zlib, and Apache-2.0 terms. See the [dependency tree](../../DEPENDENCIES.md), [third-party notices](../../THIRD_PARTY_NOTICES.md), and standalone texts in `licenses/`. The project GPL does not replace these upstream licenses.

`psd-worker-local.js` is a generated wrapper containing the same unmodified parser plus the editor’s PSD worker code. It supports direct `file://` usage by providing a self-contained Blob worker, without executing the parser on the main thread. It is loaded only on the first local-file PSD import. All parser license notices remain included. Regenerate after either source changes with `node scripts/build-psd-local-worker.cjs`; verify with `--check`.
