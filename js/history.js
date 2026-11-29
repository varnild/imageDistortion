"use strict";
// The shell owns history policy; each module supplies its edit snapshots.
window.ImageEditor.register("history", ({ state, services, module }) => {
  const adapter = module.create("history");
  const HISTORY_BYTES_MAX = 128 * 1024 * 1024, HISTORY_MAX = 15;
  function saveState(stack) {
    stack.push(adapter.capture());
    let bytes = stack.reduce((sum, item) => sum + adapter.bytes(item), 0);
    while (stack.length > 1 && (stack.length > HISTORY_MAX || bytes > HISTORY_BYTES_MAX)) bytes -= adapter.bytes(stack.shift());
  }
  function pushHistory() {
    if (!state.orig) return;
    state.redoHistory = [];
    saveState(state.history);
  }
  function undo() {
    if (adapter.handleHistory?.("undo")) return;
    const item = state.history.pop();
    if (item === undefined) { services.ui.setStatus("Nothing to undo."); return; }
    saveState(state.redoHistory); adapter.restore(item); services.ui.setStatus("Undone.");
  }
  function redo() {
    if (adapter.handleHistory?.("redo")) return;
    const item = state.redoHistory.pop();
    if (item === undefined) { services.ui.setStatus("Nothing to redo."); return; }
    saveState(state.history); adapter.restore(item); services.ui.setStatus("Redone.");
  }
  function reset() {
    if (!state.orig || adapter.handleHistory?.("reset")) return;
    pushHistory(); adapter.reset(); services.ui.setStatus("Reset to original.");
  }
  return { pushHistory, saveState, restoreState: adapter.restore, undo, redo, reset };
});
