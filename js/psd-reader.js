"use strict";
const sharedPsdWorkerUrl = typeof document.currentScript?.src === "string" ? new URL("modules/retouch/psd-worker.js", document.currentScript.src).href : "js/modules/retouch/psd-worker.js";
window.ImageEditor.register("psd-reader", () => {
  const workerUrl = sharedPsdWorkerUrl;
  let localBundlePromise;
  function localWorkerSource() {
    if (window.imageEditorPsdWorker) return Promise.resolve(window.imageEditorPsdWorker);
    if (localBundlePromise) return localBundlePromise;
    localBundlePromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const scriptUrl = new URL("../../vendor/psd-worker-local.js", new URL(workerUrl, document.baseURI));
      const finish = error => {
        clearTimeout(timer);
        script.remove();
        if (error) reject(error); else resolve(window.imageEditorPsdWorker);
      };
      const timer = setTimeout(() => finish(Error("Loading the local PSD worker timed out.")), 15000);
      script.addEventListener("load", () => finish(typeof window.imageEditorPsdWorker === "function" ? null : Error("Invalid local PSD worker bundle.")));
      script.addEventListener("error", () => finish(Error("Could not load the bundled PSD worker.")));
      script.src = scriptUrl.href;
      document.head.append(script);
    }).catch(error => { localBundlePromise = null; throw error; });
    return localBundlePromise;
  }
  async function parseInWorker(buffer) {
    let sourceUrl = workerUrl, blobUrl;
    // file:// workers cannot load a script from an opaque origin. A local script
    // tag loads an inert function containing the parser; only the worker runs it.
    if (new URL(workerUrl, document.baseURI || "http://localhost/").protocol === "file:") {
      const factory = await localWorkerSource();
      blobUrl = URL.createObjectURL(new Blob(["(", factory.toString(), ")();"], {type:"text/javascript"}));
      sourceUrl = blobUrl;
    }
    return new Promise((resolve, reject) => {
      let worker, timer;
      const finish = (error, doc) => {
        clearTimeout(timer);
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        if (worker) {
          worker.onmessage = worker.onerror = worker.onmessageerror = null;
          worker.terminate();
        }
        if (error) reject(error); else resolve(doc);
      };
      try {
        worker = new Worker(sourceUrl);
        timer = setTimeout(() => finish(Error("PSD parsing timed out after 15 seconds.")), 15000);
        worker.onerror = event => { event.preventDefault?.(); finish(Error("PSD worker failed. Try reopening the file; if your browser blocks workers, serve the editor over HTTP.")); };
        worker.onmessageerror = () => finish(Error("Could not read PSD worker output."));
        worker.onmessage = ({data}) => {
          if (!data?.ok) { finish(Error(data?.error || "Could not parse PSD.")); return; }
          finish(null, data.doc);
        };
        // Transfer ownership instead of duplicating the input's memory.
        worker.postMessage(buffer, [buffer]);
      } catch (error) { finish(error); }
    });
  }
  return {parse:parseInWorker};
});
