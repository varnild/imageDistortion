"use strict";
// Real DOM/canvas and same-origin module handoffs; no physical camera or model download.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const chromePath = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const injection = `<script nonce="webcam-fixture">
const webcamTestApi = window.ImageEditor;
window.ImageEditor = {...webcamTestApi, start(options) {
  window.webcamTestApp = webcamTestApi.start(options); return window.webcamTestApp;
}};
window.addEventListener("error", event => {
  document.documentElement.dataset.testError = event.message;
});
const originalAnchorClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function() {
  if (this.download && this.download.startsWith("webcam-")) {
    const owner = window.parent === window ? window : window.parent;
    owner.webcamDownloads.push({name: this.download, url: this.href}); return;
  }
  return originalAnchorClick.call(this);
};
if (window.parent === window) {
  window.webcamDownloads = [];
  window.webcamAcquisitions = 0; window.webcamStops = 0;
  Object.defineProperty(navigator, "mediaDevices", {value: {getUserMedia: async () => {
    webcamAcquisitions++;
    return {getTracks: () => [{stop() {webcamStops++;}, addEventListener() {}}]};
  }}});
  Object.defineProperties(HTMLVideoElement.prototype, {
    videoWidth: {get: () => 64}, videoHeight: {get: () => 48}, readyState: {get: () => 2},
    srcObject: {set() {}, get() {return null;}}, play: {value: async function() {}, writable: true}, pause: {value() {}}
  });
  const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
    if (source instanceof HTMLVideoElement) {
      const gradient = this.createLinearGradient(0, 0, this.canvas.width, 0);
      gradient.addColorStop(0, "#202020"); gradient.addColorStop(1, "#c0c0c0");
      this.fillStyle = gradient; this.fillRect(0, 0, this.canvas.width, this.canvas.height); return;
    }
    return originalDraw.call(this, source, ...args);
  };
}
</script>`;
const check = `<script nonce="webcam-fixture">
if (window.parent === window) (async () => {
  try {
    const app = window.webcamTestApp;
    let landmarks = Array.from({length: 478}, () => ({x: .5, y: .5}));
    landmarks[33] = {x: .3, y: .4}; landmarks[263] = {x: .7, y: .4};
    app.services["face-detector"].find = async () => landmarks;
    const session = app.services.webcam.session;
    const startup = new URL(window.location.href).searchParams.get("startup");
    let releaseStartup;
    if (startup === "permission") {
      const acquire = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
        releaseStartup = async () => resolve(await acquire());
      });
    } else if (startup === "playback") {
      HTMLVideoElement.prototype.play = () => new Promise(resolve => { releaseStartup = resolve; });
    }
    const starting = app.services.webcam.start();
    if (startup === "permission" || startup === "playback") {
      for (let count = 0; count < 10 && !releaseStartup; count++) await Promise.resolve();
      await clickModule(app.module.id === "retouch" ? "beauty" : "retouch");
      if (!session.pending) throw Error("Camera startup was lost while changing modules");
      await releaseStartup();
    }
    await starting;
    if (!app.services.webcam.isActive()) throw Error(app.state.lastStatus);
    const original = session.stream;
    // A previous static-image handoff must not restore a PSD inside live panels.
    const priorSessionURL = new URL(window.location.href);
    priorSessionURL.searchParams.set("session", "previous-image-session");
    window.history.replaceState(null, "", priorSessionURL.href);
    const cameraAtTop = !!(document.getElementById("webcamStart").compareDocumentPosition(document.getElementById("moduleNav")) & Node.DOCUMENT_POSITION_FOLLOWING);
    async function clickModule(target) {
      const panel = session.frames.get(session.active.id);
      const ownerDocument = panel ? panel.contentDocument : document;
      const link = [...ownerDocument.querySelectorAll("#moduleNav a")].find(link => new URL(link.href).searchParams.get("module") === target);
      if (!link) throw Error("Missing module link: " + target);
      const bounds = link.getBoundingClientRect();
      let x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
      let parentFrame = ownerDocument.defaultView.frameElement;
      while (parentFrame) {
        const offset = parentFrame.getBoundingClientRect();
        x += offset.left; y += offset.top;
        parentFrame = parentFrame.ownerDocument.defaultView.frameElement;
      }
      const clickId = (window.webcamClickSequence || 0) + 1;
      window.webcamClickSequence = clickId;
      window.webcamTestClick(JSON.stringify({x, y, id: clickId}));
      for (let count = 0; count < 400; count++) {
        await new Promise(resolve => setTimeout(resolve, 20));
        if (window.webcamLastClick === clickId && !session.switching) break;
      }
      if (session.active.id !== target) throw Error("Module link failed: " + app.state.lastStatus);
    }
    if (session.active.id !== "retouch") await clickModule("retouch");
    const retouch = session.clients.get("retouch");
    retouch.services.history.pushHistory();
    retouch.state.dispX[24 * 64 + 32] = 3;
    await clickModule("beauty");
    const beauty = session.clients.get("beauty");
    const beautyPanel = session.frames.get("beauty");
    const beautyDocument = beautyPanel?.contentDocument || document;
    const visibleBeauty = !beautyDocument.querySelector(".editor-layout").inert
      && !!beautyDocument.getElementById("beautyNatural")
      && beautyDocument.querySelector('#moduleNav a[aria-current="page"]').textContent === "Beauty"
      && (!beautyPanel || (!beautyPanel.hidden && beautyPanel.getBoundingClientRect().width > 0));
    beauty.state.beautyAuto.settings.brightness = .25;
    const composite = beauty.services.webcam.applyRetouch(retouch.state.srcData);
    const compositeChanged = composite.data.some((value, i) => value !== retouch.state.srcData.data[i]);
    const project = beauty.services.project.snapshot();
    const layersSaved = retouch.services.project.decode(project.workspace.x, 64 * 48).some(value => value !== 0)
      && project.beauty.automatic.settings.brightness === .25;
    const captureDocument = session.frames.get(session.active.id)?.contentDocument || document;
    const expectedCapture = captureDocument.getElementById("view").toDataURL("image/png");
    beauty.services.export.downloadCanvas = (canvas, prefix) => {
      webcamDownloads.push({name: prefix + "-fixture.png", url: canvas.toDataURL("image/png")});
    };
    captureDocument.getElementById("webcamCapture").click();
    const captureMatches = webcamDownloads.length === 1 && webcamDownloads[0].url === expectedCapture
      && /^webcam-.*[.]png$/.test(webcamDownloads[0].name) && session.stream === original && webcamStops === 0;
    const detectorShared = beauty.services["face-detector"] === retouch.services["face-detector"];
    await clickModule("retouch");
    const noStops = webcamStops === 0, sameStream = session.stream === original;
    const retained = retouch.state.dispX[24 * 64 + 32] === 3 && beauty.state.beautyAuto.settings.brightness === .25;
    retouch.services.history.undo();
    const undone = retouch.state.dispX.every(value => value === 0);
    retouch.services.history.redo();
    const redone = retouch.state.dispX[24 * 64 + 32] === 3;
    retouch.services.webcam.stop();
    const frozen = retouch.state.cameraTracking === null && !retouch.services.webcam.isActive();
    document.body.dataset.webcamResult = JSON.stringify({sameStream, retained, noStops, detectorShared,
      compositeChanged, layersSaved, captureMatches, cameraAtTop, visibleBeauty, undone, redone, frozen, acquisitions: webcamAcquisitions, stops: webcamStops});
  } catch (error) { document.body.dataset.webcamResult = JSON.stringify({error: error.stack}); }
})();
</script>`;

function serve(request, response) {
  const url = new URL(request.url, "http://localhost");
  if (url.pathname === "/__webcam_test") {
    const html = fs.readFileSync(path.join(root, "photo-distortion-editor.html"), "utf8")
      .replace('<script src="photo-distortion-editor.js"></script>', injection + '<script src="photo-distortion-editor.js"></script>' + check);
    response.writeHead(200, {"Content-Type": "text/html", "Content-Security-Policy": "default-src 'self'; script-src 'self' 'nonce-webcam-fixture' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'"}); response.end(html); return;
  }
  const filename = path.resolve(root, "." + decodeURIComponent(url.pathname));
  if (!filename.startsWith(root + path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()) {
    response.writeHead(404); response.end(); return;
  }
  const types = {".js": "text/javascript", ".css": "text/css", ".html": "text/html"};
  response.writeHead(200, {"Content-Type": types[path.extname(filename)] || "application/octet-stream"});
  fs.createReadStream(filename).pipe(response);
}

test("live modules share one stream and detector, retain layers and history, and compose their effects", {
  timeout: 45000, skip: !fs.existsSync(chromePath) && "Set CHROME_BIN to a Chrome/Chromium executable."
}, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sebasphot-webcam-"));
  const server = http.createServer(serve);
  let chrome, ws;
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    chrome = spawn(chromePath, ["--headless", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + directory], {stdio: ["ignore", "ignore", "pipe"]});
    let stderr = "";
    const endpoint = await new Promise((resolve, reject) => {
      chrome.stderr.on("data", data => {
        stderr += data;
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) resolve(match[1]);
      });
      chrome.on("error", reject);
      chrome.on("exit", () => reject(Error(stderr)));
    });
    ws = new WebSocket(endpoint);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, {once: true}); ws.addEventListener("error", reject, {once: true}); });
    let sequence = 0;
    const testClicks = [];
    const pending = new Map();
    ws.addEventListener("message", ({data}) => {
      const message = JSON.parse(data);
      if (message.method === "Runtime.bindingCalled" && message.params.name === "webcamTestClick") {
        const click = JSON.parse(message.params.payload), sid = message.sessionId;
        testClicks.push((async () => {
          await call("Input.dispatchMouseEvent", {type: "mouseMoved", x: click.x, y: click.y}, sid);
          await call("Input.dispatchMouseEvent", {type: "mousePressed", x: click.x, y: click.y, button: "left", buttons: 1, clickCount: 1}, sid);
          await call("Input.dispatchMouseEvent", {type: "mouseReleased", x: click.x, y: click.y, button: "left", buttons: 0, clickCount: 1}, sid);
          await call("Runtime.evaluate", {expression: "window.webcamLastClick=" + click.id}, sid);
        })());
      }
      if (!message.id) return;
      const item = pending.get(message.id); pending.delete(message.id);
      message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result);
    });
    const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++sequence; pending.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params, ...(sessionId ? {sessionId} : {})}));
    });
    const fixture = path.join(directory, "webcam-fixture.html");
    const base = pathToFileURL(root + path.sep).href;
    const fileHTML = fs.readFileSync(path.join(root, "photo-distortion-editor.html"), "utf8")
      .replace("<head>", '<head><base href="' + base + '">')
      .replace('<script src="photo-distortion-editor.js"></script>', injection + '<script src="photo-distortion-editor.js"></script>' + check);
    fs.writeFileSync(fixture, fileHTML);
    for (const transport of ["file", "http"]) for (const initial of ["retouch", "beauty"]) for (const startup of ["ready", "permission", "playback"]) {
      const {targetId} = await call("Target.createTarget", {url: "about:blank"});
      const {sessionId} = await call("Target.attachToTarget", {targetId, flatten: true});
      await call("Page.enable", {}, sessionId);
      await call("Runtime.enable", {}, sessionId);
      await call("Runtime.addBinding", {name: "webcamTestClick"}, sessionId);
      const url = transport === "file" ? pathToFileURL(fixture).href + "?module=" + initial : "http://127.0.0.1:" + port + "/__webcam_test?module=" + initial;
      await call("Page.navigate", {url: url + "&startup=" + startup}, sessionId);
      let result;
      for (let attempt = 0; attempt < 150; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        const value = await call("Runtime.evaluate", {expression: "document.body?.dataset.webcamResult", returnByValue: true}, sessionId);
        if (value.result.value) { result = JSON.parse(value.result.value); break; }
      }
      assert.ok(result, "Browser check timed out starting in " + initial);
      assert.equal(result.error, undefined, result.error);
      for (const key of ["sameStream", "retained", "noStops", "detectorShared", "compositeChanged", "layersSaved", "captureMatches", "cameraAtTop", "visibleBeauty", "undone", "redone", "frozen"]) {
        assert.equal(result[key], true, initial + ": " + key);
      }
      assert.equal(result.acquisitions, 1);
      assert.equal(result.stops, 1);
      await call("Target.closeTarget", {targetId});
    }
    await Promise.all(testClicks);
    await call("Browser.close");
  } finally {
    ws?.close();
    chrome?.kill();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    if (chrome && chrome.exitCode === null && chrome.signalCode === null) await new Promise(resolve => chrome.once("exit", resolve));
    fs.rmSync(directory, {recursive: true, force: true, maxRetries: 10, retryDelay: 100});
  }
});
