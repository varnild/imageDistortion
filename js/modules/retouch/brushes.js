"use strict";
/* brushes: editor component. Shared data lives in state; cross-component calls use services. */
window.ImageEditor.registerModuleComponent("retouch", "brushes", ({ state, dom, services }) => {
  const { view } = dom;

  function applyDrag(x, y, dx, dy) {
    if (!state.selectedFeatures.size && state.mode === "density") {
      const distance = Math.hypot(dx, dy);
      const r = Math.max(4, state.radius * (services.webcam?.radiusScale() || 1) * state.workW / Math.max(1, view.getBoundingClientRect().width));
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, r * 0.2)));
      for (let i = 1; i <= steps; i++) paintTone(x - dx + dx * i / steps, y - dy + dy * i / steps, r);
      return;
    }
    const gestureAnchor = services.features.selectedFeatureAnchor();
    if (state.selectedFeatures.size > 1 && gestureAnchor) {
      const primary = state.activeFeature;
      for (const i of state.selectedFeatures) {
        state.activeFeature = i;
        applyDragRegion(x, y, dx, dy, gestureAnchor);
      }
      state.activeFeature = primary;
    } else {
      applyDragRegion(x, y, dx, dy, gestureAnchor);
    }
  }

  function paintTone(cx, cy, r) {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(state.workW - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(state.workH - 1, Math.ceil(cy + r));
    const amount = (state.darkenStroke ? -1 : 1) * state.strength * 0.008;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = Math.hypot(x - cx, y - cy) / r;
      if (t >= 1) continue;
      const i = y * state.workW + x;
      state.tone[i] = Math.max(-1, Math.min(1, state.tone[i] + amount * (1 - 3 * t * t + 2 * t * t * t)));
    }
    services.workspace.renderRegion(x0, y0, x1, y1);
  }

  function applyDragRegion(x, y, dx, dy, gestureAnchor) {
    if (state.maskSession) return;
    const W = state.workW, H = state.workH;
    const rect = view.getBoundingClientRect();
    const r = Math.max(4, state.radius * (services.webcam?.radiusScale() || 1) * W / Math.max(1, rect.width));

    // Selected-eye gestures are measured at the cursor and applied around the eye.
    const anchor = services.features.selectedFeatureAnchor();
    const cx = anchor ? anchor.x : x;
    const cy = anchor ? anchor.y : y;
    const vx = x - (gestureAnchor ? gestureAnchor.x : cx), vy = y - (gestureAnchor ? gestureAnchor.y : cy);
    const denom = Math.max(Math.hypot(vx, vy), r * 0.1);
    const radial = (dx * vx + dy * vy) / denom;
    const angular = (vx * dy - vy * dx) / (denom * denom);

    const x0 = anchor ? 0 : Math.max(0, Math.floor(cx - r)), x1 = anchor ? W - 1 : Math.min(W - 1, Math.ceil(cx + r));
    const y0 = anchor ? 0 : Math.max(0, Math.floor(cy - r)), y1 = anchor ? H - 1 : Math.min(H - 1, Math.ceil(cy + r));
    const r2 = r * r, invR = 1 / r;

    // Region mask: when an eye is selected, only distort pixels within ~2–3× the
    // eye's radius of its contour, fading outward from the contour. No selection → no mask.
    let maskPts = null, maskRange = 0;
    if (state.activeFeature >= 0 && state.activeFeature < state.features.length) {
      const pts = services.features.featureWorkPoints(state.features[state.activeFeature]);
      if (pts.length >= 3) {
        let mcx = 0, mcy = 0;
        for (const p of pts) { mcx += p.x; mcy += p.y; }
        mcx /= pts.length; mcy /= pts.length;
        let R = 0;
        for (const p of pts) R = Math.max(R, Math.hypot(p.x - mcx, p.y - mcy));
        if (R > 0) { maskPts = pts; maskRange = 2.5 * R; }
      }
    }
    const coverage = state.activeFeature >= 0 ? services.masks.coverage(state.activeFeature) : null;
    const tmpPt = { x: 0, y: 0 };

    for (let py = y0; py <= y1; py++) {
      const ddy = py - cy, ddy2 = ddy * ddy;
      let idx = py * W + x0;
      for (let px = x0; px <= x1; px++, idx++) {
        const ddx = px - cx;
        const d2 = ddx * ddx + ddy2;
        if (!coverage && d2 >= r2) continue;
        const t = Math.sqrt(d2) * invR;
        let s = coverage ? 1 : 1 - 3 * t * t + 2 * t * t * t;   // 1 at center → 0 at edge
        if (coverage) {
          s *= coverage[idx * 4 + 3] / 255;
          if (!s) continue;
        } else if (maskPts) {
          tmpPt.x = px; tmpPt.y = py;
          let dmin = Infinity;
          for (let j = 0; j < maskPts.length; j++) {
            const dd = services.geometry.distToSeg(tmpPt, maskPts[j], maskPts[(j + 1) % maskPts.length]);
            if (dd < dmin) dmin = dd;
          }
          if (dmin >= maskRange) continue;   // outside the eye region — no distortion
          s *= 1 - dmin / maskRange;         // fade outward from the contour
          if (s <= 0) continue;
        }
        if (anchor) {
          // renderRegion samples at position minus displacement, so these signs
          // move the visible image in the same direction as the gesture.
          const gain = state.strength * s;
          state.dispX[idx] += (radial * ddx / r - angular * ddy) * gain;
          state.dispY[idx] += (radial * ddy / r + angular * ddx) * gain;
        } else if (state.mode === "swirl") {
          // Normal, cursor-centered swirl when no eye is selected.
          const ang = -2.5 * state.strength * (dx * ddy - dy * ddx) / r2 * s;
          state.dispX[idx] += -ddy * ang;
          state.dispY[idx] += ddx * ang;
        } else {
          const amt = s * state.strength * (state.mode === "pull" ? 1 : -1);
          state.dispX[idx] += dx * amt;
          state.dispY[idx] += dy * amt;
        }
      }
    }
    services.workspace.renderRegion(x0, y0, x1, y1);   // only the brush area changed
  }

  function startClone(p, sample) {
    if (sample) {
      state.cloneSource = { ...p }; state.cloneOffset = null;
      services.ui.setStatus("Clone source set. Drag to paint.");
      return false;
    }
    if (!state.cloneSource) { services.ui.setStatus("Alt/Option-click to choose a clone source first."); return false; }
    services.workspace.requestFullRender();
    services.history.pushHistory();
    if (!state.cloneOffset || !dom.$("cloneAligned").checked) state.cloneOffset = { x: state.cloneSource.x-p.x, y: state.cloneSource.y-p.y };
    state.cloneStroke = state.outData.data.slice();
    if (!state.clone) state.clone = Array.from({length:4}, () => new Float32Array(state.workW*state.workH));
    if (state.cameraTracking?.mode !== "face") cloneDrag(p.x, p.y, 0, 0);
    return true;
  }
  function cloneDrag(x, y, dx, dy) {
    if (!state.cloneStroke) return;
    const W=state.workW, H=state.workH;
    const r=Math.max(1, state.radius*(services.webcam?.radiusScale() || 1)*W/Math.max(1, view.getBoundingClientRect().width));
    const steps=Math.max(1, Math.ceil(Math.hypot(dx,dy)/Math.max(.5,r*.15)));
    const opacity=Number(dom.$("cloneOpacity").value)/100, hard=Number(dom.$("cloneHardness").value)/100;
    const blend = dom.$("cloneBlend").value;
    for(let step=1;step<=steps;step++) {
      const cx=x-dx+dx*step/steps, cy=y-dy+dy*step/steps;
      for(let py=Math.max(0,Math.floor(cy-r));py<=Math.min(H-1,Math.ceil(cy+r));py++) {
        for(let px=Math.max(0,Math.floor(cx-r));px<=Math.min(W-1,Math.ceil(cx+r));px++) {
          const t=Math.hypot(px-cx,py-cy)/r;
          if(t>=1)continue;
          const sx=Math.round(px+state.cloneOffset.x), sy=Math.round(py+state.cloneOffset.y);
          if(sx<0||sy<0||sx>=W||sy>=H)continue;
          const j=(sy*W+sx)*4, i=py*W+px;
          const edge=t<=hard?1:1-(t-hard)/Math.max(.0001,1-hard);
          const a=opacity*edge*edge*(3-2*edge)*state.cloneStroke[j+3]/255;
          for(let ch=0;ch<3;ch++) {
            const source = state.cloneStroke[j+ch], target = state.cloneStroke[i*4+ch];
            let color = source;
            if (blend === "multiply") color = source * target / 255;
            else if (blend === "screen") color = 255 - (255-source) * (255-target) / 255;
            else if (blend === "darken") color = Math.min(source, target);
            else if (blend === "lighten") color = Math.max(source, target);
            const targetAlpha = state.cloneStroke[i*4+3] / 255;
            color = source * (1-targetAlpha) + color * targetAlpha;
            state.clone[ch][i]=color*a+state.clone[ch][i]*(1-a);
          }
          state.clone[3][i]=a+state.clone[3][i]*(1-a);
        }
      }
    }
    services.workspace.renderRegion(Math.floor(Math.min(x,x-dx)-r),Math.floor(Math.min(y,y-dy)-r),Math.ceil(Math.max(x,x-dx)+r),Math.ceil(Math.max(y,y-dy)+r));
  }

  function gesture(operation, x, y, dx, dy) {
    const p = services.webcam?.toReference({ x, y }) || (!state.cameraTracking ? { x, y } : null);
    const previous = services.webcam?.toReference({ x: x - dx, y: y - dy }) || (!state.cameraTracking ? { x: x - dx, y: y - dy } : null);
    if (!p || !previous) return;
    operation(p.x, p.y, p.x - previous.x, p.y - previous.y);
  }
  function cloneStart(p, sample) {
    const point = services.webcam?.toReference(p) || (!state.cameraTracking ? p : null);
    if (!point) return false;
    const started = startClone(point, sample);
    if (started && state.cameraTracking?.mode === "face") {
      // Clone strokes sample the current displayed frame in reference coordinates.
      const raw = state.outData.data, m = window.editorTrackingMath.matrix(state.cameraTracking, state.workW, state.workH);
      const channels = Array.from({ length: 4 }, (_, c) => Float32Array.from({ length: state.workW * state.workH }, (_, i) => raw[i * 4 + c]));
      for (let y = 0; y < state.workH; y++) for (let x = 0; x < state.workW; x++) {
        const source = window.editorTrackingMath.point(m, { x, y });
        for (let c = 0; c < 4; c++) state.cloneStroke[(y * state.workW + x) * 4 + c] = window.editorTrackingMath.sample(channels[c], state.workW, state.workH, source.x, source.y);
      }
    }
    if (started && state.cameraTracking?.mode === "face") cloneDrag(point.x, point.y, 0, 0);
    return started;
  }
  return { applyDrag: (x, y, dx, dy) => gesture(applyDrag, x, y, dx, dy), paintTone, applyDragRegion,
    startClone: cloneStart, cloneDrag: (x, y, dx, dy) => gesture(cloneDrag, x, y, dx, dy) };

});
