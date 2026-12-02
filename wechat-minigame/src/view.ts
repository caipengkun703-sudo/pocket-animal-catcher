import { battleLayout, fitPage } from './layout';
import { backArrow, ball, circle, cream, ink, label, line, lock, moss, muted, paper, plate, roundPath, star, type Ctx } from './paint';
import type { AnimalCard, FlightEvent, HitRegion, Rect, Screen, Tool, ViewAction, ViewModel, Viewport } from './view-model';

type ImageLookup = (path: string) => CanvasImageSource | null | undefined;
type Flight = FlightEvent & { start: number; end: number };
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
  resetEffects() { this.flights=[];this.revealAt=null; }
  animate(events: readonly FlightEvent[], now:number) {
    this.flights=this.flights.filter(f=>f.end>now);
    const lanes=new Map<number,FlightEvent[]>();
    for (const e of events) {
      const group=lanes.get(e.ballId);
      if(group)group.push(e);else lanes.set(e.ballId,[e]);
    }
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
    if(this.lastScreen!==model.screen){this.revealAt=null;this.lastScreen=model.screen;}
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
  private heading(text:string,detail?:string) {
    const c=this.ctx;
    plate(c,12,5,40,38,13,cream,'#cbd4bd');
    backArrow(c,32,24);this.target({x:9,y:2,w:46,h:43},{type:'back'});
    label(c,text,63,24,22,ink,750);
    if(detail)label(c,detail,346,25,12,muted,600,'right');
  }
  private image(path:string, box:Rect) {
    const img=this.getImage(path);
    if(!img)return false;
    const dim=Math.min(box.w,box.h);
    this.ctx.drawImage(img,box.x+(box.w-dim)/2,box.y+(box.h-dim)/2,dim,dim);
    return true;
  }
  private pixelArt(card:AnimalCard, cells:readonly number[], area:Rect) {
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
      c.fillStyle=card.level.palette[color];
      c.fillRect(xs[from],ys[y],xs[x]-xs[from],ys[y+1]-ys[y]);
    }
  }
  private home(m:ViewModel) {
    const c=this.ctx,h=this.frame.h;
    const stage=(m.resumable?m.cards.find(a=>a.levelId===m.resumeLevelId):undefined)
      ?? m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
    const collected=m.cards.filter(a=>a.collected).length;
    label(c,'动物捕捉器',16,24,24,ink,800);
    const sound={x:285,y:7,w:61,h:34};plate(c,sound.x,sound.y,sound.w,sound.h,15,cream,'#cbd4bd');
    label(c,m.sound?'声音 开':'声音 关',315,24,12,ink,650,'center');this.target(sound,{type:'sound'});
    const hero={x:12,y:57,w:336,h:h-241};
    plate(c,hero.x,hero.y,hero.w,hero.h,25,'#dce9ce','#abc2a7');
    c.save();roundPath(c,hero.x,hero.y,hero.w,hero.h,25);c.clip();
    const middle=hero.y+hero.h*.51;
    circle(c,194,middle,Math.min(127,hero.h*.33),'#f6ecc7');
    circle(c,hero.x-53,hero.y+hero.h+48,145,'#c8dfba');
    circle(c,hero.x+hero.w+29,hero.y+hero.h+45,141,'#bed8b1');
    star(c,71,middle-31,6,'#93ad77');star(c,293,middle+8,5,'#91aa75');
    const sz=Math.min(275,hero.h*.73);
    const art={x:180-sz/2,y:middle-sz/2,w:sz,h:sz};
    if(!this.image(stage.portrait,art))this.pixelArt(stage,stage.level.board.cells,art);
    c.restore();
    label(c,'第 '+zeroPad(stage.level.order)+' 关',32,hero.y+25,13,muted,650);
    label(c,stage.name,180,hero.y+hero.h-26,24,ink,750,'center');
    const bottom=h-164;
    this.button({x:12,y:bottom,w:336,h:54},m.resumable?'继续上次挑战':stage.completed?'再次挑战':'开始捕捉',m.resumable?{type:'resume'}:{type:'start',levelId:stage.levelId},true);
    this.button({x:12,y:bottom+66,w:162,h:48},'选择关卡',{type:'levels'});
    this.button({x:186,y:bottom+66,w:162,h:48},'动物图鉴',{type:'album'});
    label(c,'已收集 '+collected+' / '+m.cards.length,180,h-19,13,muted,600,'center');
  }
  private levels(m:ViewModel) {
    const c=this.ctx,h=this.frame.h;
    this.heading('选择关卡',m.cards.filter(a=>a.completed).length+' / '+m.cards.length+' 已通关');
    const y=60, gap=12, cardH=Math.min(139,(h-y-32-gap*2)/3);
    m.cards.forEach((a,i)=>{
      const box={x:12,y:y+i*(cardH+gap),w:336,h:cardH};
      plate(c,box.x,box.y,box.w,box.h,19,a.unlocked?cream:'#eaeadd','#c8cfba');
      const pic=Math.min(96,cardH-24);
      plate(c,25,box.y+(cardH-pic)/2,pic,pic,14,a.unlocked?'#e4edd8':'#dfe4d6');
      c.save();if(!a.unlocked)c.globalAlpha=.65;
      this.pixelArt(a,a.level.board.cells,{x:31,y:box.y+(cardH-pic)/2+6,w:pic-12,h:pic-12});c.restore();
      const left=40+pic;
      label(c,'第 '+zeroPad(a.level.order)+' 关',left,box.y+cardH*.29,13,muted,600);
      label(c,a.name,left,box.y+cardH*.52,23,a.unlocked?ink:muted,750);
      label(c,a.completed?'已通关 · 可重玩':a.unlocked?'可挑战':'通关上一关后开放',left,box.y+cardH*.77,13,muted,500);
      if(a.unlocked)line(c,[[318,box.y+cardH/2-4],[323,box.y+cardH/2],[318,box.y+cardH/2+4]],moss);
      else lock(c,319,box.y+cardH/2);
      this.target(box,{type:'start',levelId:a.levelId});
    });
  }
  private album(m:ViewModel) {
    const c=this.ctx,h=this.frame.h;
    this.heading('动物图鉴',m.cards.filter(a=>a.collected).length+' / '+m.cards.length+' 已收集');
    const rowH=Math.min(136,(h-87)/3-11);
    m.cards.forEach((a,i)=>{
      const box={x:12,y:61+i*(rowH+12),w:336,h:rowH};
      plate(c,box.x,box.y,box.w,box.h,18,cream,'#c5cfb9');
      const w=rowH-10;
      plate(c,17,box.y+5,w,w,15,a.collected?'#e1ecd3':'#e8e9dc');
      this.image(a.collected?a.portrait:a.silhouette,{x:17,y:box.y+5,w,h:w});
      const x=w+34;
      label(c,'图鉴 '+zeroPad(a.displayNumber),x,box.y+rowH*.31,13,muted,600);
      label(c,a.name,x,box.y+rowH*.53,24,ink,750);
      label(c,a.collected?a.category:'通关第 '+a.level.order+' 关解锁',x,box.y+rowH*.78,13,muted,550);
      if(!a.collected)lock(c,319,box.y+rowH/2);
      this.target(box,{type:'detail',animalId:a.animalId});
    });
  }
  private detail(a:AnimalCard) {
    const c=this.ctx,h=this.frame.h;
    this.heading('图鉴详情','图鉴 '+zeroPad(a.displayNumber));
    const box={x:12,y:56,w:336,h:h-138};
    plate(c,box.x,box.y,box.w,box.h,24,cream,'#c7cfb6');
    const side=Math.min(288,box.h-131);
    const iy=box.y+(box.h-122-side)/2+4;
    circle(c,180,iy+side/2,side*.46,a.collected?'#e6ecd6':'#e5e8da');
    this.image(a.collected?a.portrait:a.silhouette,{x:180-side/2,y:iy,w:side,h:side});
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
    this.heading(a.name,'剩余 '+remaining+' 像素');
    const b=battleLayout(this.frame.h,r.slots.length);
    plate(c,b.field.x,b.field.y,b.field.w,b.field.h,18,cream,'#c8cfb5');
    // Registration marks sit outside the animal; the source board remains untouched.
    for(const [x,y,sx,sy] of [[23,b.field.y+11,1,1],[337,b.field.y+11,-1,1],[23,b.field.y+b.field.h-11,1,-1],[337,b.field.y+b.field.h-11,-1,-1]])
      line(c,[[x+sx*6,y],[x,y],[x,y+sy*6]],'#c8d4b6',1);
    this.pixelArt(a,r.grid,b.board);
    const nowFlying=this.flights.filter(f=>now<f.end);
    this.flights=nowFlying;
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
      if(active)ball(c,pos.x,pos.y,15,a.level.palette[active.c],active.n);
      else if(main!==undefined){
        const lane=lanes.get(main)!;ball(c,pos.x,pos.y,14,a.level.palette[lane.color],lane.remaining);
      }
    });
    plate(c,12,b.queueY,336,131,16,cream,'#c6cfb8');
    const firstTurn=a.level.order===1 && !a.completed && !r.slots.some(Boolean)
      && remaining===a.level.board.cells.reduce((n,color)=>n+Number(color>=0),0);
    label(c,m.grabMode?'随手拿 · 选择任意可见球':firstTurn?'点选首排球，吸附同色像素':'候选球',24,b.queueY+14,13,m.grabMode?moss:ink,700);
    label(c,'共 '+r.queue.reduce((n,col)=>n+col.length,0)+' 颗',335,b.queueY+14,12,muted,550,'right');
    for(let col=0;col<4;col++)for(let row=0;row<3;row++){
      const item=r.queue[col]?.[row],box=b.queue[col][row],pos=center(box);
      if(!row)plate(c,box.x+4,box.y+1,box.w-8,box.h-2,11,'#e9efdd');
      if(!item)continue;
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
    return nowFlying.length>0;
  }
  private result(m:ViewModel,a:AnimalCard,now:number) {
    const c=this.ctx,h=this.frame.h,won=m.screen==='win',isNew=won&&m.firstCatch;
    const title=isNew?'新动物解锁':won?'捕捉成功':'槽位已满';
    this.heading(won?'通关结算':'本次挑战','第 '+zeroPad(a.level.order)+' 关');
    const box={x:12,y:57,w:336,h:h-189};
    plate(c,box.x,box.y,box.w,box.h,22,won?'#f5e9c9':'#e8e8d9','#c9cfb5');
    label(c,title,180,box.y+33,25,ink,750,'center');
    const size=Math.min(254,box.h-143),mid=box.y+(box.h-9)/2;
    circle(c,180,mid,size*.46,won?'#fff6db':'#f4f4e9');
    let progress=1;
    if(isNew&&this.getImage(a.portrait)){
      if(this.revealAt===null)this.revealAt=now;
      progress=Math.max(0,Math.min(1,(now-this.revealAt)/580));
    }
    const scale=isNew?1-.28*Math.pow(1-progress,3)+.055*Math.sin(progress*Math.PI*2):1;
    const side=size*scale;
    if(won){
      this.image(a.portrait,{x:180-side/2,y:mid-side/2,w:side,h:side});
      if(isNew)for(let i=0;i<4;i++){
        const angle=(i*1.51-.35);star(c,180+Math.cos(angle)*size*.5,mid+Math.sin(angle)*size*.39,4+2*Math.sin(progress*Math.PI),i%2?'#e7a64c':'#eab94f');
      }
    }else this.pixelArt(a,a.level.board.cells,{x:180-side/2,y:mid-side/2,w:side,h:side});
    label(c,a.name,180,box.y+box.h-61,25,ink,750,'center');
    const msg=isNew?'已加入动物图鉴':won?'本关已完成':'试试先选能吸附当前颜色的球';
    label(c,msg,180,box.y+box.h-28,14,muted,550,'center');
    this.button({x:12,y:h-117,w:336,h:50},won?(m.cards.indexOf(a)<m.cards.length-1?'下一关':'返回首页'):'再试一次',won?{type:m.cards.indexOf(a)<m.cards.length-1?'next':'home'}:{type:'retry'},true);
    if(won)this.button({x:12,y:h-56,w:336,h:44},'查看动物图鉴',{type:'album'});
    else this.button({x:12,y:h-56,w:336,h:44},'返回关卡选择',{type:'levels'});
    return isNew&&progress<1;
  }
}
