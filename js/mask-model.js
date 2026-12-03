"use strict";
window.ImageEditor.register("mask-model", () => {
  const clone=x=>structuredClone(x);
  const node=p=>({x:p.x,y:p.y,in:{x:p.x,y:p.y},out:{x:p.x,y:p.y}});
  // Least-squares cubic fitting follows the measured eyelid rather than using
  // generic oval tangents. The corners and lid apices remain exact anchors.
  function fitControls(samples) {
    const a = samples[0], b = samples[samples.length - 1];
    const lengths = [0];
    for (let j = 1; j < samples.length; j++) lengths.push(lengths[j-1] + Math.hypot(samples[j].x-samples[j-1].x, samples[j].y-samples[j-1].y));
    let aa=0, ab=0, bb=0, ax=0, ay=0, bx=0, by=0;
    samples.forEach((p,j) => {
      const t=lengths[j]/(lengths.at(-1)||1), u=1-t;
      const f=3*u*u*t, g=3*u*t*t;
      const x=p.x-u*u*u*a.x-t*t*t*b.x, y=p.y-u*u*u*a.y-t*t*t*b.y;
      aa+=f*f;ab+=f*g;bb+=g*g;ax+=f*x;ay+=f*y;bx+=g*x;by+=g*y;
    });
    const det=aa*bb-ab*ab;
    if(det<1e-9)return [{x:a.x+(b.x-a.x)/3,y:a.y+(b.y-a.y)/3},{x:a.x+2*(b.x-a.x)/3,y:a.y+2*(b.y-a.y)/3}];
    return [{x:(ax*bb-bx*ab)/det,y:(ay*bb-by*ab)/det},{x:(bx*aa-ax*ab)/det,y:(by*aa-ay*ab)/det}];
  }
  function eyeNodes(feature) {
    const pts=feature.pts, corner=feature.eyeCornerIndex ?? 3;
    const a=pts[0], b=pts[corner], dx=b.x-a.x, dy=b.y-a.y;
    const distance=p=>Math.abs(dx*(p.y-a.y)-dy*(p.x-a.x));
    const apex=(start,end)=>{let best=start;for(let j=start+1;j<end;j++)if(distance(pts[j])>distance(pts[best]))best=j;return best;};
    const indices=[0,apex(1,corner),corner,apex(corner+1,pts.length)];
    const nodes=indices.map(j=>node(pts[j]));
    nodes.forEach((p,j)=>{
      const end=j===3?pts.length:indices[j+1];
      const samples=pts.slice(indices[j],end+1);
      if(j===3)samples.push(pts[0]);
      const [out, incoming]=fitControls(samples);p.out=out;nodes[(j+1)%4].in=incoming;
    });
    return nodes;
  }
  function original(feature) {
    const pts = feature.pts, n = pts.length;
    if (feature.originalMask) return clone(feature.originalMask);
    if (["Left eye", "Right eye"].includes(feature.name) && n >= 6) {
      return { feather: 0, shapes: [{ op: "union", nodes: eyeNodes(feature) }] };
    }
    const nodes = pts.map((p,j) => node({x:(p.x+pts[(j+n-1)%n].x)/2,y:(p.y+pts[(j+n-1)%n].y)/2}));
    nodes.forEach((a,j) => { const b=nodes[(j+1)%n], p=pts[j]; a.out={x:a.x+2/3*(p.x-a.x),y:a.y+2/3*(p.y-a.y)}; b.in={x:b.x+2/3*(p.x-b.x),y:b.y+2/3*(p.y-b.y)}; });
    return { feather:0, shapes:[{op:"union",nodes}] };
  }
  return {original};
});
