"use strict";
/* overlay: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.registerModuleComponent("retouch", "overlay", ({ state, dom, services }) => {
  const { bctx, overlay, view } = dom;

  function drawBrush() {
    services.ui.syncDetectBtn();
    bctx.clearRect(0, 0, overlay.width, overlay.height);
    if (state.maskSession) { services.masks.draw(); return; }
    if (state.tool !== "clone") services.features.drawFeatures();
    if (!state.orig) return;
    const rect = view.getBoundingClientRect();
    const k = overlay.width / Math.max(1, rect.width);

    // The guide sits beyond the eye hit area, where a drag can start.
    if (state.tool === "clone" && state.cloneSource) {
      const hover = services.webcam?.toReference({ x: state.hoverX, y: state.hoverY });
      const stored = state.cloneOffset && state.hoverX >= 0 ? {x:(hover?.x ?? state.hoverX)+state.cloneOffset.x,y:(hover?.y ?? state.hoverY)+state.cloneOffset.y} : state.cloneSource;
      const source = services.webcam?.toDisplay(stored) || stored;
      bctx.beginPath(); bctx.moveTo(source.x-8*k,source.y); bctx.lineTo(source.x+8*k,source.y);
      bctx.moveTo(source.x,source.y-8*k); bctx.lineTo(source.x,source.y+8*k);
      bctx.strokeStyle="#ffd166"; bctx.lineWidth=Math.max(1,k); bctx.stroke();
    }
    const anchor = state.tool === "clone" ? null : services.features.selectedFeatureAnchor();
    if (anchor) {
      for (const i of state.selectedFeatures) {
        if (i === state.activeFeature) continue;
        const other = services.features.featureWorkPoints(state.features[i]);
        const otherCenter = { x: other.reduce((sum, p) => sum + p.x, 0) / other.length, y: other.reduce((sum, p) => sum + p.y, 0) / other.length };
        const otherRadius = Math.max(...other.map(p => Math.hypot(p.x - otherCenter.x, p.y - otherCenter.y))) + Math.max(10, state.workW * 0.012) + 10 * k;
        bctx.save(); bctx.setLineDash([4 * k, 5 * k]);
        bctx.beginPath(); bctx.arc(otherCenter.x, otherCenter.y, otherRadius, 0, Math.PI * 2);
        bctx.lineWidth = Math.max(1, 1.5 * k); bctx.strokeStyle = "rgba(255,209,102,.8)"; bctx.stroke(); bctx.restore();
      }
      const pts = services.features.featureWorkPoints(state.features[state.activeFeature]);
      const eyeRadius = Math.max(...pts.map(p => Math.hypot(p.x - anchor.x, p.y - anchor.y)));
      const guideRadius = eyeRadius + Math.max(10, state.workW * 0.012) + 10 * k;
      bctx.save();
      bctx.setLineDash([4 * k, 5 * k]);
      bctx.beginPath();
      bctx.arc(anchor.x, anchor.y, guideRadius, 0, Math.PI * 2);
      bctx.lineWidth = Math.max(1, 1.5 * k);
      bctx.strokeStyle = "rgba(255,209,102,.8)";
      bctx.stroke();
      bctx.restore();
      const arm = Math.max(7, 9 * k), gap = Math.max(3, 4 * k);
      bctx.beginPath();
      bctx.moveTo(anchor.x - arm, anchor.y); bctx.lineTo(anchor.x - gap, anchor.y);
      bctx.moveTo(anchor.x + gap, anchor.y); bctx.lineTo(anchor.x + arm, anchor.y);
      bctx.moveTo(anchor.x, anchor.y - arm); bctx.lineTo(anchor.x, anchor.y - gap);
      bctx.moveTo(anchor.x, anchor.y + gap); bctx.lineTo(anchor.x, anchor.y + arm);
      bctx.lineWidth = Math.max(1.5, 2 * k);
      bctx.strokeStyle = "#ffd166";
      bctx.stroke();
      bctx.beginPath();
      bctx.arc(anchor.x, anchor.y, Math.max(2, 3 * k), 0, Math.PI * 2);
      bctx.fillStyle = "#ffd166";
      bctx.fill();

      // Small dot at the cursor so its position is still visible while anchored.
      if (state.hoverX >= 0) {
        bctx.beginPath();
        bctx.arc(state.hoverX, state.hoverY, Math.max(2, 3 * k), 0, Math.PI * 2);
        bctx.fillStyle = "rgba(91,140,255,.9)";
        bctx.fill();
      }
      return;
    }

    if (state.hoverX < 0 || (state.tool === "clone" && state.altDown && !state.spaceDown)) return;
    bctx.beginPath();
    bctx.arc(state.hoverX, state.hoverY, Math.max(3, state.radius * k), 0, Math.PI * 2);
    bctx.lineWidth = Math.max(1, 1.5 * k);
    bctx.strokeStyle = "rgba(91,140,255,.95)";
    bctx.stroke();
    bctx.fillStyle = "rgba(91,140,255,.07)";
    bctx.fill();
  }

  return { drawBrush };
});
