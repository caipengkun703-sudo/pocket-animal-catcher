import {LESSONS,createLesson} from '../../game/tutorial-model.mjs';
import type {CaptureEvent} from '../../packages/runtime-rescue/index.mjs';
import type {SoundEvent} from './audio';
import type {Rect,Viewport} from './view-model';
import {fitPage} from './layout';
import {ball,circle,cream,ink,label,line,moss,muted,paper,plate,type Ctx} from './paint';

interface Hooks{
  progress():{completed:string[];skipped:boolean};
  complete(id:string):void;
  skip():void;
  close():void;
  sound?(event:SoundEvent):void;
}
interface Target extends Rect{action:string}
interface Flight extends CaptureEvent {start:number;end:number}

export class WechatTutorial {
  private scene:ReturnType<typeof createLesson>|null=null;
  private flights:Flight[]=[];
  private targets:Target[]=[];
  private frame=fitPage({width:360,height:640,top:0,bottom:0,left:0,right:0});
  private notice='';
  constructor(private readonly ctx:Ctx,private readonly hooks:Hooks){}

  open(mode:'resume'|'picker'='resume'){
    this.notice='';
    if(mode==='picker'){this.picker();return;}
    const complete=this.hooks.progress().completed;
    this.start((LESSONS.find(l=>!complete.includes(l.id))??LESSONS[0]).id);
  }
  private start(id:string){this.clearEffects();this.scene=createLesson(id);}
  private picker(){this.clearEffects();this.scene=null;}
  clearEffects(){this.flights=[];this.targets=[];}
  hit(x:number,y:number):string|null{
    const {scale,x:left,y:top}=this.frame, px=(x-left)/scale,py=(y-top)/scale;
    return this.targets.find(t=>px>=t.x&&px<t.x+t.w&&py>=t.y&&py<t.y+t.h)?.action??null;
  }
  handle(action:string,now:number){
    if(!this.targets.some(t=>t.action===action))return;
    if(action==='skip'||action==='close'){
      if(action==='skip')this.hooks.skip();
      this.picker();this.hooks.close();return;
    }
    if(action==='picker'){this.picker();return;}
    if(action.startsWith('start:')){this.start(action.slice(6));return;}
    const scene=this.scene;
    if(!scene)return;
    if(action==='next'&&scene.outcome==='win'){
      if(scene.level.order<LESSONS.length)this.start(LESSONS[scene.level.order].id);
      else if(this.hooks.progress().completed.length===LESSONS.length){this.picker();this.hooks.close();}
      else this.picker();
      return;
    }
    if(action==='retry'){if(scene.retry())this.clearEffects();return;}
    if(action==='rescue'){if(scene.rescue())this.hooks.sound?.('tool');return;}
    if(action==='grab'){if(scene.armGrab())this.hooks.sound?.('tool');return;}
    if(!action.startsWith('pick:'))return;
    const [,col,row]=action.split(':');
    const turn=scene.select(Number(col),Number(row));
    if(!turn)return;
    const lanes=new Map<number,CaptureEvent[]>();
    for(const event of turn.events){
      const lane=lanes.get(event.ballId);
      if(lane)lane.push(event);else lanes.set(event.ballId,[event]);
    }
    const incoming:Flight[]=[];
    for(let n=0;n<3;n++)for(const events of lanes.values()){
      const count=Math.min(3,events.length);
      if(n>=count)continue;
      const event=events[count===1?0:Math.round(n*(events.length-1)/(count-1))];
      const start=now+n*42;incoming.push({...event,start,end:start+315});
    }
    this.flights=[...this.flights.filter(f=>f.end>now),...incoming].slice(-24);
    this.hooks.sound?.(turn.outcome==='win'?'win':turn.outcome==='lose'?'lose':turn.events.length?'capture':'tap');
    if(turn.outcome==='win'){
      try{this.hooks.complete(scene.level.id);}catch{this.notice='教学进度未能保存';}
    }
  }

  private button(text:string,action:string,x:number,y:number,w:number,h:number,primary=false){
    plate(this.ctx,x,y,w,h,11,primary?moss:cream,primary?moss:'#bacab7');
    label(this.ctx,text,x+w/2,y+h/2,15,primary?'#fffdf2':ink,650,'center');
    this.targets.push({action,x,y,w,h});
  }
  private hint(text:string){
    const c=this.ctx,lines:string[]=[];let current='';
    c.font='600 16px sans-serif';
    for(const character of text){
      if(current&&c.measureText(current+character).width>292){lines.push(current);current='';}
      current+=character;
    }
    if(current)lines.push(current);
    plate(c,14,61,332,62,14,'#e4edda');
    const firstY=92-(lines.length-1)*10;
    lines.forEach((value,i)=>label(c,value,28,firstY+i*20,16,ink,600));
  }
  draw(viewport:Viewport,now:number):boolean{
    const c=this.ctx;
    this.targets=[];this.frame=fitPage(viewport);
    const {x,y,scale,h}=this.frame;
    c.fillStyle=paper;c.fillRect(0,0,viewport.width,viewport.height);
    c.save();c.translate(x,y);c.scale(scale,scale);
    const scene=this.scene;
    if(!scene){
      const done=this.hooks.progress().completed;
      label(c,'互动教学',15,30,25,ink,750);
      label(c,done.length+' / 5 已完成',344,30,14,muted,600,'right');
      const height=Math.min(84,(h-141)/5);
      LESSONS.forEach((item,i)=>{
        const top=72+i*height;
        plate(c,14,top,332,height-8,13,cream,'#c5d0bc');
        label(c,item.id,28,top+(height-8)/2,14,moss,700);
        label(c,item.name,81,top+(height-8)/2,18,ink,650);
        label(c,done.includes(item.id)?'重玩':'开始',329,top+(height-8)/2,14,muted,600,'right');
        this.targets.push({action:'start:'+item.id,x:14,y:top,w:332,h:height-8});
      });
      this.button('返回游戏','close',14,h-58,332,45);c.restore();return false;
    }
    label(c,scene.level.name,15,26,23,ink,750);
    label(c,'第 '+scene.level.order+' / 5 课',16,47,12,muted);
    this.button('跳过教学','skip',253,8,93,40);
    this.hint(this.notice||scene.hint());
    this.flights=this.flights.filter(f=>f.end>now);
    const rescued=scene.rescued;
    const slotY=h-(rescued?221:179), rescueY=h-171;
    const boardBottom=slotY-44, boardTop=131;
    plate(c,14,boardTop,332,boardBottom-boardTop,15,cream,'#c6d0bd');
    const grid=scene.state.grid,size=scene.level.board.width;
    const cell=Math.floor(Math.min(294,boardBottom-boardTop-12)/size), bx=(360-cell*size)/2,by=boardTop+(boardBottom-boardTop-cell*size)/2;
    const ratio=viewport.pixelRatio||c.canvas?.width/viewport.width||1;
    const snap=(n:number,origin:number)=>(Math.round((origin+n*scale)*ratio)/ratio-origin)/scale;
    for(let i=0;i<grid.length;i++)if(grid[i]>=0){
      const gx=bx+i%size*cell,gy=by+Math.floor(i/size)*cell;
      const left=snap(gx,x),top=snap(gy,y);
      c.fillStyle=scene.level.palette[grid[i]];
      c.fillRect(left,top,snap(gx+cell,x)-left,snap(gy+cell,y)-top);
    }
    const slotX=(zone:string,index:number)=>zone==='normal'?88+index*53:89+index*55;
    const drawSlots=(zone:'normal'|'rescue',sy:number)=>{
      const balls=zone==='normal'?scene.state.slots:scene.state.rescueSlots;
      plate(c,14,sy-23,332,46,12,zone==='normal'?'#deead8':'#f1e3ce');
      label(c,zone==='normal'?'捕捉区':'救援区',25,sy,13,ink,650);
      for(let index=0;index<balls.length;index++){
        const sx=slotX(zone,index), item=balls[index];
        circle(c,sx,sy,17,cream,'#b3c5b0');
        const pending=this.flights.find(e=>e.zone===zone&&e.slot===index);
        if(item)ball(c,sx,sy,15,scene.level.palette[item.c],item.n);
        else if(pending)ball(c,sx,sy,15,scene.level.palette[pending.color],pending.remaining);
      }
    };
    drawSlots('normal',slotY);if(rescued)drawSlots('rescue',rescueY);
    const firstY=h-114;
    const positions=new Map<number,{x:number;y:number}>();
    scene.state.queue.forEach((q,col)=>q.slice(0,2).forEach((b,row)=>positions.set(b.id,{x:54+col*84,y:firstY+row*39})));
    scene.state.queue.forEach(q=>q.slice(0,2).forEach(b=>{
      const mate=b.bond&&positions.get(b.bond),at=positions.get(b.id)!;
      if(mate&&b.id<b.bond!)line(c,[[at.x,at.y],[mate.x,mate.y]],'#6a54a5',4);
    }));
    scene.state.queue.forEach((q,col)=>q.slice(0,2).forEach((b,row)=>{
      const at=positions.get(b.id)!, allowed=scene.allowed(col,row);
      c.save();if(!allowed)c.globalAlpha=.42;
      if(allowed)circle(c,at.x,at.y,20,cream,moss);
      ball(c,at.x,at.y,16,scene.level.palette[b.c],b.n);c.restore();
      if(allowed)this.targets.push({action:'pick:'+col+':'+row,x:at.x-34,y:at.y-19,w:68,h:38});
    }));
    for(const flight of this.flights){
      if(now<flight.start)continue;
      const t=(now-flight.start)/(flight.end-flight.start), sx=bx+(flight.pixel%size+.5)*cell,sy=by+(Math.floor(flight.pixel/size)+.5)*cell;
      const dx=slotX(flight.zone,flight.slot),dy=flight.zone==='normal'?slotY:rescueY;
      const px=sx+(dx-sx)*t, py=sy+(dy-sy)*t-18*Math.sin(Math.PI*t), side=8-4*t;
      c.fillStyle=scene.level.palette[flight.color];c.fillRect(px-side/2,py-side/2,side,side);
    }
    if(scene.outcome==='win'){
      this.button('课程目录','picker',14,h-53,108,43);
      this.button(scene.level.id!=='T05'?'下一课':this.hooks.progress().completed.length===LESSONS.length?'完成教学':'返回课程目录','next',132,h-53,214,43,true);
    }else if(scene.outcome==='lose'){
      this.button(scene.level.id==='T03'?'再试一次':'练习救援',scene.level.id==='T03'?'retry':'rescue',14,h-53,332,43,true);
    }else if(rescued&&!scene.grab&&!scene.usedGrab){
      this.button('练习随手拿','grab',14,h-53,332,43,true);
    }
    c.restore();return this.flights.length>0;
  }
}
