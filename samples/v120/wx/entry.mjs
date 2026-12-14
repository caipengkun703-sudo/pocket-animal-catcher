import {GameSession} from '../../../wechat-minigame/src/session.ts';
import {PresentationClock} from '../../../wechat-minigame/src/presentation-clock.ts';
import {CaptureTimeline,drawCaptureMotion,MOTION} from '../../../wechat-minigame/src/capture-timeline.ts';
import {BoardTexture} from '../../../wechat-minigame/src/board-texture.ts';
import {BallAtlas} from '../../../wechat-minigame/src/ball-atlas.ts';
import {webBall,webButton,slotRing,surface,vertical} from '../../../wechat-minigame/src/web-paint.ts';
import {theme} from '../../../wechat-minigame/src/rc2-theme.ts';
import {ensureRuntimeCompatibility,readDisplay} from '../../../wechat-minigame/src/platform.ts';
import {queueBondDisplay,bondRoute,roundedBond} from '../../../game/bond-display.mjs';
import {label,plate,line,circle,star} from '../../../wechat-minigame/src/paint.ts';

ensureRuntimeCompatibility();
const list=__SAMPLES__,canvas=wx.createCanvas(),c=canvas.getContext('2d');
const make=(width,height)=>wx.createOffscreenCanvas?.({type:'2d',width,height})||wx.createCanvas();
const board=new BoardTexture(make),spheres=new BallAtlas(make);
const clock=new PresentationClock(), motion=new CaptureTimeline();
const ink='#234a54',ocean='#1d7685',mint='#179567',white='#fffef6',muted='#53777b';
const txt=(s,x,y,size,col=ink,weight=650,align='center')=>label(c,s,x,y,size,col,weight,align);
const rect=(x,y,w,h)=>({x,y,w,h});
let W,H,L,R,T,B,A,C,dpr,game,selected,stats,hits=[],ticket=false,modal=false,epoch=0;
function resize(){
 const display=readDisplay(wx),v=display.view;
 W=v.width;H=v.height;dpr=display.dpr;
 canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
 c.scale(dpr,dpr);c.imageSmoothingEnabled=false;
 A=Math.min(490,W-v.left-v.right-28);C=(W+v.left-v.right)/2;
 L=C-A/2;R=C+A/2;T=v.top+10;B=H-v.bottom-14;
 request();
}
function request(){
 if(ticket||clock.paused)return;
 ticket=true;
 const generation=epoch;
 requestAnimationFrame(()=>{if(generation!==epoch)return;ticket=false;if(!clock.paused)render()});
}
function area(box,action){hits.push({...box,action})}
wx.onTouchStart(e=>{
 if(clock.paused)return;
 const p=e.changedTouches?.[0]??e.touches?.[0];if(!p)return;
 const x=p.clientX??p.pageX,y=p.clientY??p.pageY;
 hits.find(h=>x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)?.action();
});
wx.onHide(()=>{epoch++;ticket=false;clock.pause('background');if(stats)stats.last=null;});
wx.onShow(()=>{clock.resume('background');request();});
wx.onWindowResize?.(resize);
function clear(){
 board.release();spheres.release();motion.reset();
 hits=[];game=null;stats=null;modal=false;
}
function menu(){clear();request()}
function start(sample){
 clear();selected=sample;
 const {level}=sample, t=Date.now();
 game=new GameSession([{levelId:level.id,animalId:'sample-'+level.id,level,version:1}],{get(){},set(){}},false);
 if(!game.start(level.id).ok)throw Error('无法启动样例');
 stats={init:Date.now()-t,steps:[],from:null,to:null,frames:0,last:null,activeMs:0,maxBalls:0,cell:0};
 request();
}
function pick(col){
 const t=clock.now(),s=game.runtime,b=s.queue[col][0];
 if(!b||game.outcome!=='play'||motion.freeNormalSlots(s,t)<(b.bond?2:1)||!game.canSelect(col,0))return;
 const result=game.pick(col,0);if(!result.ok)return;
 if(!motion.pick(s,game.runtime,result.events,t))throw Error('槽位分配不一致');
 stats.from??=t;stats.steps.push(col+1);
 request();
}
function button(x,y,w,text,action,accent=false){
 const box=rect(x,y,w,39);
 webButton(c,box,text,accent?'#4fbe78':white,accent?'#fff':ocean,15,accent?'#25885f':'#b9d8d2',3,14);
 area(box,action);
}
function thumbnail(level,x,y,size){
 const {cells,width,height}=level.board, unit=Math.max(1,Math.floor(size*dpr/Math.max(width,height)));
 const x0=Math.round(x*dpr-width*unit/2),y0=Math.round(y*dpr-height*unit/2);
 c.save();c.scale(1/dpr,1/dpr);
 cells.forEach((v,i)=>{if(v<0)return;c.fillStyle=level.palette[v];c.fillRect(x0+i%width*unit,y0+Math.floor(i/width)*unit,unit,unit)});
 c.restore();
}
function cards(){
 const available=B-T,gap=10,h=Math.min(121,(available-117-4*gap)/5),y0=T+(available-5*h-4*gap-117)/2;
 txt('口袋动物捕捉',C,y0+17,27,ink,900);
 star(c,C-108,y0+14,9,'#ffc550');star(c,C+108,y0+14,9,'#ffc550');
 txt('五关试玩  ·  选择一只动物开始',C,y0+53,15,ocean);
 list.forEach((sample,i)=>{
  const {level,pixels,score}=sample;
  const y=y0+78+i*(h+gap),box=rect(L,y,A,h);
  surface(c,box,20,white,'#fff',2,'#b8d9ce',3);
  const side=Math.min(h-12,A*.265);
  plate(c,L+7,y+(h-side)/2,side,side,15,i%2?'#fff0de':'#e3f3ef');
  thumbnail(level,L+7+side/2,y+h/2,side-6);
  const x=L+side+20;
  txt(level.id+'  '+level.name,x,y+h*.36,Math.min(19,A/17),ink,800,'left');
  txt(pixels+' 像素  ·  难度 '+(score??'待定'),x,y+h*.69,Math.min(14,A/22),muted,520,'left');
  circle(c,R-29,y+h/2,16,i%2?'#ffa456':'#46b883');
  line(c,[[R-32,y+h/2-5],[R-26,y+h/2],[R-32,y+h/2+5]],white,3);
  area(box,()=>start(sample));
 });
 txt('独立样例  ·  不消耗体力，不保存进度',C,y0+5*h+4*gap+104,13,muted,520);
}
function geometry(){
 const {width,height}=selected.level.board;
 const h=B-T,top=T+58,foot=32,q=Math.min(83,(h-72)*.104,A/4.8),s=Math.min(80,A/5,h*.115);
 const queueTop=B-foot-3*q-8,slotY=queueTop-17-s/2,lower=slotY-s/2-18;
 const px=Math.max(1,Math.floor(dpr*Math.min((A-18)/width,(lower-top-43)/height)));
 const unit=px/dpr,bw=unit*width,bh=unit*height;
 const frame=rect(L,top,A,lower-top);
 const body=rect(Math.round((C-bw/2)*dpr)/dpr,Math.round((top+31+(frame.h-31-bh)/2)*dpr)/dpr,bw,bh);
 const slots=Array.from({length:5},(_,i)=>({x:C+(i-2)*s,y:slotY}));
 const queue=Array.from({length:4},(_,i)=>Array.from({length:3},(_,row)=>rect(L+i*A/4,queueTop+row*q,A/4,q)));
 return {width,height,board:body,frame,slots,queue,queueTop,q,s,ballRadius:q*.406,unit};
}
function link(path){
 c.beginPath();
 for(const [op,...pt] of roundedBond(path)){
  if(op==='M')c.moveTo(...pt);else if(op==='Q')c.quadraticCurveTo(...pt);else c.lineTo(...pt);
 }
 c.lineJoin='round';c.lineCap='round';c.lineWidth=5;c.strokeStyle='#704e2d';c.stroke();
 c.lineWidth=2.5;c.strokeStyle='#ffce67';c.stroke();
}
function result(g,t,finished){
 hits=[];
 c.fillStyle='rgba(14,53,66,.53)';c.fillRect(0,0,W,H);
 const height=Math.min(390,B-T),w=Math.min(350,A),x=C-w/2,y=(B+T-height)/2;
 surface(c,rect(x,y,w,height),24,white,'#b7d9d5',2,'#90bdb9',4);
 txt(modal?'本局记录':game.outcome==='win'?'捕捉成功！':'挑战结束',C,y+35,23,ocean,820);
 const fps=stats.activeMs>0?(stats.frames*1000/stats.activeMs).toFixed(1):'—';
 const elapsed=stats.from==null?0:((stats.to??t)-stats.from)/1000;
 const rows=[
  selected.level.id+'  '+selected.level.name+'    ·    '+stats.steps.length+' 步    '+elapsed.toFixed(1)+' 秒',
  '初始化 '+stats.init+' ms    ·    画布 '+g.board.w.toFixed(0)+' × '+g.board.h.toFixed(0),
  '每格 '+g.unit.toFixed(1)+' px    ·    飞行 '+MOTION.fly+' ms',
  '动效绘制 '+fps+' 帧/秒    ·    最多 '+stats.maxBalls+' 球并行',
  '最近 24 步  ·  列号从左到右 1 至 4',
  stats.steps.slice(-24).slice(0,12).join('   ')||'—',
  stats.steps.slice(-24).slice(12).join('   '),
 ];
 rows.forEach((s,i)=>txt(s,C,y+78+i*31,Math.min(14,w/21),i===0?mint:ink,i===0?760:550));
 const bw=(w-48)/2;
 button(x+18,y+height-62,bw,'选关',menu);
 button(C+6,y+height-62,bw,finished?'重新挑战':'继续挑战',()=>{if(finished)start(selected);else{modal=false;request()}},true);
}
function play(){
 const t=clock.now(),state=game.runtime,g=geometry(),f=motion.frame(state,t,true);
 const {level,pixels}=selected,{palette}=level;
 if(f.active){
  if(stats.last!=null&&t>stats.last){stats.activeMs+=t-stats.last;stats.frames++}
  stats.last=t;stats.maxBalls=Math.max(stats.maxBalls,new Set(f.flights.map(p=>p.ballId)).size);
  request();
 }else stats.last=null;
 const finished=game.outcome!=='play'&&!f.active;
 if(finished)stats.to??=t;
 button(L,T,66,'选关',menu);
 button(R-66,T,66,'重玩',()=>start(selected));
 txt(level.id+'  '+level.name,C,T+20,Math.min(19,A/17),ink,820);
 surface(c,g.frame,19,theme.board,'#fffdf1',3,'#b5d4c3',3);
 const progress=(pixels-f.remaining)/pixels;
 txt('捕捉进度',L+16,g.frame.y+19,13,muted,600,'left');
 txt(Math.floor(progress*100)+'%',R-16,g.frame.y+19,14,ink,760,'right');
 plate(c,L+82,g.frame.y+15,A-155,8,4,'#dfe7d9');
 if(progress)plate(c,L+82,g.frame.y+15,(A-155)*progress,8,4,mint);
 if(!board.paint(c,game.entry,f.grid,g.board,{x:0,y:0},dpr,true)){
  f.grid.forEach((v,i)=>{if(v>=0){c.fillStyle=palette[v];c.fillRect(g.board.x+(i%g.width)*g.unit,g.board.y+Math.floor(i/g.width)*g.unit,g.unit,g.unit)}});
 }
 g.slots.forEach(({x,y},i)=>{
  slotRing(c,x,y,g.s*.422,'normal');
  const ball=f.slots[i];
  if(!ball?.visible)return;
  c.save();c.globalAlpha=ball.alpha;
  webBall(c,x,y+ball.dy,g.s*.39*ball.scale,palette[ball.color],ball.remaining,ball);
  c.restore();
 });
 surface(c,rect(L,g.queueTop-8,A,3*g.q+16),19,'#fdfef7','#e4eee4',2,'#bdd9c9',2);
 const visible=new Map(),free=motion.freeNormalSlots(state,t);
 g.queue.forEach((lane,index)=>lane.forEach((box,row)=>{
  const b=state.queue[index][row];if(!b)return;
  const x=box.x+box.w/2,y=box.y+box.h/2+f.queueOffset(index,row);
  const can=row===0&&free>=(b.bond?2:1)&&game.canSelect(index,row);
  const r=g.ballRadius*[1,.83,.75][row];
  visible.set(b.id,{id:b.id,x,y,r});
  c.save();c.translate(x,y);c.scale(r/g.ballRadius,r/g.ballRadius);
  if(can){circle(c,0,0,g.ballRadius+2,'#e3f6de','#63ae81');area(box,()=>pick(index))}
  else c.globalAlpha=b.bond ? .83 : .63;
  spheres.draw(c,0,0,g.ballRadius,palette[b.c],b.n,dpr);c.restore();
 }));
 const routes=[];
 for(const {from,to} of queueBondDisplay(state.queue).pairs){
  const points=bondRoute(visible.get(from.ball.id),visible.get(to.ball.id),[...visible.values()],routes,true);
  routes.push(points);link(points);
 }
 drawCaptureMotion(c,f,g,palette,webBall);
 txt(stats.steps.length+' 步   ·   剩余 '+state.queue.reduce((n,col)=>n+col.length,0)+' 球',L+5,B-8,13,muted,600,'left');
 txt('本局记录  ›',R-6,B-8,14,ocean,700,'right');
 area(rect(R-104,B-24,104,38),()=>{modal=true;request()});
 if(finished||modal)result(g,t,finished);
}
function render(){
 hits=[];
 c.fillStyle=vertical(c,0,H,'#b5e5fa','#f3f7d7');c.fillRect(0,0,W,H);
 if(!game)cards();else play();
}
resize();

