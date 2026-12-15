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

import {fitPage,PAGE_WIDTH} from '../../../wechat-minigame/src/layout.ts';
import {webBattleLayout} from '../../../wechat-minigame/src/web-layout.ts';

ensureRuntimeCompatibility();
const list=__SAMPLES__,canvas=wx.createCanvas(),c=canvas.getContext('2d');
const make=(width,height)=>wx.createOffscreenCanvas?.({type:'2d',width,height})||wx.createCanvas();
const board=new BoardTexture(make),spheres=new BallAtlas(make);
const clock=new PresentationClock(), motion=new CaptureTimeline();
const ink='#234a54',ocean='#1d7685',mint='#179567',white='#fffef6',muted='#53777b';
const txt=(s,x,y,size,col=ink,weight=650,align='center')=>label(c,s,x,y,size,col,weight,align);
const rect=(x,y,w,h)=>({x,y,w,h});
const proposals=list.filter(p=>p.proposal);
let frame,version='current',pageNo=0,jumpGroup=null,subset=false;
const labelVersion=()=>version==='current'?'当前':'建议';
const visible=()=>subset?proposals:list;
function switchMode(onlyProposed,side){
 const anchor=visible()[pageNo*perPage];
 subset=onlyProposed;version=side;
 pageNo=Math.max(0,Math.floor(visible().indexOf(anchor)/perPage));
 jumpGroup=null;
}
let W,H,L,R,T,B,A,C,dpr,game,selected,stats,hits=[],ticket=false,modal=false,epoch=0;
function resize(){
 const display=readDisplay(wx),v=display.view;
 frame=fitPage(v);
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
 clear();jumpGroup=null;selected=sample;
 const {level}=sample, t=Date.now();
 // Each run owns an ephemeral storage namespace. No wx storage API is involved.
 const records=new Map(),scope='v1230-trial/'+version+'/'+sample.id+'/';
 const scratch={get:k=>records.get(scope+k),set:(k,v)=>records.set(scope+k,v)};
 game=new GameSession([{levelId:level.id,animalId:sample.animalId,level,version:1}],scratch,false);
 if(!game.start(level.id).ok)throw Error('无法启动样例');
 stats={init:Date.now()-t,steps:[],from:null,to:null,frames:0,last:null,activeMs:0,maxBalls:0,cell:0};
 request();
}
function pick(col){
 const t=clock.now(),s=game.runtime,b=s.queue[col][0];
 if(!b||game.outcome!=='play'||motion.freeNormalSlots(s,t)<(b.bond!=null?2:1)||!game.canSelect(col,0))return;
 const result=game.pick(col,0);if(!result.ok)return;
 if(!motion.pick(s,game.runtime,result.events,t))throw Error('槽位分配不一致');
 stats.from??=t;stats.steps.push(col+1);
 request();
}
function button(x,y,w,text,action,accent=false,height=39){
 const box=rect(x,y,w,height);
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
const perPage=10;
const pages=()=>Math.ceil(visible().length/perPage);
function changePage(page){
 hits=[];
 pageNo=(page+pages())%pages();
 request();
}
function jump(){
 const groupSize=25,groups=Math.ceil(list.length/groupSize),gap=8;
 const rowH=Math.min(71,(B-T-198)/5);
 const w=(A-4*gap)/5, y0=(T+B-190-5*rowH)/2;
 txt('按编号选关 · 当前',C,y0+20,23,ink,820);
 const bw=(A-(groups-1)*gap)/groups;
 for(let g=0;g<groups;g++){
  const first=g*groupSize+1,last=Math.min(list.length,first+groupSize-1);
  const box=rect(L+g*(bw+gap),y0+54,bw,40);
  const on=g===jumpGroup;
  webButton(c,box,first+'–'+last,on?'#4fbe78':white,on?'#fff':ocean,Math.min(14,bw/4.5),on?'#25885f':'#b9d8d2',3,12);
  area(box,()=>{hits=[];jumpGroup=g;request()});
 }
 list.slice(jumpGroup*groupSize,(jumpGroup+1)*groupSize).forEach((pair,j)=>{
  const x=L+(j%5)*(w+gap),y=y0+115+Math.floor(j/5)*rowH;
  const sample=pair[version],n=jumpGroup*groupSize+j;
  button(x,y,w,sample.id.slice(1),()=>{
   pageNo=Math.floor(n/perPage);
   start(sample);
  },sample===selected,rowH-gap);
 });
 button(C-70,y0+5*rowH+133,140,'返回列表',()=>{jumpGroup=null;hits=[];request()});
}
function cards(){
 if(jumpGroup!=null)return jump();
 const available=B-T,gap=9,h=Math.min(119,(available-187-4*gap)/5),w=(A-gap)/2;
 const y0=T+(available-5*h-4*gap-187)/2;
 txt('口袋动物捕捉',C,y0+17,25,ink,900);
 star(c,C-104,y0+14,8,'#ffc550');star(c,C+104,y0+14,8,'#ffc550');
 const bw=(A-2*gap)/3;
 const opt=(i,text,action,accent)=>button(L+i*(gap+bw),y0+45,bw,text,()=>{hits=[];action();request()},accent);
 opt(0,'全部当前',()=>switchMode(false,'current'),!subset);
 opt(1,'对照·当前',()=>switchMode(true,'current'),subset&&version==='current');
 opt(2,'对照·建议',()=>switchMode(true,'proposal'),subset&&version==='proposal');
 visible().slice(pageNo*perPage,(pageNo+1)*perPage).forEach((pair,i)=>{
  const sample=pair[version],{id,name,level,pixels}=sample;
  const y=y0+101+Math.floor(i/2)*(h+gap),x=L+(i%2)*(w+gap);
  const box=rect(x,y,w,h);
  surface(c,box,17,white,'#fff',2,'#b8d9ce',3);
  const side=Math.min(h-12,w*.48);
  plate(c,x+6,y+(h-side)/2,side,side,12,Math.floor(i/2)%2?'#fff0de':'#e3f3ef');
  thumbnail(level,x+6+side/2,y+h/2,side-6);
  const cx=x+side+6+(w-side-6)/2;
  txt(id,cx,y+h*.36,Math.min(18,w/8),ink,800);
  const label=name;
  txt(label,cx,y+h*.67,Math.min(14,(w-side-13)/label.length),muted,560);
  area(box,()=>start(sample));
 });
 const foot=y0+5*h+4*gap+118,nav=Math.min(91,(A-140-2*gap)/2);
 if(pages()>1)button(L,foot,nav,'上一页',()=>changePage(pageNo-1));
 const pager='  '+(pageNo+1)+' / '+pages();
 if(subset)button(pages()>1?L+nav+gap:C-96,foot,pages()>1?A-2*nav-2*gap:192,pages()>1?'切换配置'+pager:(version==='current'?'切换至建议配置':'切换至当前配置'),()=>{
  hits=[];switchMode(true,version==='current'?'proposal':'current');request();
 },true);
 else button(L+nav+gap,foot,A-2*nav-2*gap,'直选'+pager,()=>{hits=[];jumpGroup=Math.floor(pageNo*perPage/25);request()},true);
 if(pages()>1)button(R-nav,foot,nav,'下一页',()=>changePage(pageNo+1));
 txt(subset?'仅列有建议的 '+proposals.length+' 关  ·  正在试 '+labelVersion()+'配置':'125 关当前配置  ·  不消耗体力，不保存进度',C,foot+58,Math.min(13,A/24),muted,520);
}
function geometry(){
 const {width,height}=selected.level.board;
 const layout=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,width,height);
 return {...layout,width,height,unit:layout.board.w/width};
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
  selected.id+'  '+labelVersion()+'配置    ·    '+stats.steps.length+' 步    '+elapsed.toFixed(1)+' 秒',
  '窗口 '+W+' × '+H+'   ·   画布 '+g.board.w.toFixed(1)+' × '+g.board.h.toFixed(1),
  '每格 '+g.unit.toFixed(1)+' px    ·    飞行 '+MOTION.fly+' ms',
  '动效绘制 '+fps+' 帧/秒    ·    最多 '+stats.maxBalls+' 球并行',
  '初始化 '+stats.init+' ms   ·   最近 24 步（列号）',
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
 const top=frame.y+2;
 button(frame.x+7,top,64,'选关',menu,false,g.tiny?28:33);
 button(frame.x+PAGE_WIDTH*frame.scale-71,top,64,'重玩',()=>start(selected),false,g.tiny?28:33);
 const title=selected.id+' · '+labelVersion()+' · '+selected.name;
 txt(title,C,top+(g.tiny?14:16.5),Math.min(15,(PAGE_WIDTH*frame.scale-151)/title.length),ink,820);
 c.save();c.translate(frame.x,frame.y);
 const progress=(pixels-f.remaining)/pixels;
 txt('捕捉进度',g.inner,g.field.y+2,10,theme.blue,650,'left');
 txt(Math.floor(progress*100)+'%',g.inner+g.innerWidth,g.field.y+2,12,ink,750,'right');
 surface(c,rect(g.inner+48,g.field.y-1,g.innerWidth-94,7),4,'#c4e5ed');
 if(progress)surface(c,rect(g.inner+48,g.field.y-1,(g.innerWidth-94)*progress,7),4,'#69c447');
 surface(c,g.boardRim,12,theme.board,'#d8f1f3',3,'#70adbf',3);
 if(!board.paint(c,game.entry,f.grid,g.board,frame,dpr,true)){
  f.grid.forEach((v,i)=>{if(v>=0){c.fillStyle=palette[v];c.fillRect(g.board.x+(i%g.width)*g.unit,g.board.y+Math.floor(i/g.width)*g.unit,g.unit,g.unit)}});
 }
 g.slots.forEach(({x,y},i)=>{
  slotRing(c,x,y,g.slotRadius,'normal');
  const ball=f.slots[i];
  if(!ball?.visible)return;
  c.save();c.globalAlpha=ball.alpha;
  webBall(c,x,y+ball.dy,g.slotRadius*ball.scale,palette[ball.color],ball.remaining,ball);
  c.restore();
 });
 surface(c,g.queuePanel,19,'#fdfef7','#e4eee4',2,'#bdd9c9',2);
 const visible=new Map(),free=motion.freeNormalSlots(state,t);
 g.queue.forEach((lane,index)=>lane.forEach((box,row)=>{
  const b=state.queue[index][row];if(!b)return;
  const x=box.x+box.w/2,y=box.y+box.h/2+f.queueOffset(index,row);
  const can=row===0&&free>=(b.bond!=null?2:1)&&game.canSelect(index,row);
  const r=g.ballRadius*[1,.83,.75][row];
  visible.set(b.id,{id:b.id,x,y,r});
  c.save();c.translate(x,y);c.scale(r/g.ballRadius,r/g.ballRadius);
  if(can){circle(c,0,0,g.ballRadius+2,'#e3f6de','#63ae81');area(rect(frame.x+box.x,frame.y+box.y,box.w,box.h),()=>pick(index))}
  else c.globalAlpha=b.bond ? .83 : .63;
  spheres.draw(c,0,0,g.ballRadius,palette[b.c],b.n,dpr);c.restore();
 }));
 const routes=[];
 for(const {from,to} of queueBondDisplay(state.queue).pairs){
  const points=bondRoute(visible.get(from.ball.id),visible.get(to.ball.id),[...visible.values()],routes,true);
  routes.push(points);link(points);
 }
 drawCaptureMotion(c,f,g,palette,webBall);
 const p=g.toolPanel;
 surface(c,p,14,white,'#d3e3cc');
 txt(stats.steps.length+' 步   ·   剩余 '+state.queue.reduce((n,col)=>n+col.length,0)+' 球',p.x+14,p.y+p.h/2,13,muted,600,'left');
 txt('本局记录  ›',p.x+p.w-12,p.y+p.h/2,14,ocean,720,'right');
 area(rect(frame.x+p.x,frame.y+p.y,p.w,p.h),()=>{modal=true;request()});
 c.restore();
 if(finished||modal)result(g,t,finished);
}
function render(){
 hits=[];
 c.fillStyle=vertical(c,0,H,'#b5e5fa','#f3f7d7');c.fillRect(0,0,W,H);
 if(!game)cards();else play();
}
resize();
