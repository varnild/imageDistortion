"use strict";
const requestedModule=window.editorLiveModule || (window.location?new URL(window.location.href).searchParams.get("module"):null);
window.ImageEditor.start({module:window.ImageEditor.listModules().some(m=>m.id===requestedModule)?requestedModule:"retouch"});
