/** sRGB/D65, CIEDE2000, standard unit weights. Same white point as the art library. */
export function lab(hex:string) {
  const [r,g,b]=[1,3,5].map(i=>{
    const u=parseInt(hex.slice(i,i+2),16)/255;
    return u<=0.04045?u/12.92:((u+.055)/1.055)**2.4;
  });
  const [x,y,z]=[(.4124564*r+.3575761*g+.1804375*b)/.95047,.2126729*r+.7151522*g+.072175*b,
    (.0193339*r+.119192*g+.9503041*b)/1.08883].map(t=>t>(6/29)**3?Math.cbrt(t):t/(3*(6/29)**2)+4/29);
  return [116*y-16,500*(x-y),200*(y-z)];
}
export function deltaE00([l1,a1,b1]:number[],[l2,a2,b2]:number[]) {
  const rad=Math.PI/180,cos=(v:number)=>Math.cos(v*rad),sin=(v:number)=>Math.sin(v*rad);
  const chroma=(c:number)=>Math.sqrt(c**7/(c**7+25**7));
  const g=(1-chroma((Math.hypot(a1,b1)+Math.hypot(a2,b2))/2))/2;
  const ca=Math.hypot((1+g)*a1,b1),cb=Math.hypot((1+g)*a2,b2);
  const h1=ca?(Math.atan2(b1,(1+g)*a1)/rad+360)%360:0;
  const h2=cb?(Math.atan2(b2,(1+g)*a2)/rad+360)%360:0;
  const diff=h2-h1,sum=h1+h2;
  const dh=ca*cb===0?0:diff>180?diff-360:diff< -180?diff+360:diff;
  const h=ca*cb===0?sum:Math.abs(diff)<=180?sum/2:(sum+(sum<360?360:-360))/2;
  const c=(ca+cb)/2,l=(l1+l2)/2;
  const t=1-.17*cos(h-30)+.24*cos(2*h)+.32*cos(3*h+6)-.2*cos(4*h-63);
  const dl=(l2-l1)/(1+.015*(l-50)**2/Math.sqrt(20+(l-50)**2));
  const dc=(cb-ca)/(1+.045*c),dH=2*Math.sqrt(ca*cb)*sin(dh/2)/(1+.015*c*t);
  const rt=-2*chroma(c)*sin(60*Math.exp(-(((h-275)/25)**2)));
  return Math.sqrt(Math.max(0,dl*dl+dc*dc+dH*dH+rt*dc*dH));
}
export function minimumDistance(palette:string[]) {
  if(palette.length<2) return null;
  const labs=palette.map(lab);
  let min=Infinity;
  for(let i=0;i<labs.length;i++) for(let j=0;j<i;j++) min=Math.min(min,deltaE00(labs[i],labs[j]));
  return min;
}
