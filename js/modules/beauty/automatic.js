"use strict";
// Normalized Face Landmarker contours. See Google's face_landmarks_connections.ts.
const createBeautyAutomatic = () => {
  const math=Math;
  const contours = {
    face:[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109],
    leftEye:[362,398,384,385,386,387,388,466,263,249,390,373,374,380,381,382],
    rightEye:[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],
    leftBrow:[276,283,282,295,285,300,293,334,296,336],
    rightBrow:[46,53,52,65,55,70,63,105,66,107],
    lips:[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146],
    teeth:[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95],
    nose:[98,97,2,326,327,294,278,344,440,275,4,45,220,115,48,64]
  };
  const defaults = () => ({smooth:0,blemishes:0,teeth:0,whites:0,warmth:0,brightness:0,iris:0,irisColor:"#658da4",forehead:.5});
  const natural = () => ({...defaults(),smooth:.4,blemishes:.35,teeth:.35,whites:.25});
  const clamp = (v,lo=0,hi=1) => math.max(lo,math.min(hi,v));
  const cache = new WeakMap();
  function validate(auto) {
    if(auto===undefined||auto===null) return;
    if(auto.version!==1||!auto.settings) throw Error("Invalid automatic Beauty data");
    const s=auto.settings;
    for(const key of ["smooth","blemishes","teeth","whites","iris"]) if(!Number.isFinite(s[key])||s[key]<0||s[key]>1) throw Error("Invalid Beauty strength");
    for(const key of ["warmth","brightness"]) if(!Number.isFinite(s[key])||math.abs(s[key])>1) throw Error("Invalid skin adjustment");
    if(s.forehead!==undefined&&(!Number.isFinite(s.forehead)||s.forehead<0||s.forehead>1)) throw Error("Invalid forehead coverage");
    if(!/^#[a-f0-9]{6}$/i.test(s.irisColor)) throw Error("Invalid iris color");
    if(auto.landmarks!==null && (!Array.isArray(auto.landmarks)||auto.landmarks.length!==478||!auto.landmarks.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&math.abs(p.x)<=2&&math.abs(p.y)<=2))) throw Error("Invalid Beauty landmarks");
  }
  // Separable sliding box filter: O(pixels), independent of brush/filter radius.
  function blur(src,w,h,r) {
    const tmp=new Float32Array(src.length),out=new Float32Array(src.length),d=2*r+1;
    for(let y=0;y<h;y++) {
      let sum=0;for(let k=-r;k<=r;k++) sum+=src[y*w+clamp(k,0,w-1)];
      for(let x=0;x<w;x++) {tmp[y*w+x]=sum/d;sum+=src[y*w+clamp(x+r+1,0,w-1)]-src[y*w+clamp(x-r,0,w-1)];}
    }
    for(let x=0;x<w;x++) {
      let sum=0;for(let k=-r;k<=r;k++) sum+=tmp[clamp(k,0,h-1)*w+x];
      for(let y=0;y<h;y++) {out[y*w+x]=sum/d;sum+=tmp[clamp(y+r+1,0,h-1)*w+x]-tmp[clamp(y-r,0,h-1)*w+x];}
    }
    return out;
  }
  function polygon(indices,lm,w,h) {
    const out=new Float32Array(w*h),pts=indices.map(i=>({x:lm[i].x*w,y:lm[i].y*h}));
    const minY=clamp(math.floor(math.min(...pts.map(p=>p.y))),0,h-1),maxY=clamp(math.ceil(math.max(...pts.map(p=>p.y))),0,h-1);
    for(let y=minY;y<=maxY;y++) {
      const crossings=[];
      for(let i=0,j=pts.length-1;i<pts.length;j=i++) {
        const a=pts[i],b=pts[j];
        if((a.y>y+.5)!==(b.y>y+.5)) crossings.push(a.x+(y+.5-a.y)*(b.x-a.x)/(b.y-a.y));
      }
      crossings.sort((a,b)=>a-b);
      for(let i=0;i+1<crossings.length;i+=2) for(let x=math.max(0,math.ceil(crossings[i]-.5));x<math.min(w,crossings[i+1]-.5);x++) out[y*w+x]=1;
    }
    return out;
  }
  function softInside(mask,w,h,r) {const soft=blur(mask,w,h,r);for(let i=0;i<mask.length;i++) soft[i]*=mask[i];return soft;}
  function irisShape(lm,center,boundary,w,h) {
    const p=lm[center];
    return {x:p.x*w,y:p.y*h,rx:math.max(1,...boundary.map(i=>math.abs(lm[i].x-p.x)*w)),ry:math.max(1,...boundary.map(i=>math.abs(lm[i].y-p.y)*h))};
  }
  function extendedForehead(lm,coverage) {
    const expanded=lm.slice(),top=lm[10],chin=lm[152];
    const weights=[[10,1],[338,.97],[297,.85],[332,.65],[284,.4],[251,.18],[389,.05],[109,.97],[67,.85],[103,.65],[54,.4],[21,.18],[162,.05]];
    for(const [index,weight] of weights) expanded[index]={x:lm[index].x+(top.x-chin.x)*coverage*.24*weight,y:lm[index].y+(top.y-chin.y)*coverage*.24*weight};
    return expanded;
  }
  function prepare(image,lm,forehead=.5) {
    const old=cache.get(image.data);
    if(old?.landmarks===lm&&old.forehead===forehead) return old;
    const scale=math.min(1,768/math.max(image.width,image.height));
    const w=math.max(1,math.round(image.width*scale)),h=math.max(1,math.round(image.height*scale)),n=w*h;
    const rgb=[new Float32Array(n),new Float32Array(n),new Float32Array(n)],alpha=new Float32Array(n),lum=new Float32Array(n);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=y*w+x,j=(math.min(image.height-1,math.floor((y+.5)/scale))*image.width+math.min(image.width-1,math.floor((x+.5)/scale)))*4;
      for(let c=0;c<3;c++) rgb[c][i]=image.data[j+c];
      alpha[i]=image.data[j+3]/255;lum[i]=.2126*rgb[0][i]+.7152*rgb[1][i]+.0722*rgb[2][i];
    }
    const detectedFace=polygon(contours.face,lm,w,h);
    const face=forehead>0?polygon(contours.face,extendedForehead(lm,forehead),w,h):detectedFace;
    const fw=math.max(5,(math.max(...contours.face.map(i=>lm[i].x))-math.min(...contours.face.map(i=>lm[i].x)))*w);
    const radius=math.max(1,math.round(fw*.012)),feather=math.max(1,math.round(fw*.007));
    const skin=softInside(face,w,h,feather);
    for(const name of ["leftEye","rightEye","leftBrow","rightBrow","lips"]) {
      const exclusion=polygon(contours[name],lm,w,h),soft=blur(exclusion,w,h,math.max(1,feather*2));
      for(let i=0;i<n;i++) skin[i]*=1-clamp(soft[i]*4+exclusion[i]);
    }
    // Protect the small nostril openings without leaving the nose tip untreated.
    for(const index of [98,327]) {
      const cx=lm[index].x*w,cy=lm[index].y*h,rx=math.max(1,fw*.014),ry=math.max(1,fw*.01);
      for(let y=math.max(0,math.floor(cy-ry*1.5));y<math.min(h,cy+ry*1.5);y++) for(let x=math.max(0,math.floor(cx-rx*1.5));x<math.min(w,cx+rx*1.5);x++) {
        const distance=math.hypot((x+.5-cx)/rx,(y+.5-cy)/ry);
        skin[y*w+x]*=clamp((distance-.75)/.6);
      }
    }
    // Match the portrait's own cheek chroma rather than a fixed skin-color range.
    let cb=0,cr=0,cheekLight=0,count=0;
    for(const index of [50,101,205,280,330,425]) {
      const p=lm[index],x=clamp(math.round(p.x*w),0,w-1),y=clamp(math.round(p.y*h),0,h-1),i=y*w+x;
      if(alpha[i]>.5) {cb+=rgb[2][i]-lum[i];cr+=rgb[0][i]-lum[i];cheekLight+=lum[i];count++;}
    }
    cb/=math.max(1,count);cr/=math.max(1,count);cheekLight/=math.max(1,count);
    for(let i=0;i<n;i++) {
      const chromaDistance=(rgb[2][i]-lum[i]-cb)**2+(rgb[0][i]-lum[i]-cr)**2;
      skin[i]*=alpha[i]*math.exp(-chromaDistance/2400);
      // In the inferred hairline area, reject dark hair and colors unlike the cheeks.
      if(!detectedFace[i]) skin[i]*=math.exp(-chromaDistance/1000)*clamp((lum[i]-cheekLight*.2)/math.max(1,cheekLight*.45));
    }
    const eyes=new Float32Array(n),iris=new Float32Array(n);
    const eyePairs=[["rightEye",468,[469,470,471,472]],["leftEye",473,[474,475,476,477]]];
    for(const [name,center,boundary] of eyePairs) {
      const mask=softInside(polygon(contours[name],lm,w,h),w,h,1),shape=irisShape(lm,center,boundary,w,h);
      for(let y=math.max(0,math.floor(shape.y-shape.ry*1.5));y<math.min(h,shape.y+shape.ry*1.5);y++) for(let x=math.max(0,math.floor(shape.x-shape.rx*1.5));x<math.min(w,shape.x+shape.rx*1.5);x++) {
        const i=y*w+x,d=math.hypot((x+.5-shape.x)/shape.rx,(y+.5-shape.y)/shape.ry);
        iris[i]=math.max(iris[i],mask[i]*clamp((1-d)/.15)*clamp((d-.32)/.15));
      }
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const i=y*w+x,d=math.hypot((x+.5-shape.x)/shape.rx,(y+.5-shape.y)/shape.ry);
        eyes[i]=math.max(eyes[i],mask[i]*clamp((d-1.08)/.18)*clamp((lum[i]-45)/90));
      }
    }
    const mouth=softInside(polygon(contours.teeth,lm,w,h),w,h,1),teeth=new Float32Array(n);
    for(let i=0;i<n;i++) teeth[i]=mouth[i]*clamp((lum[i]-70)/85)*clamp((rgb[1][i]*1.35+12-rgb[0][i])/25);
    const mean=rgb.map(channel=>blur(channel,w,h,radius));
    const healingMean=rgb.map(channel=>blur(channel,w,h,radius*3));
    const meanLum=blur(lum,w,h,radius),square=Float32Array.from(lum,v=>v*v),variance=blur(square,w,h,radius);
    for(let i=0;i<n;i++) variance[i]=math.max(0,variance[i]-meanLum[i]**2);
    // Detect compact dark/red outliers, then reject connected regions larger than a blemish.
    const candidates=new Uint8Array(n),blemish=new Float32Array(n),queue=new Int32Array(n);
    for(let i=0;i<n;i++) {
      const red=(rgb[0][i]-rgb[1][i])-(healingMean[0][i]-healingMean[1][i]);
      const healingLum=.2126*healingMean[0][i]+.7152*healingMean[1][i]+.0722*healingMean[2][i];
      if(skin[i]>.35&&healingLum-lum[i]>7&&red>3&&variance[i]<1800) candidates[i]=1;
    }
    const maxArea=math.max(4,fw*fw*.0015);
    for(let i=0;i<n;i++) if(candidates[i]===1) {
      let head=0,tail=1;queue[0]=i;candidates[i]=2;
      while(head<tail) {
        const j=queue[head++],x=j%w;
        for(const next of [x>0?j-1:-1,x<w-1?j+1:-1,j-w,j+w]) if(next>=0&&next<n&&candidates[next]===1) {candidates[next]=2;queue[tail++]=next;}
      }
      if(tail<=maxArea) for(let k=0;k<tail;k++) blemish[queue[k]]=1;
    }
    const softBlemish=blur(blemish,w,h,1);
    const result={landmarks:lm,forehead,w,h,rgb,lum,mean,healingMean,variance,skin,eyes,iris,teeth,blemish:softBlemish};cache.set(image.data,result);return result;
  }
  // Oklab matrices: Björn Ottosson, public-domain reference implementation.
  // Adjust warm/cool chroma at fixed perceptual lightness; compress only the
  // requested shift when it would leave sRGB, rather than clipping channels.
  function temperature(rgb,amount) {
    const linear=rgb.map(v=>{v=clamp(v/255);return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
    const [r,g,b]=linear;
    const l=math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
    const m=math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
    const t=math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    const light=.2104542553*l+.793617785*m-.0040720468*t;
    const a=1.9779984951*l-2.428592205*m+.4505937099*t;
    const blue=.0259040371*l+.7827717662*m-.808675766*t;
    const shift=amount*clamp((light-.08)/.25)*clamp((1-light)/.15);
    function convert(factor) {
      const aa=a+.018*shift*factor,bb=blue+.055*shift*factor;
      const ll=(light+.3963377774*aa+.2158037573*bb)**3;
      const mm=(light-.1055613458*aa-.0638541728*bb)**3;
      const ss=(light-.0894841775*aa-1.291485548*bb)**3;
      return [4.0767416621*ll-3.3077115913*mm+.2309699292*ss,-1.2684380046*ll+2.6097574011*mm-.3413193965*ss,-.0041960863*ll-.7034186147*mm+1.707614701*ss];
    }
    const inGamut=values=>values.every(v=>v>=-.00001&&v<=1.00001);
    let result=convert(1);
    if(!inGamut(result)) {
      let lo=0,hi=1;
      for(let k=0;k<8;k++) {const mid=(lo+hi)/2;if(inGamut(convert(mid))) lo=mid;else hi=mid;}
      result=convert(lo);
    }
    return result.map(v=>255*(v<=.0031308?12.92*clamp(v):1.055*clamp(v)**(1/2.4)-.055));
  }
  function apply(image,auto,reference=image,startRow=0,endRow=image.height) {
    if(!auto?.landmarks) return image;
    const s=auto.settings;
    if(!["smooth","blemishes","teeth","whites","warmth","brightness","iris"].some(k=>s[k])) return image;
    const p=prepare(reference,auto.landmarks,s.forehead??.5),{w,h}=p;
    const tint=s.irisColor.slice(1).match(/../g).map(v=>parseInt(v,16)),tintLum=.2126*tint[0]+.7152*tint[1]+.0722*tint[2];
    for(let y=startRow;y<math.min(endRow,image.height);y++) for(let x=0;x<image.width;x++) {
      const i=(y*image.width+x)*4;if(!image.data[i+3]) continue;
      const xx=clamp((x+.5)*w/image.width-.5,0,w-1),yy=clamp((y+.5)*h/image.height-.5,0,h-1);
      const x0=math.floor(xx),y0=math.floor(yy),x1=math.min(w-1,x0+1),y1=math.min(h-1,y0+1),fx=xx-x0,fy=yy-y0;
      const j=y0*w+x0,j1=y0*w+x1,j2=y1*w+x0,j3=y1*w+x1;
      const a=(1-fx)*(1-fy),b=fx*(1-fy),c=(1-fx)*fy,d=fx*fy;
      const at=field=>field[j]*a+field[j1]*b+field[j2]*c+field[j3]*d;
      const skin=at(p.skin),eye=at(p.eyes),tooth=at(p.teeth),iris=at(p.iris);
      if(skin+eye+tooth+iris<.001) continue;
      const rgb=[image.data[i],image.data[i+1],image.data[i+2]];
      const L=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
      const edge=1/(1+at(p.variance)/180);
      const smoothing=skin*s.smooth*edge*.75,heal=skin*s.blemishes*clamp(at(p.blemish)*2)*.9;
      const toothWhitening=tooth*s.teeth*.8,eyeWhitening=eye*s.whites;
      const whiteLight=math.max(L,math.min(247,255*(clamp(L/255)**.45)));
      const recolor=iris*s.iris*clamp((L-15)/30)*clamp((240-L)/45);
      for(let c=0;c<3;c++) {
        // Low-frequency correction leaves fine detail in the full-resolution source.
        let value=rgb[c]+(at(p.mean[c])-at(p.rgb[c]))*smoothing;
        value+=(at(p.healingMean[c])-value)*heal;
        value+=skin*s.brightness*(255-L)*.2;
        value+=(L+(255-L)*.18-value)*toothWhitening;
        value+=(whiteLight-value)*eyeWhitening;
        value+=(L+(tint[c]-tintLum)*.8-value)*recolor;
        rgb[c]=value;
      }
      const adjusted=s.warmth&&skin>.001?temperature(rgb,s.warmth*skin):rgb;
      for(let c=0;c<3;c++) image.data[i+c]=adjusted[c];
    }
    return image;
  }
  return {defaults,natural,validate,prepare,apply,contours,invalidate:image=>cache.delete(image.data)};
};
