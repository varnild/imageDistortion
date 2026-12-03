"use strict";
// Pixel operations are shared by preview and export; brush coordinates are normalized.
const createBeautyEffects = () => {
  const automatic = createBeautyAutomatic();
  const tools = ["heal", "smooth", "teeth", "whites", "tone", "iris"];
  function dab(image, stroke, point) {
    const { width: w, height: h, data } = image;
    const cx = point.x * w, cy = point.y * h, radius = Math.max(1, stroke.radius * Math.max(w, h));
    const x0 = Math.max(0, Math.floor(cx-radius)), x1 = Math.min(w-1, Math.ceil(cx+radius));
    const y0 = Math.max(0, Math.floor(cy-radius)), y1 = Math.min(h-1, Math.ceil(cy+radius));
    // A small local copy prevents scan-direction artifacts without copying the whole image.
    const pad = Math.max(1, Math.round(radius * .18));
    const ax = Math.max(0,x0-pad), ay = Math.max(0,y0-pad);
    const bw = Math.min(w,x1+pad+1)-ax, bh = Math.min(h,y1+pad+1)-ay;
    const local = new Uint8ClampedArray(bw*bh*4);
    for (let y=0;y<bh;y++) local.set(data.subarray(((y+ay)*w+ax)*4,((y+ay)*w+ax+bw)*4),y*bw*4);
    const sample = (x,y,c) => local[((Math.max(ay,Math.min(ay+bh-1,y))-ay)*bw+Math.max(ax,Math.min(ax+bw-1,x))-ax)*4+c];
    const color = stroke.color.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16));
    const colorLum = .2126*color[0]+.7152*color[1]+.0722*color[2];
    let surround = [0,0,0], count=0;
    if (stroke.tool === "heal") {
      for(let k=0;k<32;k++) {
        const angle=k*Math.PI/16, x=Math.round(cx+radius*.9*Math.cos(angle)), y=Math.round(cy+radius*.9*Math.sin(angle));
        if(x<0||y<0||x>=w||y>=h||sample(x,y,3)===0) continue;
        for(let c=0;c<3;c++) surround[c]+=sample(x,y,c);
        count++;
      }
      if (!count) return;
      surround=surround.map(v=>v/count);
    }
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
      const distance=Math.hypot(x-cx,y-cy)/radius;
      if(distance>=1) continue;
      const i=(y*w+x)*4;
      if(!data[i+3]) continue;
      const rgb=[sample(x,y,0),sample(x,y,1),sample(x,y,2)];
      const lum=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
      let target=rgb.slice(), amount=stroke.strength*(1-distance*distance)**2;
      if(stroke.tool === "heal") target=surround;
      if(stroke.tool === "smooth") {
        let total=0; target=[0,0,0];
        for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
          const q=rgb.map((v,c)=>sample(x+dx*pad,y+dy*pad,c));
          const weight=Math.exp(-q.reduce((sum,v,c)=>sum+(v-rgb[c])**2,0)/1800)*sample(x+dx*pad,y+dy*pad,3)/255;
          total+=weight; for(let c=0;c<3;c++) target[c]+=q[c]*weight;
        }
        target=target.map(v=>v/Math.max(.001,total));
      }
      if(stroke.tool === "teeth" || stroke.tool === "whites") {
        // Dark details receive less whitening. Placement is controlled by the user.
        amount*=Math.max(0,Math.min(1,(lum-35)/120));
        target=rgb.map(v=>v*.25+lum*.75+(255-lum)*.18);
      }
      if(stroke.tool === "tone") target=rgb.map((v,c)=>v+(color[c]-colorLum)*.45+stroke.brightness*45);
      if(stroke.tool === "iris") {
        amount*=Math.min(1,Math.max(0,(lum-12)/35))*Math.min(1,(255-lum)/35);
        target=color.map(v=>lum+(v-colorLum)*.7);
      }
      for(let c=0;c<3;c++) data[i+c]=rgb[c]+(target[c]-rgb[c])*amount;
    }
  }
  function replay(image, strokes) { for(const stroke of strokes) for(const p of stroke.points) dab(image,stroke,p); return image; }
  function validateStrokes(strokes) {
    let count=0;
    if(!Array.isArray(strokes)||strokes.length>10000) throw Error("Invalid Beauty strokes");
    for(const s of strokes) {
      if(!s||!tools.includes(s.tool)||!Number.isFinite(s.radius)||s.radius<1/1024||s.radius>150/1024||!Number.isFinite(s.strength)||s.strength<0||s.strength>1||!/^#[a-f0-9]{6}$/i.test(s.color)||!Number.isFinite(s.brightness)||Math.abs(s.brightness)>1||!Array.isArray(s.points)) throw Error("Invalid Beauty treatment");
      count+=s.points.length;
      if(count>100000||!s.points.every(v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.x>=-1&&v.x<=2&&v.y>=-1&&v.y<=2)) throw Error("Invalid Beauty brush points");
    }
  }
  return { tools, dab, replay, validateStrokes, automatic };
};
window.ImageEditor.registerModuleComponent("beauty", "effects", createBeautyEffects);
window.ImageEditor.registerModuleComponent("retouch", "beauty-effects", createBeautyEffects);
