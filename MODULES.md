# Image editor modules

The shell always starts `file-safety` before the module manifest. File guards bound input size and inspect raster/PSD headers; module-specific parsers must apply their own structural limits as well.

The page is an image-editor shell with one active tool module per boot. `photo-distortion-editor.html` remains the entry page for compatibility; its title is now **Image Editor**. There is no build step. Script tags select the implementation files to load, and `photo-distortion-editor.js` selects the module to start.

## Ownership

| Shell (`js/*.js`) | Tool module (`js/modules/retouch/`) |
| --- | --- |
| Component registry, boot, common image and view state | Tool state and sidebar markup/styles |
| Image picker, drag/drop, paste, filename | Additional file handlers and demo |
| Settings, language, image information | Module-specific information rows |
| Viewport, zoom, pan, original preview, global shortcuts | Brush/feature/mask pointer interactions and tool shortcuts |
| Undo/redo stacks, history limits, Reset button | Snapshot capture/restore, memory estimate, edit reset and nested history |
| Save button and download lifecycle | Project serialization, validation, import and extension |
| PNG download and button busy state | Full-resolution rendering and workspace resampling |
| Export disclosure and persistent Save button | Additional export actions such as PSD |

The Retouch module contains Distort, Clone stamp (including blend modes), face detection, editable vector masks, the portrait workspace renderer, `.portrait` projects, and PSD exchange. Existing project data stays in its original format. No project migration is necessary.

## Register and boot

Load `js/core.js`, the shell components, and your module scripts before the entry script. Module registration can precede its component registrations; all must finish before `start`.

```js
window.ImageEditor.registerModule({
  id: "my-tools",
  projectExtension: "my-image",
  accept: "image/*,.my-image",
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
      matches: file => /\.my-image$/i.test(file?.name || ""),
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

## Required module adapters

| Component | Contract |
| --- | --- |
| `workspace` | `natSize()` returns `{w,h}`; `fitWorkspace()` rebuilds the preview after loading or quality changes; `requestFullRender()` redraws edits. Maintain `state.workW`, `workH`, `srcData` and the view/overlay canvas dimensions. `srcData` is the unedited preview used by the P shortcut. Use `services.viewport.applyZoom()` after resizing. |
| `overlay` | `drawBrush()` redraws the tool overlay. The name is retained for compatibility; modules can draw handles, selections, or nothing. |
| `history` | `capture()`, `restore(snapshot)`, `bytes(snapshot)`, `reset()`. Optional `handleHistory(action)` returns true when a nested editor consumes undo/redo/reset. Shell stacks are limited to 15 entries and approximately 128 MiB. |
| `renderer` | Async `renderCanvas()` returns the rendered export canvas. PNG download belongs to the shell. Follow the current 4096-pixel longest-edge export limit reflected in Settings. |
| `project` | `snapshot()` returns JSON-serializable project data. Any import methods belong here as well; file handlers invoke them. The shell downloads the snapshot using `projectExtension`. |

## Optional module adapters and hooks

- `ui`: returned methods are exposed on `services.ui` alongside translation/status helpers. Optional `refresh()` is called on new images and language changes. Mount markup before shell UI starts so its static text enters the translation catalog.
- `controls`: instantiated by shell controls to bind module sidebar actions.
- `interaction`: instantiated by shell navigation after global handlers are installed. Tool keyboard handlers should ignore `event.defaultPrevented`. Space-drag/pan is owned by the shell; tool pointer handlers should return while `state.spaceDown` or `state.panning` is active. Leave global history and navigation shortcuts to the shell.
- `demo`: optional; without it the Demo button is hidden. Bind the Demo button in this component. `loadGeneratedDemo()` is retained for existing portrait integrations.
- `translateStatus(message, language)`: optional module-specific dynamic status translation; static translations remain in `messages-en.js` and `messages-fr.js`.

Common state fields (image, imageInfo, preview dimensions/data, language, quality, zoom, history, and navigation flags) belong to the shell. Use distinct names for module-owned state returned by `createState`; the Retouch module retains its existing flat fields for file and component compatibility.

For another module, replace the Retouch script/style tags with that module's files and change the module ID in the entry script. Runtime switching between modules is not implemented; reload the page to boot a different module. This avoids retaining listeners or edit state from the previous module.

## Verification

`node --test tests/editor.test.cjs` covers portrait behavior and boots a second independent fixture module **without loading Retouch code**. That fixture exercises image reset and filename, settings information, zoom, undo/redo/reset, project snapshot/load, and PNG export. `tests/browser-masks.html` loads the current shell and Retouch module for the browser regression suite.
