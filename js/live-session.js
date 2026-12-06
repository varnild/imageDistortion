"use strict";
/* The top page owns one camera and detector. Cached module panels keep their
   editable state and share that stream without navigation or reacquisition. */
window.getEditorLiveSession = function () {
  try {
    if (window.parent !== window && window.parent?.editorLiveSession) return window.parent.editorLiveSession;
  } catch (_) { /* A standalone editor can also run inside an unrelated frame. */ }
  if (window.editorLiveSession) return window.editorLiveSession;
  const session = {
    video: document.createElement("video"), canvas: document.createElement("canvas"),
    stream: null, pending: false, generation: 0, requestGeneration: 0, run: 0, timer: null, active: null,
    clients: new Map(), frames: new Map(), owner: window, ownerModule: null, switching: false,
    // srcdoc inherits the owner's origin, including when opened as a local file.
    // Capture once, before any live panels are added, to avoid nesting panels.
    template: document.documentElement.outerHTML,
    refresh() { for (const client of this.clients.values()) client.refresh(); },
    current(client) { return !!client && this.clients.get(client.id) === client && client.run === this.run; },
    show(client) {
      const layout = document.querySelector(".editor-layout");
      if (layout) layout.inert = client.id !== this.ownerModule;
      for (const [id, frame] of this.frames) frame.hidden = id !== client.id;
    },
    async switchTo(target) {
      if (this.switching || (!this.stream && !this.pending) || target === this.active?.id) return false;
      if (!window.ImageEditor.listModules().some(item => item.id === target)) return false;
      this.switching = true;
      this.active.status("Switching live module — camera stays on…");
      const previous = this.active;
      this.generation++;
      clearTimeout(this.timer);
      previous.state.dragging = false;
      previous.state.cloneStroke = null;
      previous.state.peekDown = false;
      let createdFrame = null;
      try {
        let next = this.clients.get(target);
        if (!next) {
          const frame = document.createElement("iframe");
          createdFrame = frame;
          frame.className = "live-module-panel";
          frame.hidden = true;
          frame.title = window.ImageEditor.listModules().find(item => item.id === target).title + " editor";
          this.frames.set(target, frame);
          const loaded = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error("The selected module took too long to load.")), 15000);
            frame.addEventListener("load", () => {
              clearTimeout(timeout);
              const client = this.clients.get(target);
              if (client) resolve(client); else reject(Error("The selected module could not load."));
            }, { once: true });
            frame.addEventListener("error", () => { clearTimeout(timeout); reject(Error("The selected module could not load.")); }, { once: true });
          });
          // srcdoc inherits the parent's base URL; keep the panel free of
          // inline scripts and base elements for the hosted CSP.
          frame.dataset.editorModule = target;
          frame.srcdoc = this.template;
          document.body.append(frame);
          next = await loaded;
        }
        this.active = next;
        // Fit and render only after the panel has a real, visible viewport.
        this.show(next);
        if (!this.pending) {
          next.initialize();
          next.render();
          next.resume();
        } else {
          next.status("Starting camera… You can allow access in this module.");
        }
        this.refresh();
        return true;
      } catch (error) {
        if (createdFrame) {
          createdFrame.remove();
          this.frames.delete(target);
          this.clients.delete(target);
        }
        this.active = previous;
        this.show(previous);
        if (!this.pending) previous.resume();
        previous.status("Could not switch live modules: " + error.message);
        return false;
      } finally { this.switching = false; }
    }
  };
  session.video.muted = true;
  session.video.playsInline = true;
  window.addEventListener("pagehide", () => {
    session.generation++;
    session.requestGeneration++;
    clearTimeout(session.timer);
    session.stream?.getTracks().forEach(track => track.stop());
    session.stream = null;
    window.editorFaceDetector?.close();
  });
  window.editorLiveSession = session;
  return session;
};
