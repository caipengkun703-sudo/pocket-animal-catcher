import {BallAtlas} from './ball-atlas';
import {BoardTexture,type LayerFactory} from './board-texture';
import {drawSymbol} from './web-symbols';
import {fitPage} from './layout';
import {webBattleLayout} from './web-layout';
import {CardList} from './card-list';
import {CaptureTimeline,drawCaptureMotion,type CaptureCue} from './capture-timeline';
import {circle,label,roundPath,star,type Ctx} from './paint';
import {surface,webBall,webButton,slotRing,vertical} from './web-paint';
import {homeScreen,settingsScreen,infoScreen,frontHeader,stageTitle} from './web-front';
import type {AnimalCard,FlightEvent,HitRegion,Rect,Screen,Tool,ViewAction,ViewModel,Viewport} from './view-model';

type Runtime=NonNullable<ViewModel['runtime']>;
type PictureLookup=(path:string)=>CanvasImageSource|null|undefined;
const center=(r:Rect)=>({x:r.x+r.w/2,y:r.y+r.h/2});
const rect=(x:number,y:number,w:number,h:number):Rect=>({x,y,w,h});
const order=(n:number)=>String(n).padStart(3,'0');
const tools:Tool[]=['undo','extra','grab','net'];
const toolNames=['撤回','+1槽','随手拿','捕捉网'];
const toolbarColors=[['#eaf8ed','#b5d7be','#395d43'],['#f3eaff','#d5bcec','#7554a1'],['#fff2d8','#e7bd65','#8c6224'],['#e7f4ff','#8eb8d6','#37617f']];

export class GameView {
  private ctx:Ctx;
  private lookup:PictureLookup;
  private frame=fitPage({width:360,height:650,left:0,right:0,top:0,bottom:0});
  private ratio=1;
  private w=360;
  private h=650;
  private targets:HitRegion[]=[];
  private stageList=new CardList();
  private albumList=new CardList();
  private current:Screen|null=null;
  private locate=true;
  private revealAt:number|null=null;
  private readonly motion:CaptureTimeline;
  private readonly texture:BoardTexture;
  private readonly spheres:BallAtlas;
  constructor(ctx:Ctx,lookup:PictureLookup,sound?:(cue:CaptureCue)=>void,createLayer?:LayerFactory){
    this.ctx=ctx;this.lookup=lookup;this.motion=new CaptureTimeline(sound);this.texture=new BoardTexture(createLayer);this.spheres=new BallAtlas(createLayer);
  }
  get regions():readonly HitRegion[]{return this.targets;}
  hit(x:number,y:number){
    for(let i=this.targets.length-1;i>=0;i--){const r=this.targets[i];if(x>=r.x&&y>=r.y&&x<r.x+r.w&&y<r.y+r.h)return r.action;}
    return null;
  }
  private target=(r:Rect,action:ViewAction)=>{
    const {x,y}=this.frame;this.targets.push({...r,x:r.x+x,y:r.y+y,action});
  };
  scrollBy(distance:number){const list=this.current==='levels'?this.stageList:this.current==='album'?this.albumList:null;return list?.scroll(distance)??false;}
  locateCurrent(){this.locate=true;}
  resetEffects(){this.motion.reset();this.revealAt=null;}
  effectsActive(now:number){return this.motion.active(now);}
  animatePick(before:Runtime,after:Runtime,events:readonly FlightEvent[],now:number){this.motion.pick(before,after,events,now);}
  animate(events:readonly FlightEvent[],now:number){this.motion.enqueue(events,now);}
  private picture=(path:string,area:Rect)=>{
    const img=this.lookup(path);if(!img)return false;
    const side=Math.min(area.w,area.h);
    this.ctx.drawImage(img,area.x+(area.w-side)/2,area.y+(area.h-side)/2,side,side);
    return true;
  };
  private button(r:Rect,title:string,action:ViewAction,bg='#fbfcf6',fg='#365849',size=12,border?:string){
    webButton(this.ctx,r,title,bg,fg,size,undefined,0,9,border??'#c3d0be');this.target(r,action);
  }
  private front(m:ViewModel){return {c:this.ctx,w:this.w,h:this.h,target:this.target,picture:this.picture,m};}
  draw(m:ViewModel,v:Viewport,now:number){
    this.frame=fitPage(v);this.ratio=v.pixelRatio||this.ctx.canvas?.width/v.width||1;
    this.w=360*this.frame.scale;this.h=this.frame.h*this.frame.scale;this.targets=[];
    const c=this.ctx,fg=!['play','lose','win'].includes(m.screen);
    c.fillStyle=fg?vertical(c,0,v.height,'#c5f2e1','#f8f3d5'):'#e7f4e6';c.fillRect(0,0,v.width,v.height);
    c.save();c.translate(this.frame.x,this.frame.y);
    if(this.current!==m.screen){this.revealAt=null;this.locate ||=m.screen==='levels';this.current=m.screen;}
    const a=m.cards.find(x=>x.levelId===m.selectedId||x.animalId===m.selectedId)??m.cards[0];
    let active=false;
    if(!a)label(c,'关卡暂未加载',this.w/2,this.h/2,19,'#273a30',700,'center');
    else switch(m.screen){
      case 'home':homeScreen(this.front(m));break;
      case 'levels':case 'album':this.list(m);break;
      case 'detail':this.detail(a);break;
      case 'settings':settingsScreen(this.front(m));break;
      case 'checkin':case 'inventory':case 'rules':infoScreen(this.front(m));break;
      case 'play':active=this.battle(m,a,now);break;
      case 'win':case 'lose':active=this.result(m,a,now);break;
    }
    if(m.toast){const msg=m.toast;c.font='600 13px sans-serif';const width=Math.min(this.w-24,c.measureText(msg).width+24),y=fg?this.h-50:41;
      surface(c,rect((this.w-width)/2,y,width,30),10,'#2d4e3e');label(c,msg,this.w/2,y+15,13,'#fffdf6',650,'center');}
    c.restore();return active;
  }
  private list(m:ViewModel){
    const c=this.ctx,{w,h}=this,album=m.screen==='album',list=album?this.albumList:this.stageList;
    const current=Math.max(0,m.cards.findIndex(x=>x.unlocked&&!x.completed)),done=m.cards.filter(x=>x.collected).length;
    frontHeader(this.front(m));
    surface(c,rect(12,62,w-24,h-64),22,'#fffdf4','#a4cfad',3);
    drawSymbol(c,album?'paw':'map',w/2-51,100,23);
    label(c,album?'我的动物':'关卡选择',w/2+13,100,23,'#478f68',700,'center');
    label(c,album?'已收集 '+done+' / '+m.cards.length:'完成前一关，解锁下一只动物',w/2,133,13,'#6c8e76',400,'center');
    // Keep navigation reachable while the 34 rows scroll; neither button overlaps the card hit region.
    this.button(rect(23,79,46,33),'返回',{type:'back'},'#fffaf2','#527e63',12,'#cbddc6');
    if(!album)this.button(rect(w-94,79,70,33),'定位当前关',{type:'locate'},'#fffaf2','#527e63',11,'#cbddc6');
    const cardW=(w-58-18)/3,cardH=album?Math.min(158,cardW+45):180;
    list.configure(29,156,cardW,cardH+9,9);list.resize(m.cards.length,h);
    if(this.locate&&!album){list.locate(current);this.locate=false;}
    c.save();roundPath(c,24,list.top,w-48,Math.max(1,h-list.top-12),0);c.clip();
    for(const {index,box,hit} of list.visible()){
      const a=m.cards[index],locked=!album&&!a.unlocked,mid=box.x+box.w/2;
      c.save();if(locked)c.globalAlpha=.70;
      surface(c,box,15,locked?'#eaece7':'#f2f9e9',locked?'#daded6':'#d5e3cb',2);
      const side=Math.min(cardW-10,100);
      c.save();if(locked)c.globalAlpha=.62;
      this.picture(a.collected?a.portrait:a.silhouette,rect(mid-side/2,box.y+(album?6:locked?13:20),side,side));
      c.restore();
      const ty=album?box.y+side+19:box.y+(locked?126:133);
      label(c,album?order(a.displayNumber)+' · '+a.name:stageTitle(a),mid,ty,Math.min(13,cardW*.132),locked?'#959c95':'#567961',800,'center');
      if(locked){label(c,'完成前面的已启用',mid,ty+24,10.8,'#949c94',700,'center');label(c,'关卡后开放',mid,ty+38,10.8,'#949c94',700,'center');}
      else label(c,album?(a.collected?'已收集':'未收集'):a.completed?'已通关 · 可重玩':'可以挑战',mid,ty+23,10.8,'#567961',700,'center');
      c.restore();this.target(hit,album?{type:'detail',animalId:a.animalId}:{type:'start',levelId:a.levelId});
    }
    c.restore();
  }
  private detail(a:AnimalCard){
    const {ctx:c,w,h}=this;surface(c,rect(12,45,w-24,h-108),22,'#fffdf4','#a4cfad',3);
    label(c,'图鉴 '+order(a.displayNumber),w/2,79,14,'#56705b',600,'center');
    const side=Math.min(w*.66,h*.40,260);this.picture(a.collected?a.portrait:a.silhouette,rect((w-side)/2,104,side,side));
    label(c,a.name,w/2,side+135,26,'#244e35',750,'center');label(c,a.category,w/2,side+171,14,'#56705b',600,'center');
    const text=a.collected?a.description:'通关第 '+a.level.order+' 关即可收藏';this.paragraph(text,side+211,w-65,14);
    this.button(rect(22,h-53,w-44,43),'返回图鉴',{type:'album'},'#70bf89','#fff',17);
  }
  private paragraph(text:string,y:number,width:number,size:number){
    const c=this.ctx;c.font=size+'px sans-serif';let row='';
    for(const ch of text){if(row&&c.measureText(row+ch).width>=width){label(c,row,this.w/2,y,size,'#58665e',500,'center');y+=22;row='';}row+=ch;}
    if(row)label(c,row,this.w/2,y,size,'#58665e',500,'center');
  }
  private pixelBoard(a:AnimalCard,grid:readonly number[],area:Rect){
    const {ctx:c,frame:f,ratio:p}=this,{width:cols,height:rows}=a.level.board;
    if(this.texture.paint(c,a,grid,area,f,p))return;
    // Quantize shared edges in physical pixels; the board, source pixels and flights use the same geometry.
    const x=Array.from({length:cols+1},(_,i)=>(Math.round((f.x+area.x+i*area.w/cols)*p)/p-f.x)/f.scale);
    const y=Array.from({length:rows+1},(_,i)=>(Math.round((f.y+area.y+i*area.h/rows)*p)/p-f.y)/f.scale);
    const exposed=new Set<number>();
    for(let col=0;col<cols;col++)for(let row=rows-1;row>=0;row--){const k=row*cols+col;if(grid[k]>=0){exposed.add(k);break;}}
    c.save();c.scale(f.scale,f.scale);c.imageSmoothingEnabled=false;
    for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const i=row*cols+col,color=grid[i];if(color<0)continue;
      const w=x[col+1]-x[col],h=y[row+1]-y[row];
      c.fillStyle=a.level.palette[color];c.fillRect(x[col],y[row],w,h);
      const edge=(exposed.has(i)?1:.35)/f.scale;
      c.strokeStyle=exposed.has(i)?'rgba(255,255,255,.52)':'rgba(23,29,29,.145)';c.lineWidth=edge;
      c.strokeRect?.(x[col]+edge/2,y[row]+edge/2,w-edge,h-edge);
    }c.restore();
  }
  private battle(m:ViewModel,a:AnimalCard,now:number){
    const {ctx:c,w,h}=this,r=m.runtime;if(!r)return false;
    const visual=this.motion.frame(r,now),g=webBattleLayout(w,h,visual.slots.length,visual.rescueSlots.some(Boolean)?visual.rescueSlots.length:0);
    const {inner,innerWidth,panelPad}=g,total=a.level.board.cells.reduce((n,k)=>n+Number(k>=0),0),captured=total-visual.remaining;
    const hy=g.tiny?3:7,small=w<345;
    label(c,'动物捕捉器',8,hy+16,small?15:17,'#234337',750);
    this.button(rect(w-187,hy,59,32),'⌂ 首页',{type:'home'});this.button(rect(w-122,hy,66,32),'音效：'+(m.sound?'开':'关'),{type:'sound'});
    this.button(rect(w-50,hy,42,32),'重开',{type:'retry'});
    surface(c,g.field,13,'#fffef6','#ced9c7');
    label(c,'第 '+a.level.order+' / '+m.cards.length+' 关 · '+stageTitle(a),inner,g.field.y+panelPad+8,small?11:13,'#234337',700);
    label(c,captured+' / '+total+' 像素',inner+innerWidth,g.field.y+panelPad+8,11,'#506457',400,'right');
    surface(c,rect(inner,g.field.y+panelPad+21,innerWidth,4),2,'#d8dfce');
    if(captured>0)surface(c,rect(inner,g.field.y+panelPad+21,innerWidth*captured/total,4),2,'#56856a');
    surface(c,g.boardRim,6,'#e6e9db','#c5cfc1',1.5);this.pixelBoard(a,visual.grid,g.board);
    surface(c,g.zone,9,'#eef2e7');
    const occupied=visual.slots.filter(Boolean).length;
    if(occupied>=4)surface(c,rect(g.zone.x+3,g.zone.y+(g.compact?3:18),g.zone.w-6,g.zone.h-(g.compact?6:21)),12,occupied>=5?'#f2d3cd':'#f7edce',occupied>=5?'#d44e48':'#d9a83a',2);
    label(c,'捕捉槽位',inner+5,g.zone.y+(g.compact?g.zone.h/2-6:10),11,'#234337',700);
    label(c,occupied+'/'+visual.slots.length,g.compact?inner+25:inner+innerWidth-5,g.zone.y+(g.compact?g.zone.h/2+9:10),11,'#506457',800,g.compact?'center':'right');
    const drawSlots=(spots:typeof g.slots,balls:typeof visual.slots)=>spots.forEach((p,i)=>{
      const ball=balls[i];if(!ball?.visible){slotRing(c,p.x,p.y,g.ballRadius,i===5);return;}
      c.save();c.globalAlpha=ball.alpha;webBall(c,p.x,p.y+ball.dy,g.ballRadius*ball.scale,a.level.palette[ball.color],ball.remaining,{open:ball.open,impact:ball.impact});c.restore();
    });
    drawSlots(g.slots,visual.slots);if(g.rescueSlots.length){label(c,'救援区',inner+8,g.rescueSlots[0].y,12,'#365e54',650);drawSlots(g.rescueSlots,visual.rescueSlots);}
    surface(c,g.toolPanel,13,'#fffef6','#ced9c7');if(!g.compact)label(c,'道具',inner,g.toolPanel.y+panelPad+6,11,'#234337',700);
    for(const [i,t] of g.tools.entries()){
      const tool=tools[i],colors=toolbarColors[i],disabled=m.inventory[tool]===0||(tool==='undo'&&captured===0&&!r.slots.some(Boolean));
      c.save();if(disabled)c.globalAlpha=.55;
      surface(c,t,9,colors[0],m.grabMode&&tool==='grab'?'#f0ad30':colors[1],2);
      const p=center(t);if(w>380)drawSymbol(c,tool,p.x-15,p.y-6,15);label(c,toolNames[i],p.x+(w>380?8:0),p.y-6,11,colors[2],800,'center');
      label(c,'库存 '+m.inventory[tool],p.x,p.y+9,10,colors[2],500,'center');c.restore();this.target(t,{type:'tool',tool});
    }
    this.button(g.inventory,'背包',{type:'inventory'},'#eef2e7','#365849',11,'#bdcdb6');
    surface(c,g.queuePanel,13,'#fffef6','#ced9c7');
    label(c,'捕捉球',inner,g.queuePanel.y+panelPad+7,12,'#234337',700);
    label(c,'剩余捕捉球：'+r.queue.reduce((n,col)=>n+col.length,0)+' 个',inner+innerWidth,g.queuePanel.y+panelPad+7,11,'#506457',400,'right');
    const visible=new Map<number,{x:number;y:number;mate:number}>();
    const topIds=new Set(r.queue.map(col=>col[0]?.id));
    for(let col=0;col<4;col++)for(let row=0;row<3;row++){
      const ball=r.queue[col]?.[row];if(!ball)continue;
      const box=g.queue[col][row],p=center(box);p.y+=visual.queueOffset(col,row);
      const can=row===0?(!ball.bond||(topIds.has(ball.bond)&&r.slots.filter(b=>!b).length>=2)):m.grabMode&&!ball.bond;
      c.save();if(!can)c.globalAlpha=.60;
      if(can||ball.bond){c.beginPath();c.arc(p.x,p.y,g.ballRadius+(can?3:1),0,Math.PI*2);c.lineWidth=can?2:1.5;c.strokeStyle=can?'#83a68a':'#e7c47f';c.stroke();}
      this.spheres.draw(c,p.x,p.y,g.ballRadius,a.level.palette[ball.c],ball.n,this.ratio);
      if(row===0&&col===m.hintColumn){c.beginPath();c.arc(p.x,p.y,g.ballRadius+5,0,Math.PI*2);c.lineWidth=3;c.strokeStyle='#e6b94d';c.stroke();}
      c.restore();
      if(ball.bond)visible.set(ball.id,{...p,mate:ball.bond});this.target(box,{type:'pick',column:col,row});
    }
    for(const [id,p] of visible){const q=visible.get(p.mate);if(!q||p.mate<=id)continue;this.link(p,q,g.ballRadius);}
    label(c,m.grabMode?'随手拿：选择可见捕捉球':visual.active?'捕捉中 · 可继续选择':'选择合适颜色的捕捉球',8,g.footer+15,11,'#234337',700);
    this.button(rect(w-64,g.footer,56,30),'提示',{type:'hint'},'#fff','#273a30',12);
    drawCaptureMotion(c,visual,{...g,width:a.level.board.width,height:a.level.board.height},a.level.palette,webBall);
    return visual.active;
  }
  private link(p:{x:number;y:number},q:{x:number;y:number},r:number){
    const c=this.ctx,flat=Math.abs(p.y-q.y)<r*.5;
    const [a,b]=flat?(p.x<q.x?[p,q]:[q,p]):(p.y<q.y?[p,q]:[q,p]);
    const u={x:a.x+(flat?r*.72:0),y:a.y+(flat?0:r*.72)},v={x:b.x-(flat?r*.72:0),y:b.y-(flat?0:r*.72)};
    c.beginPath();c.moveTo(u.x,u.y);
    if(flat||Math.abs(u.x-v.x)<r*.5)c.lineTo(v.x,v.y);
    else{const y=(u.y+v.y)/2,d=Math.sign(v.x-u.x),k=Math.max(0,Math.min(6,(v.y-u.y)/4,Math.abs(v.x-u.x)/4));
      c.lineTo(u.x,y-k);c.quadraticCurveTo(u.x,y,u.x+d*k,y);c.lineTo(v.x-d*k,y);c.quadraticCurveTo(v.x,y,v.x,y+k);c.lineTo(v.x,v.y);}
    c.lineCap='round';c.lineJoin='round';c.strokeStyle='#855020';c.lineWidth=2.5;c.stroke();for(const e of [u,v])circle(c,e.x,e.y,2.4,'#fff3cf','#805321');
  }
  private result(m:ViewModel,a:AnimalCard,now:number){
    const {ctx:c,w,h}=this;this.battle(m,a,now);this.targets=[];
    surface(c,rect(0,0,w,h),0,'rgba(20,36,29,.80)');
    const win=m.screen==='win',fresh=win&&m.firstCatch,width=Math.min(350,w*.92),height=fresh?Math.min(448,h-22):225;
    const x=(w-width)/2,y=(h-height)/2,mid=w/2;
    surface(c,rect(x,y,width,height),18,'#fffdf4',win?'#bcccb6':'#bd6256');
    if(win){drawSymbol(c,'celebrate',mid,y+32,32);}
    else{c.save();c.translate(mid,y+32);c.beginPath();c.moveTo(-2,13);c.bezierCurveTo?.(-23,-2,-14,-19,-2,-9);c.lineTo(2,-4);c.lineTo(-2,0);c.lineTo(3,4);c.closePath();c.fillStyle='#bd6256';c.fill();c.beginPath();c.moveTo(4,11);c.lineTo(6,4);c.lineTo(2,0);c.lineTo(6,-5);c.bezierCurveTo?.(20,-20,25,-1,4,11);c.fill();c.restore();}
    label(c,fresh?'新动物解锁！':win?'捕捉成功！':'挑战失败！',mid,y+61,23,'#273a30',900,'center');
    this.paragraph(fresh?'已加入动物图鉴':win?'成功完成 '+stageTitle(a)+'！收藏记录已保留。':(m.runtime?.slots.length??5)+' 个捕捉槽位都被占满，剩余捕捉球无法进入，动物像素仍未清空。',y+96,width-42,14);
    let animating=false;
    if(fresh){
      const size=Math.min(210,w*.56,h*.26),artY=y+115;
      if(this.lookup(a.portrait)&&this.revealAt===null)this.revealAt=now;
      const t=this.revealAt===null?1:Math.min(1,(now-this.revealAt)/580),zoom=1-.24*(1-t)**3+.045*Math.sin(t*Math.PI*2);
      this.picture(a.portrait,rect(mid-size*zoom/2,artY+(size-size*zoom)/2,size*zoom,size*zoom));
      if(t<1){star(c,mid-size*.36,artY+size*.20,5*Math.sin(t*Math.PI),'#e6af3c');animating=true;}
      label(c,a.name,mid,artY+size+17,19,'#273a30',700,'center');
      const group=m.cards.filter(item=>item.category===a.category);
      label(c,'图鉴 '+order(a.displayNumber)+' · '+a.category+' '+group.filter(item=>item.collected).length+' / '+group.length,mid,artY+size+43,13,'#58665e',500,'center');
    }
    const by=y+height-62, gap=6,bw=(width-38-gap*2)/3,last=m.cards[m.cards.length-1]===a;
    this.button(rect(x+19,by,bw,44),fresh?(last?'再次挑战':'继续挑战'):win&&!last?'下一关':'重新挑战',win&&!last?{type:'next'}:{type:'retry'},win?'#397658':'#bd6256','#fff',14,win?'#397658':'#bd6256');
    this.button(rect(x+19+bw+gap,by,bw,44),fresh?'查看图鉴':win?'再玩一局':'换一局',fresh?{type:'album'}:{type:'retry'},'#fff','#273a30',14,'#fff');
    this.button(rect(x+19+(bw+gap)*2,by,bw,44),'返回首页',{type:'home'},'#e6e8df','#426a50',14,'#e6e8df');return animating;
  }
}
