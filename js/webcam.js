"use strict";
window.ImageEditor.register("webcam", ({ state, dom, services, module }) => {
  const session = window.getEditorLiveSession(), filter = services["webcam-filter"];
  const { video, canvas } = session, ctx = canvas.getContext("2d");
  const working = document.createElement("canvas"), workingContext = working.getContext("2d");
  const math = window.editorTrackingMath;
  const client = {
    id: module.id, state, services, filter, run: 0,
    status: message => services.ui.setStatus(message),
    refresh() {
      const active = session.pending || !!session.stream;
      dom.$("webcamStart").disabled = active;
      dom.$("webcamStop").disabled = !active;
      dom.$("webcamCapture").disabled = session.pending || state.orig !== canvas || !state.srcData;
      filter.refresh(active);
    },
    initialize() {
      if (client.run === session.run) return;
      services["image-input"].setOriginal(canvas, { name: "Webcam", format: "Live camera" });
      filter.prepare();
      client.run = session.run;
    },
    render() {
      if (!state.workW || !state.workH) return;
      if (working.width !== state.workW || working.height !== state.workH) {
        working.width = state.workW; working.height = state.workH;
      }
      workingContext.drawImage(canvas, 0, 0, state.workW, state.workH);
      const image = workingContext.getImageData(0, 0, state.workW, state.workH);
      state.srcData = filter.base ? filter.base(image) : image;
      services.workspace.requestFullRender();
      services.overlay.drawBrush();
      filter.afterFrame?.();
    },
    resume() { return frame(session.generation); }
  };
  session.clients.set(module.id, client);
  session.ownerModule ||= module.id;

  function refresh() { client.refresh(); }
  function stop(message = "Camera stopped — the last frame is ready to edit or export.") {
    const wasRunning = session.pending || !!session.stream;
    session.generation++;
    session.requestGeneration++;
    clearTimeout(session.timer);
    session.timer = null;
    session.pending = false;
    session.stream?.getTracks().forEach(track => track.stop());
    session.stream = null;
    video.pause(); video.srcObject = null;
    if (wasRunning) for (const other of session.clients.values()) {
      if (session.current(other)) other.filter.stop?.();
    }
    (session.active?.services || services).ui.refresh();
    session.refresh();
    if (wasRunning && message) (session.active || client).status(message);
  }

  async function frame(token) {
    if (token !== session.generation || !session.stream || session.active !== client) return;
    const isCurrent = () => token === session.generation && !!session.stream && session.active === client && state.orig === canvas;
    try {
      if (video.readyState >= 2 && !document.hidden) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const needsFace = [...session.clients.values()].some(other => session.current(other) && other.filter.needsFace?.());
        const landmarks = needsFace ? await services["face-detector"].find(canvas) : null;
        if (!isCurrent()) return;
        let status;
        for (const other of session.clients.values()) if (session.current(other)) {
          const message = await other.filter.update(canvas, isCurrent, landmarks);
          if (other === client) status = message;
        }
        if (!isCurrent()) return;
        client.render();
        session.refresh();
        services.ui.setStatus(status);
      }
      if (isCurrent()) session.timer = setTimeout(() => frame(token), 66);
    } catch (error) {
      if (isCurrent()) stop("Camera filter failed: " + error.message + " — restart the camera to retry.");
    }
  }

  async function start() {
    if (session.pending || session.stream || services["image-input"].isOpening() || services["module-session"]?.isBusy()) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      services.ui.setStatus("Camera unavailable — open this editor on localhost or HTTPS in a browser with camera support."); return;
    }
    ++session.generation;
    const request = ++session.requestGeneration;
    session.pending = true; session.active = client;
    session.refresh();
    services.ui.setStatus("Starting camera… Allow camera access when your browser asks.");
    let acquired;
    try {
      acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } });
      if (request !== session.requestGeneration) { acquired.getTracks().forEach(track => track.stop()); return; }
      session.stream = acquired; video.srcObject = acquired;
      await video.play();
      if (request !== session.requestGeneration) { acquired.getTracks().forEach(track => track.stop()); return; }
      if (!video.videoWidth || !video.videoHeight) throw Error("The camera did not provide a video frame.");
      const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      session.run++;
      session.active.initialize();
      session.pending = false;
      for (const track of acquired.getTracks()) track.addEventListener("ended", () => {
        if (session.stream === acquired) stop("Camera disconnected — the last frame has been kept.");
      });
      session.refresh();
      session.active.status(session.active.filter.startingStatus);
      await session.active.resume();
    } catch (error) {
      acquired?.getTracks().forEach(track => track.stop());
      if (request === session.requestGeneration) stop(error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser and retry."
        : error.name === "NotFoundError" ? "No camera was found. Connect a camera and retry." : "Could not start camera: " + error.message);
    }
  }
  function applyRetouch(image) {
    const retouch = session.clients.get("retouch");
    return retouch && session.current(retouch) && retouch.state.dispX ? window.renderEditorRetouch(image, retouch.state) : image;
  }
  function beautyState() {
    const beauty = session.clients.get("beauty");
    return beauty && session.current(beauty) ? beauty.state : null;
  }
  const toReference = p => state.cameraTracking ? math.point(math.matrix(state.cameraTracking, state.workW, state.workH), p, true) : p;
  const toDisplay = p => state.cameraTracking ? math.point(math.matrix(state.cameraTracking, state.workW, state.workH), p) : p;
  function radiusScale() {
    const m = math.matrix(state.cameraTracking, state.workW, state.workH);
    return m ? 1 / Math.hypot(m.a, m.b) : 1;
  }
  function captureImage() {
    if (session.pending || state.orig !== canvas || !state.srcData) return null;
    // Copy the displayed pixels immediately, so detection and the next video
    // frame cannot change the image while it is being exported.
    const capture = document.createElement("canvas");
    capture.width = dom.view.width;
    capture.height = dom.view.height;
    capture.getContext("2d").drawImage(dom.view, 0, 0);
    services.export.downloadCanvas(capture, "webcam");
    return capture;
  }

  dom.$("webcamStart").addEventListener("click", start);
  dom.$("webcamCapture").addEventListener("click", captureImage);
  dom.$("webcamStop").addEventListener("click", () => stop());
  // The owner page keeps the stream alive while cached module panels are shown.
  refresh();
  return { start, stop, refresh, captureImage, forget: () => { session.run++; }, source: canvas, session, applyRetouch, beautyState, toReference, toDisplay, radiusScale,
    isActive: () => session.pending || !!session.stream,
    liveRetouch: () => { const other = session.clients.get("retouch"); return session.current(other) ? other : null; },
    switchTo: target => session.switchTo(target) };
});
