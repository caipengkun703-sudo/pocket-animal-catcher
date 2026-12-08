// Canvas-only port of the approved Stage2 motion; driven by the native presentation clock.
import rigs from '../art/rc2/rigs.json';
import registry from '../art/rc2/visuals.json';
const actions={ASSEMBLE:740,IDLE:0,BLINK:310,CURIOUS:1000,JUMP:750,SHAKE:820,PIXEL_STEAL:3000,REASSEMBLE:900,SLEEP:2400,WAKE:900,MORPH:370};
const clamp=x=>Math.max(0,Math.min(1,x)),half=x=>Math.sin(Math.PI*clamp(x)),loaded=im=>Boolean(im);
export class NativeActor{
 constructor(create){this.create=create;this.state='LOADING';this.total=0;this.serial=0;}
 release(state='SUSPENDED'){
   for(const cv of [this.layer,this.baseLayer])if(cv)cv.width=cv.height=1;
   this.layer=this.baseLayer=this.base=this.sheet=this.paint=this.lastKey=null;this.id=null;this.previous=null;this.last=null;this.state=state;
 }
 action(key){if(this.state==='LOADING'||!actions.hasOwnProperty(key))return;this.state=key;this.since=this.total;}
 render(c,a,box,now,lookup){
   const model=registry.brands[a.animalId];const base=lookup(model?.image??a.portrait);
   const sheet=model?lookup(model.atlas):null;
   if(this.id&&this.id!==a.animalId&&this.paint&&this.last!=null){
     if(this.state!=='MORPH')this.action('MORPH');
     this.total+=Math.max(0,Math.min(100,now-this.last));this.last=now;
     if(this.total-this.since<actions.MORPH){
       c.save();c.translate(box.x,box.y);c.scale(box.w/512,box.h/512);this.ctx=c;this.draw();c.restore();return;
     }
   }
   if(this.id!==a.animalId){
     const switching=!!this.id;
     this.release('LOADING');this.id=a.animalId;this.switching=switching;this.total=0;this.since=0;
     this.geometry=model?rigs[model.key]:null;this.visual={key:model?.key};this.nextBlink=2400;this.nextShow=23000+Math.random()*12000;this.serial=0;
   }
   if(!base)return;
   if(!this.layer && this.create){this.layer=this.create(512,512);this.baseLayer=this.create(512,512);this.paint=this.layer?.getContext('2d');}
   this.base=base;this.sheet=sheet;
   if(this.state==='LOADING'){this.state=this.switching?'REASSEMBLE':'ASSEMBLE';this.since=0;}
   if(this.last!=null)this.total+=Math.max(0,Math.min(100,now-this.last));this.last=now;
   if(this.state!=='IDLE'&&this.total-this.since>=actions[this.state]){
     const previous=this.state;
     this.action(previous==='SLEEP'?'WAKE':previous==='MORPH'?'REASSEMBLE':'IDLE');
   }
   if(this.state==='IDLE'){
     if(this.total>=this.nextShow){
       this.nextShow=this.total+23000+Math.random()*12000;this.action(model?'PIXEL_STEAL':'JUMP');
     }else if(model&&this.total>=this.nextBlink){
       this.nextBlink=this.total+3000+Math.random()*2000;this.action(['BLINK','BLINK','CURIOUS','BLINK','SLEEP','SHAKE'][this.serial++%6]);
     }
   }
   c.save();c.translate(box.x,box.y);c.scale(box.w/512,box.h/512);
   if(this.paint&&this.baseLayer&&c.createRadialGradient){
     this.ctx=c;this.draw();
   }else{
     const age=this.total-this.since,dy=this.state==='JUMP'?45*half(age/750):2*Math.sin(this.total/800);
     c.drawImage(base,0,-dy,512,512);
   }
   c.restore();
 }
 composite(keys){
   if(!loaded(this.base))return false;
   const ready=loaded(this.sheet);const token=keys.join('.')+ready;
   if(this.lastKey===token)return true;
   this.lastKey=token;const p=this.paint;p.clearRect(0,0,512,512);p.drawImage(this.base,0,0,512,512);
   if(ready&&this.geometry){for(const id of keys){const r=this.geometry.patches[id];if(!r)continue;const [x,y,w,h,ax,ay]=r;p.clearRect(x,y,w,h);p.drawImage(this.sheet,ax,ay,w,h,x,y,w,h);}}
   return true;
 }
 draw(){
   const c=this.ctx,W=512,kind=this.visual.key,k=this.state,t=this.total/1000;
   const u=clamp((this.total-this.since)/(actions[k]||1)),h=half(u),special=k==='PIXEL_STEAL';
   const keys=[];let blink=0,pose=0,angle=0,jump=0,stretch=.008*Math.sin(t*3.1);
   if(k==='BLINK')blink=h;if(k==='SLEEP')blink=Math.min(1,u*6);
   if(k==='WAKE'){blink=clamp(1-u*4);angle=.07*Math.sin(u*Math.PI*5)*(1-u);}
   if(k==='SHAKE')angle=.065*Math.sin(u*6*Math.PI)*h;
   if(k==='CURIOUS'){angle=-.095*h;pose=h*.7;}
   if(k==='SURPRISE'){jump=.045*h;stretch=.055*h;pose=h;}
   if(k==='JUMP'){jump=.15*h;stretch=.05*Math.sin(Math.PI*2*u);}
   if(k==='FLOAT')jump=.032*h;
   if(k==='IDLE'&&!this.geometry)jump=.006*(1+Math.sin(t*1.8));
   if(k==='BREATHE')stretch=.028*Math.sin(Math.PI*2*u);
   if(special){
     pose=half(clamp((u-.08)/.78));
     if(kind==='panda'){blink=u<.43?Math.min(1,u*7):0;jump=.15*half((u-.43)/.42);angle=-.075*half(u/.44);}
     else if(kind==='dolphin'){jump=.17*h;angle=-.21*Math.sin(u*2*Math.PI);}
     else if(kind==='chick'){jump=.13*half((u-.28)/.56);angle=-.08*pose;}
     else if(kind==='lion'){stretch=.045*pose;angle=.05*Math.sin(4*Math.PI*u)*h;}
     else if(kind==='fox'){angle=.085*Math.sin(u*2*Math.PI)*h;}
   }
   if(pose>.08)keys.push('pose'+Math.min(6,Math.max(1,Math.round(pose*6))));
   if(blink>.08)keys.push(blink>.63?'shut':'half');
   if(!this.composite(keys))return;
   
   const g=this.geometry, foot=g?.ground||[.5,.95];const shadowX=foot[0]*512,shadowY=foot[1]*512;
   c.save();c.translate(shadowX,shadowY);c.scale(1,.20);
   const radial=c.createRadialGradient(0,0,0,0,0,96);radial.addColorStop(0,'rgba(29,59,63,'+(.24-jump*.8)+')');radial.addColorStop(1,'rgba(29,59,63,0)');c.fillStyle=radial;c.fillRect(-96,-96,192,192);c.restore();
   c.save();c.translate(256,shadowY-jump*512);c.rotate(angle);c.scale(1-stretch*.55,1+stretch);c.translate(-256,-shadowY);
   const split=['DECOMPOSE','MORPH','ASSEMBLE','REASSEMBLE'].includes(k);
   if(split){let amount=k==='DECOMPOSE'?Math.sin(Math.PI*u):k==='MORPH'?u:1-u;amount=amount*amount*(3-2*amount);
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){let phase=Math.sin(x*9+y*17);let dx=(x-3.5)*15*amount,dy=((y-3.5)*11-28+9*phase)*amount;
      c.drawImage(this.layer,x*64,y*64,64,64,x*64+dx,y*64+dy,64,64);}
   }else if(special&&g&&kind!=='dolphin'&&u>.18&&u<.80){
     // Temporarily detach one patch of actual tail or mane texture and return to its source.
     const sub=this.baseLayer.getContext('2d');sub.clearRect(0,0,512,512);sub.drawImage(this.layer,0,0);
     const [fx,fy]=g.feature.map(v=>Math.round(v*512)),size=kind==='lion'?14:12;
     const v=(u-.18)/.62,travel=Math.sin(v*Math.PI);
     sub.clearRect(fx-6,fy-6,size,size);
     c.drawImage(this.baseLayer,0,0);c.drawImage(this.layer,fx-6,fy-6,size,size,fx-6+travel*38*g.direction,fy-6-travel*(kind==='lion'?52:35),size,size);
   }else c.drawImage(this.layer,0,0);
   if(special&&g&&kind!=='dolphin')this.feature(c,g,u);
   c.restore();if(special&&g&&kind==='dolphin')this.feature(c,g,u);
 }
 feature(c,g,u){
   const v=clamp((u-.14)/.73);if(v===0||v===1)return;
   const travel=Math.sin(Math.PI*v),[ax,ay]=g.feature;const x=ax*512,y=ay*512;
   const sea=this.visual.key==='dolphin',count=sea?7:this.visual.key==='lion'?4:3;
   if(this.visual.key==='chick'||this.visual.key==='panda'){
     // The small capture ball approaches the feather/tail, retreats and releases its voxel.
     const z=.55+.45*travel, bx=x+(36+10*Math.cos(2*Math.PI*v))*g.direction, by=y-40*travel;
     c.save();c.translate(bx,by);c.scale(z,z);c.globalAlpha=Math.min(1,travel*5);
     c.fillStyle='#ff7955';c.beginPath();c.arc(0,0,9,Math.PI,2*Math.PI);c.fill();
     c.fillStyle='#fff3ce';c.beginPath();c.arc(0,0,9,0,Math.PI);c.fill();
     c.strokeStyle='#594632';c.lineWidth=2;c.beginPath();c.arc(0,0,9,0,2*Math.PI);c.moveTo(-9,0);c.lineTo(9,0);c.stroke();
     c.beginPath();c.arc(0,0,2.8,0,2*Math.PI);c.fill();c.stroke();c.restore();
   }
   for(let i=0;i<count;i++){
     const side=sea?(i%2?1:-1):g.direction;
     const dx=side*(19+i*9)*travel,dy=-(30+i*8)*travel+9*Math.sin(v*Math.PI*2)*i;
     const size=5+i%3*2;
     c.save();c.translate(x+dx,y+dy);c.rotate(travel*(i-1)*.3);
     c.globalAlpha=Math.min(1,travel*4);c.fillStyle=g.swatches[i%g.swatches.length];c.fillRect(-size/2,-size/2,size,size);
     c.fillStyle='rgba(255,255,255,.52)';c.fillRect(-size/2,-size/2,size,2);c.restore();
   }
 }
}
