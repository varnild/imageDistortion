# Image editor modules

The shell starts `file-safety`, `mask-model`, and `psd-reader` before the module manifest, then adds the shared `psd-export`, `psd-import`, and `module-session` services after it. Modules do not need to list those services. File guards bound input size and inspect raster/PSD headers; module-specific parsers must apply their own structural limits as well.

The page is an image-editor shell with one active tool module per boot. `photo-distortion-editor.html` remains the entry page for compatibility; its title is now **Image Editor**. There is no build step. Script tags select the implementation files to load, and `photo-distortion-editor.js` selects the module to start.

## Ownership

| Shell (`js/*.js`) | Tool module (`js/modules/retouch/`) |
| --- | --- |
| Component registry, boot, common image and view state | Tool state and sidebar markup/styles |
| Image picker, drag/drop, paste, filename | Additional file handlers and demo |
| Settings, language, image information | Module-specific information rows |
| Viewport, zoom, pan, original preview, global shortcuts | Brush/feature/mask pointer interactions and tool shortcuts |
| Undo/redo stacks, history limits, Reset button | Snapshot capture/restore, memory estimate, edit reset and nested history |
| PSD Save button, reader/writer, metadata and module handoff | Internal document snapshot, validation and restoration adapters |
| PNG download and button busy state | Full-resolution rendering and workspace resampling |
| Export disclosure and persistent Save PSD button | Additional module tools |

The Retouch module contains Distort, Clone stamp (including blend modes), face detection, editable vector masks, the portrait workspace renderer, the internal editor document codec, and PSD exchange. PSD is the only user-facing editable document format.

## Register and boot

Load `js/core.js`, the shell components, and your module scripts before the entry script. Module registration can precede its component registrations; all must finish before `start`.

```js
window.ImageEditor.registerModule({
  id: "my-tools",
  projectExtension: "psd",
  accept: "image/*,.psd",
  components: [
    "ui", "workspace", "overlay", "viewport", "history",
    "image-input", "controls", "interaction", "export", "project"
  ],
  createState: () => ({ /* module-owned edit state */ }),
  mount({ document, $ }) {
    $("moduleTools").innerHTML = "...";
    $("moduleExports").innerHTML = "...";
    $("moduleStatus").innerHTML = "...";
  },
  resetImage({ state, dom, services, module }) {
    // Release/reset edit state belonging to the previous image.
    // Runs before the shell assigns the new source and rebuilds the workspace.
  },
  information: ({ state }) => [["Custom information", "Value"]],
  fileHandlers: [
    {
      matches: file => /\.psd$/i.test(file?.name || ""),
      open: (file, { services }) => services.project.openFile(file)
    }
  ],
  ready(context) { /* optional initialization after all components */ },
  help: "Module shortcuts and instructions"
});

window.ImageEditor.registerModuleComponent("my-tools", "history", context => ({
  capture() { /* return an independent edit snapshot */ },
  restore(snapshot) { /* restore and render */ },
  bytes(snapshot) { /* return approximate snapshot bytes */ },
  reset() { /* clear edits and render */ }
}));

// After registering the other required adapters:
window.ImageEditor.start({ module: "my-tools" });
```

`components` is the ordered service manifest. Add private module services to it wherever their dependencies require them. The shell component names above are registered with `ImageEditor.register`; module implementations use `registerModuleComponent(moduleId, name, factory)`. A module can use the same private name as a shell component (for example `history`), because the registries are separate.

The returned context is `{ state, dom, services, module }`. `services` contains initialized services from the ordered manifest. `module.create(name)` lazily creates and caches a module-private component; `module.services[name]` accesses that instance. `module.has(name)` tests whether an optional implementation exists. Factory constructors should attach listeners and define functions; defer calls into services initialized later until an event or `ready`.

`window.PortraitEditor` remains a namespace alias. New callers should use `ImageEditor.start({ module: ... })`.

## Optional live webcam adapter

The bundled Retouch and Beauty manifests initialize `webcam-filter` followed by the shared `webcam` service, after workspace, controls, and image input. `js/webcam.js` owns permission requests, video playback, the sequential frame loop, frame capture, cancellation, and track cleanup. The shell's `webcamStart`, `webcamCapture`, `webcamStop`, and `webcamHelp` elements provide the controls; modules set their help text in `ready`.

A module's `webcam-filter` supplies `startingStatus`, `prepare()`, `update(source, isCurrent)`, and `refresh(active)`, with an optional `afterFrame()`. `prepare` initializes effects after the first frame becomes the original. `update` returns a status string and can await face detection; it must call `isCurrent()` before applying asynchronous results. The shared detector supplies landmarks as the third `update` argument. An optional `needsFace()` enables detection, `base(image)` composes earlier module effects, and `stop()` bakes temporary tracking state. The shared loop then replaces `srcData` and renders with the current module's workspace. `refresh` updates module-specific control availability without calling itself or the shell's UI refresh.

`js/live-session.js` owns the stream, source canvas, shared detector, and cached same-origin module panels. Live module links activate a cached panel, initializing it on first use; the owner page remains loaded. Panels use `srcdoc` with the inherited asset base and a module ID on the frame element so they inherit the owner’s origin even for directly opened local HTML files. No inline bootstrap script or base element is required, preserving compatibility with the production CSP. Only the active panel processes frames. Each initialized adapter receives the same landmarks, and effects from both modules are composed in Retouch → Beauty order. Static image module switches continue using the PSD handoff.

Beauty refreshes its landmarks from the shared detector. Retouch's Follow face mode stores canonical fields relative to an initial eye-line pose. `js/face-tracking.js` projects scalar/clone fields and rotates/scales displacement vectors at render time, without repeatedly resampling the editable fields. Brush coordinates are mapped back to that reference. Fixed layer mode uses an identity transform. Stopping or changing modes bakes the current placement into fields and history snapshots; saved projects use projected fields. Retouch disables feature-mask detection during live capture. Calling `services.webcam.stop()` releases the stream and retains the current image and edits. The image input service stops live capture when replacing its source, including while permission is pending.

## Required module adapters

| Component | Contract |
| --- | --- |
| `workspace` | `natSize()` returns `{w,h}`; `fitWorkspace()` rebuilds the preview after loading or quality changes; `requestFullRender()` redraws edits. Maintain `state.workW`, `workH`, `srcData` and the view/overlay canvas dimensions. `srcData` is the unedited preview used by the P shortcut. Use `services.viewport.applyZoom()` after resizing. |
| `overlay` | `drawBrush()` redraws the tool overlay. The name is retained for compatibility; modules can draw handles, selections, or nothing. |
| `history` | `capture()`, `restore(snapshot)`, `bytes(snapshot)`, `reset()`. Optional `handleHistory(action)` returns true when a nested editor consumes undo/redo/reset. Shell stacks are limited to 15 entries and approximately 128 MiB. |
| `renderer` | Async `renderCanvas()` returns the rendered export canvas. PNG download belongs to the shell. Follow the current 4096-pixel longest-edge export limit reflected in Settings. |
| `project` | `snapshot()` returns JSON-serializable project data. This is internal metadata, not a standalone file format. The shell embeds the snapshot in the PSD. `load()` must restore it and retain `moduleData`; `validate()` validates it before image replacement. `sourceImage()` may supply the original source for the PSD backup layer. |

## Optional module adapters and hooks

- `ui`: returned methods are exposed on `services.ui` alongside translation/status helpers. Optional `refresh()` is called on new images and language changes. Mount markup before shell UI starts so its static text enters the translation catalog.
- `controls`: instantiated by shell controls to bind module sidebar actions.
- `interaction`: instantiated by shell navigation after global handlers are installed. Tool keyboard handlers should ignore `event.defaultPrevented`. Space-drag/pan is owned by the shell; tool pointer handlers should return while `state.spaceDown` or `state.panning` is active. Leave global history and navigation shortcuts to the shell.
- `demo`: optional; without it the Demo button is hidden. Bind the Demo button in this component. `loadGeneratedDemo()` is retained for existing portrait integrations.
- `translateStatus(message, language)`: optional module-specific dynamic status translation; static translations remain in `messages-en.js` and `messages-fr.js`.

Common state fields (image, imageInfo, preview dimensions/data, language, quality, zoom, history, and navigation flags) belong to the shell. Use distinct names for module-owned state returned by `createState`; the Retouch module retains its existing flat fields for file and component compatibility.

Both entry pages load the registered module scripts and select an active module using `?module=<id>`. `ImageEditor.listModules()` drives navigation automatically; there is no Retouch/Beauty allowlist. Include a future module’s scripts before the entry script in both pages. Each module still has one set of listeners per page boot. The shared `module-session` service writes a real PSD into IndexedDB before navigation, reloads the same entry path (important for file-origin storage), and imports the PSD with `{flatten:true}` in the next module. Its merged pixels become the new working source, compatible vector masks are retained, and completed pixel processors/settings are cleared so brushes do not rerun previous passes. The source backup is retained as `originalImage`, not as an ever-growing snapshot chain. Normal PSD Open still restores editable metadata; flattening is specific to module navigation. An opaque session ID in the URL keeps separate tabs from overwriting each other. Failed saves prevent navigation. Switching preserves filename, language, quality and view, but starts fresh adjustments and history.

Beauty is implemented in `js/modules/beauty/`. The internal document schema includes `beauty: {version: 2, strokes: [...], automatic: {version: 1, landmarks, settings}}`. Beauty retains Retouch data and replaces only Beauty data. Retouch renders Beauty adjustments after distortion. `automatic.js` uses bounded 768-pixel analysis maps; the full-resolution source retains its fine detail. Saved landmarks render offline. `ImageEditor.createModuleContext(id, base)` creates detached codec/workspace/renderer adapters without mounting another module UI.

## Contract for future modules

All modules use the shared PSD save/import/session services. Their document codec supplies the common source image and feature-mask snapshot schema and preserves the opaque `moduleData` object, even for modules it does not know. Private edit state may be exposed with these hooks:

```js
captureDocumentState({ state }) {
  return { version: 1, amount: state.amount };
},
restoreDocumentState(data, { state }) {
  if (data.version !== 1 || !Number.isFinite(data.amount)) throw Error("Invalid tool data");
  state.amount = data.amount;
},
renderDocument(image, data) {
  // Synchronously modify image.data using the saved parameters.
  // No UI state or network access: this also runs while another module is active.
}
```

The shell stores `captureDocumentState` under the module ID in PSD metadata and invokes `restoreDocumentState` on import into that module. `renderDocument` is called by the shared rendering pipeline in registration `order` (default 100), so effects are included in a normal editable PSD render/export regardless of which module is active. On module navigation these effects are baked into the transferred pixels instead, avoiding repeat processing. All module scripts must be loaded for their pixel processors to run. Unknown module settings are preserved through ordinary PSD re-saves. Module navigation deliberately clears their live processing state after baking.

Retouch and Beauty already invoke `ImageEditor.applyModuleEffects(image, context)` exactly once after their own effects for preview and export. A future module that supplies an independent workspace/renderer must invoke the same helper exactly once at the end, or reuse those adapters. `ImageEditor.hasModuleEffects(context)` tests whether registered module processors have saved state. A renderer used only to build another module’s unprocessed base sets `state.skipDocumentEffects` to avoid applying effects twice. Hooks must validate their own state, be deterministic, retain alpha, and avoid side effects outside the image. Do not implement separate download, transfer, or browser-storage code per module.

## Verification

`node --test tests/editor.test.cjs` covers portrait behavior and boots a second independent fixture module **without loading Retouch code**. That fixture exercises image reset and filename, settings information, zoom, undo/redo/reset, project snapshot/load, and PNG export. `tests/browser-masks.html` loads the current shell and Retouch module for the browser regression suite.
