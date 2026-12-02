export const ink = '#244539', moss = '#246348', cream = '#fffdf5', paper = '#f5f0df', muted = '#596d5d';
export type Ctx = CanvasRenderingContext2D;
export function roundPath(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x+r, y);
  c.arcTo(x+w, y, x+w, y+h, r); c.arcTo(x+w, y+h, x, y+h, r);
  c.arcTo(x, y+h, x, y, r); c.arcTo(x, y, x+w, y, r); c.closePath();
}
export function plate(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, border?: string) {
  roundPath(c, x, y, w, h, r); c.fillStyle = fill; c.fill();
  if (border) { c.strokeStyle = border; c.lineWidth = 1; c.stroke(); }
}
export function circle(c: Ctx, x: number, y: number, r: number, fill: string, border?: string) {
  c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=fill; c.fill();
  if (border) { c.strokeStyle=border; c.lineWidth=1.2; c.stroke(); }
}
export function line(c: Ctx, points: number[][], color: string, width=2) {
  c.beginPath(); c.moveTo(points[0][0],points[0][1]);
  for (let i=1;i<points.length;i++) c.lineTo(points[i][0],points[i][1]);
  c.lineCap='round'; c.lineJoin='round'; c.strokeStyle=color; c.lineWidth=width; c.stroke();
}
export function label(c: Ctx, text: string, x: number, y: number, size: number, color=ink, weight=500, align: CanvasTextAlign='left') {
  c.font=weight+' '+size+'px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
  c.fillStyle=color; c.textBaseline='middle'; c.textAlign=align; c.fillText(text,x,y);
}
export function star(c: Ctx,x:number,y:number,r:number,color:string) {
  c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x+r*.12,y-r*.13,x+r,y);
  c.quadraticCurveTo(x+r*.15,y+r*.13,x,y+r);c.quadraticCurveTo(x-r*.13,y+r*.13,x-r,y);
  c.quadraticCurveTo(x-r*.1,y-r*.1,x,y-r);c.fillStyle=color;c.fill();
}
export function lock(c: Ctx,x:number,y:number,color=muted) {
  c.beginPath(); c.arc(x,y-1,4.2,Math.PI,2*Math.PI); c.strokeStyle=color; c.lineWidth=2; c.stroke();
  plate(c,x-6,y-1,12,9,2,color);
}
export function backArrow(c: Ctx,x:number,y:number,color=ink) {
  line(c,[[x+3,y-5],[x-2,y],[x+3,y+5]],color,2);
}
export function ball(c: Ctx,x:number,y:number,r:number,color:string,n:number) {
  circle(c,x,y+1.7,r,'#c3c3ab');
  circle(c,x,y,r,color,'#47584d');
  c.strokeStyle='rgba(255,255,255,.72)';c.lineWidth=1.8;
  c.beginPath();c.arc(x,y,r-3,Math.PI*1.17,Math.PI*1.62);c.stroke();
  const rgb=Number.parseInt(color.slice(1),16);
  const light=((rgb>>16)*.299+((rgb>>8)&255)*.587+(rgb&255)*.114)>151;
  label(c,String(n),x,y+1.3,Math.max(12,Math.min(17,r)),light?'#182a26':'#ffffff',750,'center');
}
