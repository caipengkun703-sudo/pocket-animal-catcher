import { battleLayout, fitPage } from './layout';
import { CardList } from './card-list';
import { DEFAULT_CONFIG, rewardText } from '../../packages/economy/config.mjs';
import { backArrow, ball, circle, cream, ink, label, line, lock, moss, muted, paper, plate, roundPath, star, type Ctx } from './paint';
import type { AnimalCard, FlightEvent, HitRegion, Rect, Screen, Tool, ViewAction, ViewModel, Viewport } from './view-model';

type ImageLookup = (path: string) => CanvasImageSource | null | undefined;
type Flight = FlightEvent & { start: number; end: number };
type Runtime = NonNullable<ViewModel['runtime']>;
type Arrival = { id:number; color:number; capacity:number; column:number; row:number; slot:number; start:number };
type Completion = { id:number; slot:number; color:number; start:number };
const toolNames: Record<Tool,string> = { undo:'撤销', extra:'加一槽', grab:'随手拿', net:'捕捉网' };
const tools: Tool[] = ['undo','extra','grab','net'];
const zeroPad = (n:number)=>String(n).padStart(3,'0');
const center = (r:Rect)=>({ x:r.x+r.w/2, y:r.y+r.h/2 });

/** The presenter owns only geometry and transient decoration. It never settles a turn. */
export class GameView {
  private ctx: Ctx;
  private getImage: ImageLookup;
  private frame = fitPage({width:360,height:650,top:0,left:0,bottom:0,right:0});
  private targets: HitRegion[] = [];
  private flights: Flight[] = [];
  private arrivals:Arrival[]=[];
  private completions:Completion[]=[];
  private stageList=new CardList();
  private albumList=new CardList();
  private locateOnDraw=true;
  private lastScreen: Screen | null = null;
  private revealAt: number | null = null;
  private pixelRatio=1;
  constructor(ctx: Ctx, getImage: ImageLookup) { this.ctx=ctx;this.getImage=getImage; }

  get regions(): readonly HitRegion[] { return this.targets; }
  hit(x:number,y:number): ViewAction | null {
    for(let i=this.targets.length-1;i>=0;i--) {
      const r=this.targets[i]; if(x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h)return r.action;
    }
    return null;
  }
  private target(r:Rect, action:ViewAction) {
    const f=this.frame;
    this.targets.push({x:f.x+r.x*f.scale,y:f.y+r.y*f.scale,w:r.w*f.scale,h:r.h*f.scale,action});
  }
  scrollBy(cssDistance:number) {
    const list=this.lastScreen==='levels'?this.stageList:this.lastScreen==='album'?this.albumList:null;
    return list?.scroll(cssDistance/this.frame.scale)??false;
  }
  locateCurrent(){this.locateOnDraw=true;}
  resetEffects() { this.arrivals=[];this.completions=[];this.flights=[];this.revealAt=null; }
  animatePick(before:Runtime,after:Runtime,events:readonly FlightEvent[],now:number) {
    const queued=new Set(after.queue.flat().map(ball=>ball.id));
    for(const [column,candidates] of before.queue.entries())for(const [row,ball] of candidates.slice(0,3).entries()){
      if(queued.has(ball.id))continue;
      const retained=after.slots.findIndex(s=>s?.id===ball.id);
      const slot=retained>=0?retained:events.find(e=>e.ballId===ball.id)?.slot;
      if(slot!==undefined)this.arrivals.push({id:ball.id,color:ball.c,capacity:ball.n,column,row,slot,start:now});
    }
    this.arrivals=this.arrivals.filter(a=>now-a.start<185).slice(-12);
    this.animate(events,now);
  }
  animate(events: readonly FlightEvent[], now:number) {
    this.flights=this.flights.filter(f=>f.end>now);
    const lanes=new Map<number,FlightEvent[]>();
    for (const e of events) {
      const group=lanes.get(e.ballId);
      if(group)group.push(e);else lanes.set(e.ballId,[e]);
      if(e.remaining===0)this.completions.push({id:e.ballId,slot:e.slot,color:e.color,start:now+215});
    }
    this.completions=this.completions.filter(a=>now-a.start<265).slice(-12);
    // Round-robin keeps every active ball visible, including when the per-frame budget is full.
    const incoming: Flight[]=[];
    for(let part=0;part<3;part++)for(const lane of lanes.values()) {
      const samples=Math.min(3,lane.length);
      if(part>=samples)continue;
      const index=samples===1?0:Math.round(part*(lane.length-1)/(samples-1));
      const start=now+part*42;
      incoming.push({...lane[index],start,end:start+315});
    }
    this.flights.push(...incoming);
    if(this.flights.length>24)this.flights=this.flights.slice(-24);
  }
  draw(model:ViewModel,viewport:Viewport,now:number):boolean {
    this.targets=[];this.frame=fitPage(viewport);
    this.pixelRatio=viewport.pixelRatio || this.ctx.canvas?.width / viewport.width || 1;
    const c=this.ctx,f=this.frame;
    c.fillStyle=paper;c.fillRect(0,0,viewport.width,viewport.height);
    c.save();c.translate(f.x,f.y);c.scale(f.scale,f.scale);
    if(this.lastScreen!==model.screen){
      this.revealAt=null;if(model.screen==='levels')this.locateOnDraw=true;this.lastScreen=model.screen;
    }
    const selected=model.cards.find(a=>a.levelId===model.selectedId||a.animalId===model.selectedId)??model.cards[0];
    let animating=false;
    if(!selected) {
      label(c,'关卡暂未加载',180,f.h/2,19,ink,650,'center');
    } else {
      switch(model.screen) {
        case 'home': this.home(model);break;
        case 'levels':this.levels(model);break;
        case 'album':this.album(model);break;
        case 'detail':this.detail(selected);break;
        case 'settings':this.settings(model);break;
        case 'checkin':this.checkin();break;
        case 'play':animating=this.battle(model,selected,now);break;
        case 'lose':case 'win':animating=this.result(model,selected,now);break;
      }
    }
    if(model.toast) {
      const text=model.toast;
      c.font='600 14px sans-serif';
      const width=Math.max(90, Math.min(330,c.measureText(text).width+30));
      const y=model.screen==='play'?49:f.h-70;
      plate(c,(360-width)/2,y,width,32,13,'#234a3d');
      this.shortText(text,180,y+16,width-18,14,'#fffdf3','center');
    }
    c.restore();
    return animating;
  }
  private shortText(value:string,x:number,y:number,width:number,size:number,color=ink,align:CanvasTextAlign='left') {
    const c=this.ctx;c.font='600 '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
    let valueFits=value;
    if(c.measureText(value).width>width){
      while(valueFits.length&&c.measureText(valueFits+'…').width>width)valueFits=valueFits.slice(0,-1);
      valueFits+='…';
    }
    label(c,valueFits,x,y,size,color,600,align);
  }
  private button(r:Rect,text:string,action:ViewAction,primary=false) {
    const c=this.ctx;
    plate(c,r.x,r.y+2,r.w,r.h,13,primary?'#244b38':'#d4d6c1');
    plate(c,r.x,r.y,r.w,r.h,13,primary?moss:cream,primary?undefined:'#cbd4bd');
    label(c,text,r.x+r.w/2,r.y+r.h/2,16,primary?'#fffdf1':ink,650,'center');
    this.target(r,action);
  }
  private heading(text:string,detail?:string,subtitle?:string) {
    const c=this.ctx;
    plate(c,12,5,40,38,13,cream,'#cbd4bd');
    backArrow(c,32,24);this.target({x:9,y:2,w:46,h:43},{type:'back'});
    label(c,text,63,subtitle?16:24,subtitle?20:22,ink,750);
    if(subtitle)label(c,subtitle,64,37,11,muted,600);
    if(detail)label(c,detail,346,25,12,muted,600,'right');
  }
  private image(path:string, box:Rect) {
    const img=this.getImage(path);
    if(!img)return false;
    const dim=Math.min(box.w,box.h);
    this.ctx.drawImage(img,box.x+(box.w-dim)/2,box.y+(box.h-dim)/2,dim,dim);
    return true;
  }
  private pixelArt(card:AnimalCard, cells:readonly number[], area:Rect, silhouette=false) {
    const c=this.ctx, {width,height}=card.level.board;
    const dx=area.w/width, dy=area.h/height;
    const f=this.frame,ratio=this.pixelRatio;
    const snap=(n:number,origin:number)=>(Math.round((origin+n*f.scale)*ratio)/ratio-origin)/f.scale;
    const xs=Array.from({length:width+1},(_,i)=>snap(area.x+i*dx,f.x));
    const ys=Array.from({length:height+1},(_,i)=>snap(area.y+i*dy,f.y));
    // Shared, device-pixel-aligned edges avoid light seams inside a flat color block.
    for(let y=0;y<height;y++)for(let x=0;x<width;) {
      const color=cells[y*width+x], from=x++;
      while(x<width && cells[y*width+x]===color)x++;
      if(color<0)continue;
      c.fillStyle=silhouette?'#42584c':card.level.palette[color];
      c.fillRect(xs[from],ys[y],xs[x]-xs[from],ys[y+1]-ys[y]);
    }
  }
  private home(m:ViewModel) {
    const c=this.ctx,h=this.frame.h;
    const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)
      ?? m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
    const collected=m.cards.filter(a=>a.collected).length;
    // The web title uses a sprout and a forest-green wordmark.
    circle(c,33,26,18,moss);
    line(c,[[32,34],[33,26],[40,19]],'#fff8e5',2);
    c.beginPath();c.moveTo(33,26);c.quadraticCurveTo(22,26,23,17);c.quadraticCurveTo(32,17,33,26);
    c.moveTo(34,24);c.quadraticCurveTo(33,15,43,14);c.quadraticCurveTo(43,21,34,24);c.fillStyle='#e5efbd';c.fill();
    label(c,'动物捕捉器',59,26,26,ink,800);
    const sound={x:272,y:7,w:76,h:37};plate(c,sound.x,sound.y,sound.w,sound.h,17,cream,'#bdcdb6');
    label(c,m.sound?'声音 开':'声音 关',310,26,13,ink,650,'center');this.target(sound,{type:'sound'});
    const hero={x:12,y:54,w:336,h:h-260};
    plate(c,hero.x,hero.y+3,hero.w,hero.h,24,'#adc5a6');
    plate(c,hero.x,hero.y,hero.w,hero.h,24,'#dce9ce','#9fba93');
    c.save();roundPath(c,hero.x,hero.y,hero.w,hero.h,24);c.clip();
    const middle=hero.y+hero.h*.49;
    circle(c,189,middle,Math.min(127,hero.h*.36),'#fbefd0');
    circle(c,hero.x-53,hero.y+hero.h+48,145,'#c8dfba');
    circle(c,hero.x+hero.w+29,hero.y+hero.h+45,141,'#bed8b1');
    star(c,71,middle-31,6,'#93ad77');star(c,293,middle+8,5,'#91aa75');
    const sz=Math.min(275,hero.h*.73),art={x:180-sz/2,y:middle-sz/2,w:sz,h:sz};
    if(!this.image(stage.portrait,art))this.pixelArt(stage,stage.level.board.cells,art);
    c.restore();
    label(c,'第 '+zeroPad(stage.level.order)+' 关',30,hero.y+22,14,ink,650);
    label(c,'已收集 '+collected+' / '+m.cards.length,329,hero.y+22,12,muted,600,'right');
    label(c,stage.name,180,hero.y+hero.h-23,24,ink,750,'center');
    const bottom=h-194;
    this.button({x:12,y:bottom,w:220,h:49},m.resumable?'继续上次挑战':stage.completed?'再次挑战':'开始捕捉',m.resumable?{type:'resume'}:{type:'start',levelId:stage.levelId},true);
    this.button({x:240,y:bottom,w:108,h:49},'新手教学',{type:'tutorial'});
    this.button({x:12,y:bottom+59,w:164,h:43},'选择关卡',{type:'levels'});
    this.button({x:184,y:bottom+59,w:164,h:43},'动物图鉴',{type:'album'});
    this.button({x:12,y:bottom+110,w:164,h:40},'每日签到',{type:'checkin'});
    this.button({x:184,y:bottom+110,w:164,h:40},'设置',{type:'settings'});
    label(c,'体力未启用 · 每日签到待开放',180,h-18,13,muted,600,'center');
  }
  private levels(m:ViewModel) {this.list(m,false);}
  private album(m:ViewModel) {this.list(m,true);}
  private list(m:ViewModel,album:boolean) {
    const c=this.ctx,h=this.frame.h,list=album?this.albumList:this.stageList;
    const completed=m.cards.filter(a=>a.completed).length,collected=m.cards.filter(a=>a.collected).length;
    const current=m.cards.findIndex(a=>a.unlocked&&!a.completed);
    const index=current<0?m.cards.length-1:current;
    this.heading(album?'动物图鉴':'选择关卡',album?collected+' / '+m.cards.length+' 已收集':undefined,
      album?undefined:completed+' / '+m.cards.length+' 已通关');
    if(!album){
      this.button({x:241,y:6,w:106,h:35},'定位当前关',{type:'locate'});
    }
    list.resize(m.cards.length,h);
    if(!album&&this.locateOnDraw){list.locate(index);this.locateOnDraw=false;}
    c.save();roundPath(c,10,list.top,339,h-12-list.top,0);c.clip();
    for(const {index:i,box,hit} of list.visible()){
      const a=m.cards[i],x=box.x,y=box.y,cx=x+box.w/2;
      const focus=!album&&index===i&&!a.completed;
      plate(c,x,y,box.w,box.h,13,album||a.unlocked?cream:'#e7eadd',focus?moss:'#c5d0ba');
      const art={x:cx-28,y:y+15,w:56,h:56};
      if(album){
        if(!this.image(a.collected?a.portrait:a.silhouette,art))this.pixelArt(a,a.level.board.cells,art,!a.collected);
      }else{
        c.save();if(!a.unlocked)c.globalAlpha=.60;this.pixelArt(a,a.level.board.cells,art);c.restore();
      }
      label(c,zeroPad(album?a.displayNumber:a.level.order),x+9,y+11,11,muted,650);
      if((album&&!a.collected)||(!album&&!a.unlocked))lock(c,x+box.w-12,y+12);
      this.shortText(a.name,cx,y+80,97,15,ink,'center');
      const state=album?(a.collected?'已收集':'未收集'):a.completed?'已通关 · 可重玩':a.unlocked?'可挑战':'未解锁';
      label(c,state,cx,y+99,11,focus?moss:muted,600,'center');
      this.target(hit,album?{type:'detail',animalId:a.animalId}:{type:'start',levelId:a.levelId});
    }
    c.restore();
    if(list.maxOffset){
      const track=h-12-list.top,thumb=Math.max(24,track*track/(track+list.maxOffset));
      plate(c,352,list.top+(track-thumb)*list.progress,3,thumb,1.5,'#a1b49a');
    }
  }
  private settings(m:ViewModel) {
    const c=this.ctx;
    this.heading('设置');
    const choices:[string,ViewAction][]=[
      ['背景音乐　'+(m.music===false?'关':'开'),{type:'music'}],
      ['游戏音效　'+(m.sound?'开':'关'),{type:'sound'}],
      ['重新体验教学',{type:'tutorial'}],
    ];
    for(const [i,[text,action]] of choices.entries())this.button({x:12,y:63+i*63,w:336,h:52},text,action);
    label(c,'进度自动保存在当前微信的本机存储中。',24,288,13,muted);
  }
  private checkin(){
    const c=this.ctx;
    this.heading('每日签到','待开放');
    plate(c,12,59,336,67,14,'#e4edda','#bccdb3');
    label(c,'微信签到将在 V0.26.2 开放',26,82,17,ink,650);
    label(c,'七日奖励预览',26,107,13,muted);
    const step=Math.min(70,(this.frame.h-165)/7);
    for(const [i,reward] of DEFAULT_CONFIG.signIn.entries()){
      const y=141+step*i;
      plate(c,12,y,336,step-6,12,cream,'#ced5c2');
      label(c,'第 '+(i+1)+' 天',24,y+(step-6)/2,14,moss,650);
      this.shortText(rewardText(reward),333,y+(step-6)/2,230,13,ink,'right');
    }
  }
  private detail(a:AnimalCard) {
    const c=this.ctx,h=this.frame.h;
    this.heading('图鉴详情','图鉴 '+zeroPad(a.displayNumber));
    const box={x:12,y:56,w:336,h:h-138};
    plate(c,box.x,box.y,box.w,box.h,24,cream,'#c7cfb6');
    const side=Math.min(288,box.h-131);
    const iy=box.y+(box.h-122-side)/2+4;
    circle(c,180,iy+side/2,side*.46,a.collected?'#e6ecd6':'#e5e8da');
    const area={x:180-side/2,y:iy,w:side,h:side};
    if(!this.image(a.collected?a.portrait:a.silhouette,area))this.pixelArt(a,a.level.board.cells,area,!a.collected);
    const ty=box.y+box.h-113;
    label(c,a.name,180,ty+10,28,ink,750,'center');
    label(c,a.category,180,ty+43,14,moss,650,'center');
    if(a.collected)this.paragraph(a.description,180,ty+72,292);
    else label(c,'通关第 '+a.level.order+' 关即可收藏',180,ty+79,15,muted,550,'center');
    this.button({x:12,y:h-64,w:336,h:49},'返回图鉴',{type:'album'});
  }
  private paragraph(value:string,x:number,y:number,width:number) {
    const c=this.ctx;c.font='500 14px sans-serif';let row='',lines:string[]=[];
    for(const ch of value){if(row&&c.measureText(row+ch).width>width){lines.push(row);row='';}row+=ch;}
    if(row)lines.push(row);
    for(const [i,s] of lines.slice(0,2).entries())this.shortText(s,x,y+i*20,width,14,muted,'center');
  }
  private battle(m:ViewModel,a:AnimalCard,now:number) {
    const c=this.ctx, r=m.runtime;
    if(!r){this.heading('关卡暂未加载');return false;}
    const remaining=r.grid.reduce((sum,color)=>sum+(color>=0?1:0),0);
    const total=a.level.board.cells.reduce((n,color)=>n+Number(color>=0),0);
    this.heading(a.name,'剩余 '+remaining+' 像素','第 '+zeroPad(a.level.order)+' 关');
    plate(c,12,47,336,4,2,'#d4ddca');
    const captured=total?Math.max(0,Math.min(1,1-remaining/total)):0;
    if(captured>0)plate(c,12,47,336*captured,4,2,moss);
    const b=battleLayout(this.frame.h,r.slots.length);
    plate(c,b.field.x,b.field.y,b.field.w,b.field.h,18,cream,'#c8cfb5');
    // Registration marks sit outside the animal; the source board remains untouched.
    for(const [x,y,sx,sy] of [[23,b.field.y+11,1,1],[337,b.field.y+11,-1,1],[23,b.field.y+b.field.h-11,1,-1],[337,b.field.y+b.field.h-11,-1,-1]])
      line(c,[[x+sx*6,y],[x,y],[x,y+sy*6]],'#c8d4b6',1);
    this.pixelArt(a,r.grid,b.board);
    const nowFlying=this.flights.filter(f=>now<f.end);
    this.flights=nowFlying;
    this.arrivals=this.arrivals.filter(f=>now<f.start+185);
    this.completions=this.completions.filter(f=>now<f.start+265);
    plate(c,12,b.slotY,336,65,15,'#deead9','#c2d3ba');
    label(c,'捕捉区',24,b.slotY+14,13,ink,700);
    label(c,r.slots.filter(Boolean).length+' / '+r.slots.length,335,b.slotY+14,12,muted,600,'right');
    const destinations=new Map<number,{x:number;y:number}>();
    r.slots.forEach((active,i)=>{
      const pos=b.slots[i];
      circle(c,pos.x,pos.y,17,'#f6f6e9','#a7bda1');
      const lanes=new Map<number,Flight>();
      for(const flight of nowFlying)if(flight.slot===i&&!lanes.has(flight.ballId))lanes.set(flight.ballId,flight);
      const main=active?.id??[...lanes.keys()].pop();
      let departing=0;
      for(const [id,lane] of lanes){
        if(id===main){destinations.set(id,pos);continue;}
        // A new selection may have already reused this slot. Keep earlier flights
        // aimed at their own color's departing ball above the slot.
        const pos2={x:pos.x+(departing%2?8:-8),y:pos.y-16-Math.min(2,departing)*2};
        departing++;destinations.set(id,pos2);
        circle(c,pos2.x,pos2.y,6,a.level.palette[lane.color],'#fff7dd');
      }
      const arrival=this.arrivals.find(f=>f.id===main);
      if(arrival&&now<arrival.start+155)return;
      if(active)ball(c,pos.x,pos.y,15,a.level.palette[active.c],active.n);
      else if(main!==undefined){
        const lane=lanes.get(main)!;ball(c,pos.x,pos.y,14,a.level.palette[lane.color],lane.remaining);
      }
    });
    plate(c,12,b.queueY,336,131,16,cream,'#c6cfb8');
    const firstTurn=a.level.order===1 && !a.completed && !r.slots.some(Boolean)
      && remaining===total;
    label(c,m.grabMode?'随手拿 · 选择任意可见球':firstTurn?'点选首排球，吸附同色像素':'候选球',24,b.queueY+14,13,m.grabMode?moss:ink,700);
    label(c,'共 '+r.queue.reduce((n,col)=>n+col.length,0)+' 颗',335,b.queueY+14,12,muted,550,'right');
    const linked=new Map<number,{x:number;y:number}>();
    for(let col=0;col<4;col++){
      const box=b.queue[col][0];plate(c,box.x+4,box.y+1,box.w-8,box.h-2,11,'#e9efdd');
      for(let row=0;row<3;row++){const item=r.queue[col]?.[row];if(item?.bond)linked.set(item.id,center(b.queue[col][row]));}
    }
    // Both ends refer to engine IDs. A one-ended ring means the partner is still deeper in its queue.
    for(const col of r.queue)for(const item of col.slice(0,3)){
      if(!item.bond||item.id>=item.bond)continue;
      const from=linked.get(item.id),to=linked.get(item.bond);
      if(!from||!to)continue;
      const path=[[from.x,from.y],[(from.x+to.x)/2,from.y],[(from.x+to.x)/2,to.y],[to.x,to.y]];
      line(c,path,'#fffbe9',6);line(c,path,'#347c78',3);
    }
    for(let col=0;col<4;col++)for(let row=0;row<3;row++){
      const item=r.queue[col]?.[row],box=b.queue[col][row],pos=center(box);
      if(!item)continue;
      if(item.bond)circle(c,pos.x,pos.y,row===0?18.8:15.5,'#fffbe9','#347c78');
      c.save();if(row>0&&!m.grabMode)c.globalAlpha=row===1?.72:.54;
      ball(c,pos.x,pos.y,row===0?15.8:12.6,a.level.palette[item.c],item.n);c.restore();
      this.target(box,{type:'pick',column:col,row});
    }
    for(const [i,tool] of tools.entries()){
      const t=b.tools[i],selected=m.grabMode&&tool==='grab';
      plate(c,t.x,t.y,t.w,t.h,12,selected?'#d6e9c4':cream,selected?moss:'#c7d0b9');
      label(c,toolNames[tool],t.x+t.w/2,t.y+16,14,ink,650,'center');
      label(c,'× '+m.inventory[tool],t.x+t.w/2,t.y+33,12,muted,600,'center');
      this.target(t,{type:'tool',tool});
    }
    for(const f of nowFlying) {
      if(f.start>now)continue;
      const target=destinations.get(f.ballId);if(!target)continue;
      const width=a.level.board.width, height=a.level.board.height;
      const fromX=b.board.x+((f.pixel%width)+.5)*b.board.w/width;
      const fromY=b.board.y+(Math.floor(f.pixel/width)+.5)*b.board.h/height;
      const t=(now-f.start)/(f.end-f.start),ease=t*t*(3-2*t);
      const fx=fromX+(target.x-fromX)*ease+Math.sin(t*Math.PI)*((f.ballId%3)-1)*12;
      const fy=fromY+(target.y-fromY)*ease-Math.sin(t*Math.PI)*18;
      c.save();c.globalAlpha=Math.max(.4,1-t*.35);plate(c,fx-3.6,fy-3.6,7.2,7.2,1.5,a.level.palette[f.color],'#fffcec');c.restore();
    }
    for(const f of this.arrivals){
      const slot=b.slots[f.slot];if(!slot)continue;
      const t=Math.min(1,Math.max(0,(now-f.start)/185));
      const origin=center(b.queue[f.column][f.row]),u=1-Math.pow(1-t,2);
      const x=origin.x+(slot.x-origin.x)*u,y=origin.y+(slot.y-origin.y)*u-12*Math.sin(t*Math.PI);
      const radius=15+2.1*Math.sin(t*Math.PI),spread=3.8*Math.sin(t*Math.PI);
      c.save();c.strokeStyle='#51604c';c.lineWidth=1.2;c.fillStyle=a.level.palette[f.color];
      c.beginPath();c.arc(x,y-spread,radius,Math.PI,2*Math.PI);c.closePath();c.fill();c.stroke();
      c.beginPath();c.arc(x,y+spread,radius,0,Math.PI);c.closePath();c.fill();c.stroke();
      label(c,String(f.capacity),x,y,14,'#17342c',750,'center');c.restore();
    }
    for(const f of this.completions){
      const slot=b.slots[f.slot];if(!slot||now<f.start)continue;
      const t=Math.min(1,(now-f.start)/265);
      c.save();c.globalAlpha=1-t;c.beginPath();c.arc(slot.x,slot.y,15+10*t,0,Math.PI*2);
      c.strokeStyle=a.level.palette[f.color];c.lineWidth=2.5*(1-t)+.5;c.stroke();
      star(c,slot.x+13+7*t,slot.y-13-5*t,4.5*(1-t),'#d8aa54');c.restore();
    }
    return nowFlying.length>0||this.arrivals.length>0||this.completions.length>0;
  }
  private result(m:ViewModel,a:AnimalCard,now:number) {
    const c=this.ctx,h=this.frame.h,won=m.screen==='win',isNew=won&&m.firstCatch;
    const title=isNew?'新动物解锁':won?'捕捉成功':'槽位已满';
    if(m.runtime)this.battle(m,a,now);
    this.targets=[]; // Only the controls in the settlement dialog accept input.
    plate(c,0,0,360,h,0,'rgba(30,54,44,.72)');
    const box={x:17,y:(h-Math.min(586,h-29))/2,w:326,h:Math.min(586,h-29)};
    plate(c,box.x,box.y+4,box.w,box.h,24,'#354e3c');
    plate(c,box.x,box.y,box.w,box.h,24,cream,'#b7c8a8');
    label(c,'第 '+zeroPad(a.level.order)+' 关',180,box.y+27,13,muted,600,'center');
    label(c,title,180,box.y+62,29,ink,750,'center');
    const size=Math.min(240,box.h-295),mid=box.y+84+size/2;
    circle(c,180,mid,size*.47,won?'#faf0d4':'#edf0e2');
    let progress=1;
    if(isNew&&this.getImage(a.portrait)){
      if(this.revealAt===null)this.revealAt=now;
      progress=Math.max(0,Math.min(1,(now-this.revealAt)/580));
    }
    const scale=isNew?1-.28*Math.pow(1-progress,3)+.055*Math.sin(progress*Math.PI*2):1;
    const side=size*scale;
    if(won){
      const area={x:180-side/2,y:mid-side/2,w:side,h:side};
      if(!this.image(a.portrait,area))this.pixelArt(a,a.level.board.cells,area);
      if(isNew)for(let i=0;i<4;i++){
        const angle=(i*1.51-.35);star(c,180+Math.cos(angle)*size*.5,mid+Math.sin(angle)*size*.39,4+2*Math.sin(progress*Math.PI),i%2?'#e7a64c':'#eab94f');
      }
    }else {
      if(this.revealAt===null)this.revealAt=now;
      progress=Math.min(1,Math.max(0,(now-this.revealAt)/270));
      const x=180-side/2+3*Math.sin(progress*4*Math.PI)*(1-progress);
      this.pixelArt(a,a.level.board.cells,{x,y:mid-side/2,w:side,h:side});
    }
    label(c,a.name,180,box.y+box.h-168,25,ink,750,'center');
    const msg=isNew?'已加入动物图鉴':won?'本关已完成':'试试先选能吸附当前颜色的球';
    label(c,msg,180,box.y+box.h-138,14,muted,550,'center');
    const by=box.y+box.h-113;
    this.button({x:33,y:by,w:294,h:46},won?(m.cards.indexOf(a)<m.cards.length-1?'下一关':'返回首页'):'再试一次',won?{type:m.cards.indexOf(a)<m.cards.length-1?'next':'home'}:{type:'retry'},true);
    this.button({x:33,y:by+55,w:294,h:41},won?'查看动物图鉴':'返回关卡选择',won?{type:'album'}:{type:'levels'});
    return progress<1;
  }
}
