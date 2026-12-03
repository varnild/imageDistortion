"use strict";
// Anatomical fixture: geometry and colors are deterministic, independent of the detector.
function portraitFixture(width=200,height=240) {
  const landmarks=Array.from({length:478},()=>({x:.5,y:.5}));
  const face=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
  const leftEye=[362,398,384,385,386,387,388,466,263,249,390,373,374,380,381,382];
  const rightEye=[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7];
  const mouth=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
  const teeth=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];
  function ellipse(indices,cx,cy,rx,ry,start=-Math.PI/2) {indices.forEach((index,i)=>{const a=start+i/indices.length*Math.PI*2;landmarks[index]={x:cx+rx*Math.cos(a),y:cy+ry*Math.sin(a)};});}
  ellipse(face,.5,.48,.35,.42);
  ellipse(leftEye,.65,.4,.115,.038,Math.PI);
  ellipse(rightEye,.35,.4,.115,.038,Math.PI);
  ellipse([276,283,282,295,285,300,293,334,296,336],.65,.32,.12,.025);
  ellipse([46,53,52,65,55,70,63,105,66,107],.35,.32,.12,.025);
  ellipse(mouth,.5,.7,.14,.065,Math.PI);
  ellipse(teeth,.5,.7,.11,.035,Math.PI);
  ellipse([98,97,2,326,327,294,278,344,440,275,4,45,220,115,48,64],.5,.54,.06,.04);
  for(const [center,ids,x] of [[468,[469,470,471,472],.35],[473,[474,475,476,477],.65]]) {landmarks[center]={x,y:.4};ellipse(ids,x,.4,.035,.035,0);}
  for(const [i,x,y] of [[50,.3,.52],[101,.3,.55],[205,.3,.58],[280,.7,.52],[330,.7,.55],[425,.7,.58]]) landmarks[i]={x,y};
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const u=(x+.5)/width,v=(y+.5)/height;
    let rgb=[35,55,70];
    if(((u-.5)/.35)**2+((v-.48)/.42)**2<1) {
      const noise=((x*17+y*31)%7)-3,shade=10*(u-.5);
      rgb=[175+noise+shade,128+noise+shade,96+noise+shade];
    }
    for(const eyeX of [.35,.65]) if(((u-eyeX)/.115)**2+((v-.4)/.038)**2<1) {
      rgb=[208,185,176];
      if(((u-eyeX)/.035)**2+((v-.4)/.035)**2<1) rgb=[65+(x%4)*6,47+(x%4)*5,30+(x%4)*4];
      if(((u-eyeX)/.012)**2+((v-.4)/.012)**2<1) rgb=[8,8,8];
      if(Math.abs(u-eyeX-.015)<.006&&Math.abs(v-.39)<.006) rgb=[250,250,250];
    }
    if(((u-.5)/.14)**2+((v-.7)/.065)**2<1) rgb=[145,55,65];
    if(((u-.5)/.11)**2+((v-.7)/.035)**2<1) rgb=[210,190,140];
    if(((u-.4)/.012)**2+((v-.54)/.012)**2<1) rgb=[130,65,50];
    data.set([...rgb,255],(y*width+x)*4);
  }
  const pixel=(image,x,y)=>Array.from(image.data.slice((Math.floor(y*height)*width+Math.floor(x*width))*4,(Math.floor(y*height)*width+Math.floor(x*width))*4+4));
  return {width,height,data,landmarks,pixel};
}
module.exports={portraitFixture};
