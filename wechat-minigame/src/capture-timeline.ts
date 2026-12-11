import {timing} from './rc2-theme';
import type {Ball} from '../../packages/core/index.js';
import type {FlightEvent, Rect} from './view-model';

export const MOTION = {land:timing.enter, fly:timing.pixel, shell:timing.open, depart:timing.exit, shift:timing.advance, pulse:timing.complete, pool:12, perBall:2} as const;
export const RESCUE_RING_FADE_MS = 180;
export type CaptureCue = 'land'|'open'|'capture'|'hit'|'close'|'full';
type Zone = 'normal'|'rescue';
type Event = FlightEvent & {zone?:Zone};
type State = {grid:number[];slots:(Ball|null)[];rescueSlots?:(Ball|null)[];queue:Ball[][]};
type Origin = {column:number;row:number};
type Point = {x:number;y:number};
type Lane = {id:number;color:number;zone:Zone;slot:number;capacity:number;start:number;land:number;
  origin?:Origin;depart:number;lastHit:number;netHit?:number;bursts:{from:number;until:number}[]};
type Flight = {event:Event;lane:Lane;start:number;end:number};
type BallVisual = {id:number;color:number;remaining:number;open:number;scale:number;alpha:number;visible:boolean;dy:number;impact:number};
type FlyingBall = {id:number;color:number;capacity:number;zone:Zone;slot:number;origin:Origin;t:number};
type Airborne = {pixel:number;color:number;ballId:number;slot:number;zone:Zone;t:number};
export type MotionGeometry = {board:Rect;width:number;height:number;queue:Rect[][];slots:Point[];rescueSlots?:Point[];ballRadius:number};
type BallPainter = (ctx:CanvasRenderingContext2D,x:number,y:number,r:number,color:string,n:number,opts?:{open?:number;impact?:number})=>void;

const clip=(x:number)=>Math.max(0,Math.min(1,x));
const center=(r:Rect)=>({x:r.x+r.w/2,y:r.y+r.h/2});
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;

// Sample CSS cubic-bezier using a precomputed table. Canvas has no timing-function API.
function easing(x1:number,y1:number,x2:number,y2:number) {
  const cubic=(t:number,a:number,b:number)=>3*(1-t)*(1-t)*t*a+3*(1-t)*t*t*b+t*t*t;
  const points=Array.from({length:129},(_,i)=>{
    let lo=0,hi=1;
    for(let j=0;j<16;j++){const t=(lo+hi)/2;if(cubic(t,x1,x2)<i/128)lo=t;else hi=t;}
    return cubic((lo+hi)/2,y1,y2);
  });
  points[0]=0;points[128]=1;
  return (input:number)=>{const k=clip(input)*128,i=Math.floor(k);return lerp(points[i],points[Math.min(i+1,128)],k-i);};
}
const flightEase=easing(.4,.05,.7,1), exitEase=easing(0,0,.58,1), shellEase=easing(.25,.1,.25,1);

export interface MotionFrame {
  grid:number[];remaining:number;engineRemaining:number;slots:(BallVisual|null)[];rescueSlots:(BallVisual|null)[];
  rescueRings:number[];rescueRingAnimating:boolean;rescueSpread:number;rescueLayoutAnimating:boolean;
  flights:Airborne[];arrivals:FlyingBall[];active:boolean;queueOffset:(column:number,row:number)=>number;
}

export class CaptureTimeline {
  private lanes=new Map<number,Lane>();
  private flights:Flight[]=[];
  private workers:Flight[][]=Array.from({length:MOTION.pool},()=>[]);
  private cues:{time:number;kind:CaptureCue;ball?:number}[]=[];
  private bumps=new Map<number,{row:number;at:number}>();
  private tail=-Infinity;
  // Each entry is the time when the existing shell finishes departing.
  // These decorative effects schedule redraws independently of the gameplay tail.
  private rescueDepartures=new Map<number,number>();
  private lastRingEnd=-Infinity;
  private rowProgress=0;
  private lastRowFrame=-Infinity;
  // Each visible particle borrows one of twelve records; queued events have no canvas objects.
  private pool:Airborne[]=Array.from({length:MOTION.pool},()=>({pixel:0,color:0,ballId:0,slot:0,zone:'normal',t:0}));
  private visible:Airborne[]=[];
  // Engine turns replace the grid. Between particle launches its on-screen colors are identical.
  private engineGrid: number[]|null=null;
  private engineRemaining=0;
  private projection: {grid:number[];from:number;until:number}|null=null;
  constructor(private sound:(cue:CaptureCue,lastCompletion?:boolean)=>void=()=>{}) {}
  reset(keepRescueDecoration=false){
    if(keepRescueDecoration){
      // Another legal net can start while an earlier net's rescue shell
      // is still retiring. Its final frames belong to the existing ring.
      for(const [id,lane] of this.lanes)if(lane.netHit===undefined)this.lanes.delete(id);
    }else this.lanes.clear();
    this.flights.length=0;this.bumps.clear();this.cues.length=0;
    this.workers.forEach(w=>{w.length=0;});this.visible.length=0;this.tail=-Infinity;
    this.engineGrid=null;this.projection=null;
    if(!keepRescueDecoration){
      this.rescueDepartures.clear();this.lastRingEnd=-Infinity;
      this.rowProgress=0;this.lastRowFrame=-Infinity;
    }
  }
  active(now:number){return now<this.tail;}
  freeNormalSlots(state:State,now:number){
    const occupied=new Set<number>();
    state.slots.forEach((ball,i)=>{if(ball&&!this.lanes.has(ball.id))occupied.add(i);});
    for(const lane of this.lanes.values()){
      if(lane.zone==='normal' && lane.slot<state.slots.length && now<lane.depart)occupied.add(lane.slot);
    }
    return state.slots.length-occupied.size;
  }
  private announce(now:number){
    const later:typeof this.cues=[],played=new Set<CaptureCue>();
    const lastFull=this.cues.reduce((last,q)=>q.kind==='full'?Math.max(last,q.time):last,-Infinity);
    for(const cue of this.cues){
      if(cue.time>now)later.push(cue);
      else if(now-cue.time<125&&!played.has(cue.kind)){played.add(cue.kind);this.sound(cue.kind,cue.kind==='full'&&lastFull<=now);}
    }
    this.cues=later;
  }
  private advance(now:number){
    this.announce(now);
    this.flights=this.flights.filter(f=>{
      if(f.end>now)return true;
      f.lane.capacity=Math.min(f.lane.capacity,f.event.remaining);f.lane.lastHit=Math.max(f.lane.lastHit,f.end);
      return false;
    });
    for(const [id,lane] of this.lanes)if(lane.depart<=now)this.lanes.delete(id);
    for(const [col,bump] of this.bumps)if(bump.at+MOTION.shift<=now)this.bumps.delete(col);
  }
  private adopt(ball:Ball,slot:number,zone:Zone){
    const lane:Lane={id:ball.id,color:ball.c,zone,slot,capacity:ball.n,start:-Infinity,land:-Infinity,
      depart:Infinity,lastHit:-Infinity,bursts:[]};
    this.lanes.set(ball.id,lane);return lane;
  }
  private syncExisting(before:State){
    const stable=new Set([...before.slots,...(before.rescueSlots??[])].flatMap(b=>b?[b.id]:[]));
    for(const [id,lane] of this.lanes){
      if(!stable.has(id)&&lane.depart===Infinity&&!this.flights.some(f=>f.lane===lane))this.lanes.delete(id);
    }
    for(const zone of ['normal','rescue'] as const){
      const list=zone==='normal'?before.slots:before.rescueSlots??[];
      list.forEach((b,i)=>{
        if(!b)return;
        const lane=this.lanes.get(b.id);
        if(!lane)this.adopt(b,i,zone);
        else if(lane.zone!==zone){lane.zone=zone;lane.slot=i;}
      });
    }
  }
  pick(before:State,after:State,events:readonly Event[],now:number){
    this.advance(now);this.syncExisting(before);
    const queued=new Set(after.queue.flat().map(b=>b.id));
    const arrivals:{ball:Ball;column:number;row:number}[]=[];
    before.queue.forEach((col,column)=>col.slice(0,3).forEach((ball,row)=>{
      if(!queued.has(ball.id))arrivals.push({ball,column,row});
    }));
    const count=Math.max(before.slots.length,after.slots.length);
    const freeAt=Array<number>(count).fill(now);
    for(const actor of this.lanes.values()){
      if(actor.zone==='normal'&&actor.slot<count)freeAt[actor.slot]=Math.max(freeAt[actor.slot],actor.depart);
    }
    // A newly freed logical slot can still contain a departing shell. Choose
    // another visual slot, retaining both members of a bound pick in one landing.
    const available=freeAt.map((time,slot)=>({time,slot})).sort((a,b)=>a.time-b.time||a.slot-b.slot);
    if(available.filter(slot=>slot.time<=now).length<arrivals.length)return false;
    const groupStart=now;
    arrivals.forEach(({ball,column,row},index)=>{
      const target=available[index];
      if(!target||!Number.isFinite(groupStart))throw Error('已确认选取缺少呈现槽位');
      const lane=this.adopt(ball,target.slot,'normal');lane.start=groupStart;lane.land=groupStart+MOTION.land;
      lane.origin={column,row};this.cues.push({time:lane.land,kind:'land'});
      this.tail=Math.max(this.tail,lane.land,now+MOTION.shift);this.bumps.set(column,{row,at:now});
    });
    this.schedule(events,now);
    return true;
  }
  enqueue(events:readonly Event[],now:number,notBefore=now){
    this.advance(now);
    this.schedule(events,Math.max(now,notBefore));
  }

  private retireRescueRing(slot:number,depart:number){
    this.rescueDepartures.set(slot,depart);
    this.lastRingEnd=Math.max(this.lastRingEnd,depart+RESCUE_RING_FADE_MS);
    this.rowProgress=1;
  }

  // The net can spend a rescue ball's remaining capacity directly, without
  // generating an absorption event for it. Use the committed snapshots here.
  netRescue(before:State,after:State,events:readonly Event[],resolvedAt:number){
    before.rescueSlots?.forEach((ball,slot)=>{
      if(!ball || after.rescueSlots?.[slot] || events.some(e=>e.ballId===ball.id&&e.remaining===0))return;
      const lane=this.adopt(ball,slot,'rescue');
      lane.netHit=resolvedAt;
      lane.depart=resolvedAt+MOTION.pulse+MOTION.depart;
      this.retireRescueRing(slot,lane.depart);
    });
  }

  private rescueDecoration(balls:(BallVisual|null)[],now:number){
    let rescueRingAnimating=false;
    const rescueRings=balls.map((ball,slot)=>{
      if(ball)return 1;
      const depart=this.rescueDepartures.get(slot);
      if(depart===undefined)return 0;
      const t=clip((now-depart)/RESCUE_RING_FADE_MS);
      if(t>=1){this.rescueDepartures.delete(slot);return 0;}
      rescueRingAnimating=true;
      return 1-t*t*(3-2*t);
    });
    const visible=rescueRings.some(amount=>amount>0);
    if(visible)this.rowProgress=1;
    else if(this.rowProgress>0){
      // Wait for in-flight balls and pixels before moving ordinary slot anchors.
      // A new pick during recentering freezes the current anchors for that turn.
      const start=Math.max(this.lastRowFrame,this.lastRingEnd,this.tail);
      this.rowProgress=Math.max(0,this.rowProgress-Math.max(0,now-start)/RESCUE_RING_FADE_MS);
    }
    this.lastRowFrame=now;
    const p=this.rowProgress;
    return {rescueRings,rescueRingAnimating,rescueSpread:p*p*(3-2*p),rescueLayoutAnimating:!visible&&p>0};
  }

  private reserve(at:number,event:Event,lane:Lane):Flight{
    // Search each of the twelve workers for a contiguous hole. A long lane's
    // future scheduled bursts must not block other balls that can fly now.
    let earliest=Infinity,chosen=this.workers[0];
    for(const worker of this.workers){
      let candidate=at;
      for(const booked of worker){
        if(booked.end<=candidate)continue;
        if(candidate+MOTION.fly<=booked.start)break;
        candidate=booked.end;
      }
      if(candidate<earliest){earliest=candidate;chosen=worker;}
      if(earliest===at)break;
    }
    const f={event,lane,start:earliest,end:earliest+MOTION.fly};
    chosen.push(f);chosen.sort((a,b)=>a.start-b.start);this.flights.push(f);
    return f;
  }
  private schedule(events:readonly Event[],now:number){
    if(!events.length)return;
    this.projection=null;
    this.workers=this.workers.map(group=>group.filter(f=>f.end>now));
    const groups=new Map<number,Event[]>();
    for(const e of events){
      const lane=groups.get(e.ballId);if(lane)lane.push(e);else groups.set(e.ballId,[e]);
    }
    const rounds=[...groups].map(([id,list])=>{
      let lane=this.lanes.get(id);
      if(!lane)lane=this.adopt({id,c:list[0].color,n:list[0].remaining+1},list[0].slot,list[0].zone??'normal');
      const zone=list[0].zone??'normal';
      if(lane.zone!==zone){lane.zone=zone;lane.slot=list[0].slot;}
      const previous=this.flights.filter(f=>f.lane===lane);
      const start=Math.max(now,lane.land+(lane.origin?MOTION.shell:0),...previous.map(f=>f.end));
      // A new burst may append to an existing stream before its closing cue.
      if(previous.length)this.cues=this.cues.filter(c=>!(c.kind==='close'&&c.ball===id&&c.time===start));
      const openAt=lane.origin?Math.max(now,start-MOTION.shell):start;
      this.cues.push({time:openAt,kind:'open'});
      return {lane,list,next:0,start,first:openAt,end:start};
    });
    while(rounds.some(r=>r.next<r.list.length)){
      for(const r of rounds){
        if(r.next>=r.list.length)continue;
        for(let n=0;n<MOTION.perBall&&r.next<r.list.length;n++){
          const f=this.reserve(r.start,r.list[r.next++],r.lane);
          r.end=Math.max(r.end,f.end);
          this.cues.push({time:f.start,kind:'capture'},{time:f.end,kind:'hit'});
        }
        r.start=r.end;
      }
    }
    for(const r of rounds){
      const last=r.lane.bursts[r.lane.bursts.length-1];
      if(last&&r.first<=last.until)last.until=r.end;
      else r.lane.bursts.push({from:r.first,until:r.end});
      if(r.list[r.list.length-1].remaining===0){
        r.lane.depart=r.end+MOTION.pulse+MOTION.depart;this.cues.push({time:r.end,kind:'full'});
        if(r.lane.zone==='rescue')this.retireRescueRing(r.lane.slot,r.lane.depart);
      }
      this.cues.push({time:r.end,kind:'close',ball:r.lane.id});
      this.tail=Math.max(this.tail,Number.isFinite(r.lane.depart)?r.lane.depart:r.end+MOTION.shell);
    }
  }
  frame(state:State,now:number,immutable=false):MotionFrame{
    this.advance(now);
    const visual=(b:Ball):BallVisual=>({id:b.id,color:b.c,remaining:b.n,visible:true,open:0,scale:1,alpha:1,dy:0,impact:0});
    // Elastic sixth slots may retire in the engine before their last visible particle lands.
    const count=(zone:Zone,n:number)=>Math.max(n,...[...this.lanes.values()].filter(l=>l.zone===zone).map(l=>l.slot+1));
    const slots=Array<BallVisual|null>(count('normal',state.slots.length)).fill(null);
    const rescueSlots=Array<BallVisual|null>(count('rescue',state.rescueSlots?.length??0)).fill(null);
    for(const [list,out] of [[state.slots,slots],[state.rescueSlots??[],rescueSlots]] as const){
      list.forEach((b,i)=>{if(b&&!this.lanes.has(b.id))out[i]=visual(b);});
    }
    const arrivals:FlyingBall[]=[];
    if(!immutable||state.grid!==this.engineGrid){
      this.engineGrid=state.grid;this.projection=null;
      this.engineRemaining=state.grid.reduce((n,color)=>n+Number(color>=0),0);
    }
    const remaining=this.engineRemaining+this.flights.length;
    const previous=this.projection;
    const reusable=previous && now>=previous.from && now<previous.until;
    let cells=reusable?previous.grid:state.grid,nextLaunch=Infinity;
    this.visible.length=0;
    for(const f of this.flights){
      if(f.start>now){
        if(!reusable){
          if(cells===state.grid)cells=state.grid.slice();
          cells[f.event.pixel]=f.event.color;nextLaunch=Math.min(nextLaunch,f.start);
        }
        continue;
      }
      const p=this.pool[this.visible.length];
      p.pixel=f.event.pixel;p.color=f.event.color;p.ballId=f.lane.id;p.zone=f.lane.zone;
      p.slot=f.lane.slot;p.t=clip((now-f.start)/MOTION.fly);this.visible.push(p);
    }
    if(!reusable)this.projection={grid:cells,from:now,until:nextLaunch};
    for(const lane of this.lanes.values()){
      if(now<lane.start)continue;
      const outgoing=Number.isFinite(lane.depart)?clip((now-lane.depart+MOTION.depart)/MOTION.depart):0;
      const netFinished=lane.netHit!==undefined && now>=lane.netHit;
      const pulse=clip(1-(now-(netFinished?lane.netHit!:lane.lastHit))/MOTION.pulse);
      lane.bursts=lane.bursts.filter(b=>b.until+MOTION.shell>now);
      const opening=lane.bursts.reduce((amount,b)=>Math.max(amount,
        Math.min(shellEase((now-b.from)/MOTION.shell),1-shellEase((now-b.until)/MOTION.shell))),0);
      const ball:BallVisual={id:lane.id,color:lane.color,remaining:netFinished?0:lane.capacity,visible:now>=lane.land,
        open:opening,scale:1-.14*outgoing,alpha:1-outgoing,dy:-4*outgoing,impact:pulse};
      (lane.zone==='normal'?slots:rescueSlots)[lane.slot]=ball;
      if(lane.origin&&now<lane.land)arrivals.push({id:lane.id,color:lane.color,capacity:lane.capacity,
        zone:lane.zone,slot:lane.slot,origin:lane.origin,t:clip((now-lane.start)/MOTION.land)});
    }
    const decoration=this.rescueDecoration(rescueSlots,now);
    return {grid:cells,remaining,engineRemaining:this.engineRemaining,slots,rescueSlots,...decoration,arrivals,flights:this.visible,
      active:this.active(now)||now<this.lastRingEnd||decoration.rescueLayoutAnimating,
      queueOffset:(col,row)=>{
        const bump=this.bumps.get(col);if(!bump||row!==bump.row)return 0;
        const t=exitEase((now-bump.at)/MOTION.shift);
        return t<.8?lerp(24,-5,t/.8):lerp(-5,0,(t-.8)/.2);
      }};
  }
}

// The signed engine event supplies the source pixel and its receiving ball.
export function pixelPosition(origin:Point,target:Point,id:number,t:number){
  if(t<=0)return {...origin,scale:1,alpha:1};
  if(t>=1)return {...target,scale:.52,alpha:1};
  return {x:lerp(origin.x,target.x,t),y:lerp(origin.y,target.y,t),scale:lerp(1,.52,t),alpha:1};
}
export function drawCaptureMotion(ctx:CanvasRenderingContext2D,f:MotionFrame,g:MotionGeometry,palette:readonly string[],webBall:BallPainter){
  const dest=(z:Zone,i:number)=>(z==='normal'?g.slots:g.rescueSlots)?.[i];
  const w=g.board.w/g.width,h=g.board.h/g.height;
  ctx.save();
  for(const p of f.flights){
    const to=dest(p.zone,p.slot);if(!to)continue;
    const from={x:g.board.x+(p.pixel%g.width+.5)*w,y:g.board.y+(Math.floor(p.pixel/g.width)+.5)*h};
    const loc=pixelPosition(from,to,p.ballId,p.t),width=w*loc.scale,height=h*loc.scale;
    ctx.fillStyle=palette[p.color];ctx.shadowColor=palette[p.color];ctx.shadowBlur=4;ctx.globalAlpha=loc.alpha;
    ctx.beginPath();
    const x=loc.x-width/2,y=loc.y-height/2,r=Math.min(2,width/2,height/2);
    ctx.moveTo(x+r,y);ctx.arcTo(x+width,y,x+width,y+height,r);ctx.arcTo(x+width,y+height,x,y+height,r);
    ctx.arcTo(x,y+height,x,y,r);ctx.arcTo(x,y,x+width,y,r);ctx.closePath();ctx.fill();
  }
  ctx.restore();
  for(const a of f.arrivals){
    const box=g.queue[a.origin.column]?.[a.origin.row],to=dest(a.zone,a.slot);
    if(!box||!to)continue;const from=center(box),t=exitEase(a.t);
    webBall(ctx,lerp(from.x,to.x,t),lerp(from.y,to.y,t),g.ballRadius,palette[a.color],a.capacity);
  }
}
