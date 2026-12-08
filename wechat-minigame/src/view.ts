import {NativeActor} from './rc2-actor.mjs';
import {art,theme,contain} from './rc2-theme';
import {queueBondDisplay,partnerMarker,bondRoute,roundedBond,type PaintedBall} from '../../game/bond-display.mjs';
import {BallAtlas} from './ball-atlas';
import {BoardTexture,type LayerFactory} from './board-texture';
import {drawSymbol} from './web-symbols';
import {fitPage} from './layout';
import {webBattleLayout} from './web-layout';
import {guide} from './capture-practice';
import {CardList} from './card-list';
import {CaptureTimeline,drawCaptureMotion,type CaptureCue} from './capture-timeline';
import {NetMotion} from './net-motion';
import {albumCategories,economyPanel,PanelScroll} from './economy-panels';
import {circle,label,roundPath,star,type Ctx} from './paint';
import {surface,webBall,webButton,slotRing,vertical} from './web-paint';
import {HomeVisit} from './home-scene';
import {homeScreen,frontHeader,headerIcon,energyBadge,stageTitle} from './web-front';
import type {AnimalCard,FlightEvent,HitRegion,Rect,Screen,Tool,ViewAction,ViewModel,Viewport} from './view-model';

type Runtime=NonNullable<ViewModel['runtime']>;
function inspectQueue(m:ViewModel,state:Runtime){
  const headIds=new Set(state.queue.map(column=>column[0]?.id));
  const free=state.slots.filter(ball=>!ball).length;
  const selectable=state.queue.map((column,col)=>column.slice(0,3).map((ball,row)=>
    m.canSelect?.(col,row)??(row===0?(!ball.bond||(headIds.has(ball.bond)&&free>=2)):m.grabMode&&!ball.bond)));
  return {state,grab:m.grabMode,screen:m.screen,selectable,links:queueBondDisplay(state.queue),
    count:state.queue.reduce((sum,column)=>sum+column.length,0)};
}
type PictureLookup=(path:string)=>CanvasImageSource|null|undefined;
const center=(r:Rect)=>({x:r.x+r.w/2,y:r.y+r.h/2});
const rect=(x:number,y:number,w:number,h:number):Rect=>({x,y,w,h});
const order=(n:number)=>String(n).padStart(3,'0');
const tools:Tool[]=['undo','extra','grab','net'];
const toolNames=['撤回','+1槽','随手拿','捕捉网'];
const toolbarColors=[['#eaf8ed','#b5d7be','#395d43'],['#f3eaff','#d5bcec','#7554a1'],['#fff2d8','#e7bd65','#8c6224'],['#e7f4ff','#8eb8d6','#37617f']];

declare const __ZOO_STAGE2_REVIEW__:boolean;
const zooChapterReview=typeof __ZOO_STAGE2_REVIEW__!=='undefined'&&__ZOO_STAGE2_REVIEW__;

export class GameView {
  private ctx:Ctx;
  private lookup:PictureLookup;
  private safeCenterY=0;
  private frame=fitPage({width:360,height:650,left:0,right:0,top:0,bottom:0});
  private ratio=1;
  private w=360;
  private h=650;
  private targets:HitRegion[]=[];
  private stageList=new CardList();
  private albumList=new CardList();
  private current:Screen|null=null;
  private homeVisit=new HomeVisit();
  private actor:NativeActor;
  pet(now:number){const ok=this.current==='home'&&this.homeVisit.tap(now);if(ok)this.actor.action('JUMP');return ok;}
  cycle(direction:number){return this.current==='home'&&this.homeVisit.cycle(direction);}

  private locate=true;
  private revealAt:number|null=null;
  private readonly motion:CaptureTimeline;
  private readonly net=new NetMotion();
  private albumCategory='';
  private rewardList=new PanelScroll();
  private readonly texture:BoardTexture;
  private readonly spheres:BallAtlas;
  private queueInfo:ReturnType<typeof inspectQueue>|null=null;
  private originalBoard:{cells:number[];total:number}|null=null;
  private geometry:{w:number;h:number;slots:number;rescue:number;cols:number;rows:number;layout:ReturnType<typeof webBattleLayout>}|null=null;
  constructor(ctx:Ctx,lookup:PictureLookup,private sound?:(cue:CaptureCue)=>void,createLayer?:LayerFactory,private pictureStatus?:(path:string)=>string){
    this.actor=new NativeActor(createLayer);this.ctx=ctx;this.lookup=lookup;this.motion=new CaptureTimeline(sound);this.texture=new BoardTexture(createLayer);this.spheres=new BallAtlas(createLayer);
  }
  get regions():readonly HitRegion[]{return this.targets;}
  hit(x:number,y:number){
    for(let i=this.targets.length-1;i>=0;i--){const r=this.targets[i];if(x>=r.x&&y>=r.y&&x<r.x+r.w&&y<r.y+r.h)return r.action;}
    return null;
  }
  private target=(r:Rect,action:ViewAction)=>{
    const {x,y}=this.frame;this.targets.push({...r,x:r.x+x,y:r.y+y,action});
  };
  scrollBy(distance:number){const list=this.current==='levels'?this.stageList:this.current==='album'?this.albumList:this.current==='rewards'?this.rewardList:null;return list?.scroll(distance)??false;}
  locateCurrent(){this.locate=true;}
  resetEffects(){this.motion.reset();this.net.reset();this.revealAt=null;}
  releaseResources(){
    this.queueInfo=null;this.originalBoard=null;this.geometry=null;
    this.actor.release();this.texture.release();this.spheres.release();
  }
  effectsActive(now:number){return this.motion.active(now)||this.net.active(now);}
  hasRoom(state:Runtime,col:number,row:number,now:number){
    const ball=state.queue[col]?.[row];
    return !!ball && this.motion.freeNormalSlots(state,now)>=(ball.bond!=null?2:1);
  }
  freeSlots(state:Runtime,now:number){return this.motion.freeNormalSlots(state,now);}
  netBusy(now:number){return this.net.active(now);}
  animateNet(pixels:readonly number[],color:number,now:number){this.net.begin(pixels,color,now);}
  animatePick(before:Runtime,after:Runtime,events:readonly FlightEvent[],now:number){this.motion.pick(before,after,events,now);}
  animate(events:readonly FlightEvent[],now:number){this.motion.enqueue(events,Math.max(now,this.net.resolvedAt));}
  private picture=(path:string,area:Rect)=>{
    const img=this.lookup(path);
    if(!img){
      const status=this.pictureStatus?.(path);
      if(status)label(this.ctx,status,area.x+area.w/2,area.y+area.h/2,12,'#527e63',500,'center');
      return false;
    }
    const b=contain(img,area);this.ctx.drawImage(img,b.x,b.y,b.w,b.h);
    return true;
  };
  private button(r:Rect,title:string,action:ViewAction,bg='#fbfcf6',fg='#365849',size=12,border?:string){
    webButton(this.ctx,r,title,bg,fg,size,undefined,0,9,border??'#c3d0be');this.target(r,action);
  }
  private front(m:ViewModel){return {c:this.ctx,w:this.w,h:this.h,target:this.target,picture:this.picture,m};}
  draw(m:ViewModel,v:Viewport,now:number){
    if(!m.runtime&&this.queueInfo)this.releaseResources();
    this.frame=fitPage(v);this.safeCenterY=v.height/2-this.frame.y;this.ratio=v.pixelRatio||this.ctx.canvas?.width/v.width||1;
    this.w=360*this.frame.scale;this.h=this.frame.h*this.frame.scale;this.targets=[];
    const c=this.ctx,fg=!['play','lose','win','rescue','exit-confirm'].includes(m.screen)&&m.modalBase!=='play'&&m.modalBase!=='rescue';
    c.fillStyle=fg?vertical(c,0,v.height,'#c5f2e1','#f8f3d5'):'#e7f4e6';c.fillRect(0,0,v.width,v.height);
    if(m.screen==='home'||(m.modalBase==='home'&&['settings','rules','energy','advert'].includes(m.screen))){
      const sky=this.lookup(art('sky')) as HTMLImageElement|null;
      if(sky){const factor=Math.max(v.width/(sky.width||v.width),v.height/(sky.height||v.height));
        const sw=(sky.width||v.width)*factor,sh=(sky.height||v.height)*factor;c.drawImage(sky,(v.width-sw)/2,(v.height-sh)/2,sw,sh);}

    }
    c.save();c.translate(this.frame.x,this.frame.y);
    if(this.current!==m.screen){if(this.current==='home'&&m.modalBase!=='home'){this.homeVisit.leave();this.actor.release('TRANSITION');}this.revealAt=null;this.locate ||=m.screen==='levels';this.current=m.screen;if(m.screen==='rewards')this.rewardList.reset();}
    const a=m.practice?.card??m.cards.find(x=>x.levelId===m.selectedId||x.animalId===m.selectedId)??m.cards[0];
    let active=false;
    if(!a)label(c,'关卡暂未加载',this.w/2,this.h/2,19,'#273a30',700,'center');
    else switch(m.screen){
      case 'home':this.homeVisit.enter(m.cards);homeScreen(this.front(m),this.homeVisit,now,this.lookup,this.actor);break;
      case 'levels':case 'album':this.list(m);break;
      case 'detail':
        if(a.categoryId||a.category){this.list({...m,screen:'album'});this.targets=[];}
        this.albumDialog(a);
        break;
      case 'settings':case 'rules':case 'energy':case 'rewards':case 'rescue':case 'exit-confirm':case 'advert':{
        const base=m.screen==='advert'?m.adReturn:undefined;
        if(['rescue','exit-confirm'].includes(m.screen)||base==='rescue'||base==='play'||m.modalBase==='play'||m.modalBase==='rescue')active=this.battle(m,a,now);
        else if(m.modalBase==='levels')this.list({...m,screen:'levels'});
        else if(m.screen==='rewards'||m.modalBase==='album')this.list({...m,screen:'album'});
        else homeScreen(this.front(m),this.homeVisit,0,this.lookup,this.actor);
        const viewport=rect(-this.frame.x,-this.frame.y,v.width,v.height);
        if(base==='rescue'||base==='energy')economyPanel({...this.front({...m,screen:base}),viewport});
        this.targets=[];economyPanel({...this.front(m),viewport},this.rewardList);break;
      }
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
    const selected=m.categoryId||'',cats=album?albumCategories(m.cards):[];
    const cards=album&&cats.length?m.cards.filter(a=>!selected||(a.categoryId||a.category)===selected).sort((a,b)=>a.displayNumber-b.displayNumber):m.cards;
    frontHeader(this.front(m));
    surface(c,rect(12,62,w-24,h-64),22,'#fffdf4','#a4cfad',3);
    drawSymbol(c,album?'paw':'map',w/2-(album?72:51),100,23);
    label(c,album?'我的动物图鉴':'关卡选择',w/2+13,100,23,'#478f68',700,'center');
    label(c,album?'已收集 '+done+' / '+m.cards.length+' 种规划动物':zooChapterReview?'任选关卡试玩，进度单独保存':'完成前一关，解锁下一只动物',w/2,133,13,'#6c8e76',400,'center');
    // Keep navigation reachable while the 34 rows scroll; neither button overlaps the card hit region.
    this.button(rect(23,79,46,33),'返回',{type:'back'},'#fffaf2','#527e63',12,'#cbddc6');
    if(!album)this.button(rect(w-94,79,70,33),'定位当前关',{type:'locate'},'#fffaf2','#527e63',11,'#cbddc6');
    let listTop=156;
    if(album&&cats.length){
      const filters=[{id:'',name:'全部',collected:done,total:m.cards.length},...cats];
      const compact=h<600,buttonH=compact?32:43,barY=compact?193:211,tabY=compact?212:241;
      this.button(rect(29,152,114,buttonH),'图鉴收集奖励',{type:'rewards'},'#fff','#234f31',14,'#9bb892');
      surface(c,rect(29,barY,w-58,compact?7:12),6,'#e4ebdd');
      if(done)surface(c,rect(29,barY,(w-58)*done/m.cards.length,compact?7:12),6,'#559266');
      let px=29,py=tabY;
      filters.forEach((f,i)=>{
        const title=f.name+' '+f.collected+'/'+f.total;
        const bw=Math.min(w-58,Math.max(69,16+f.name.length*12+(title.length-f.name.length)*7));
        if(i&&px+bw>w-26){px=29;py+=compact?31:38;}
        this.button(rect(px,py,bw,compact?28:32),title,{type:'category',categoryId:f.id},f.id===selected?'#397458':'#fff',f.id===selected?'#fff':'#273a30',12,f.id===selected?'#397458':'#f7f8ef');
        px+=bw+7;
      });
      const summary=py+(compact?43:58);
      label(c,'当前开放 '+m.cards.length+' 种 · 开放收集 '+done+' / '+m.cards.length,w/2,summary,12,'#6c8e76',500,'center');
      listTop=summary+(compact?16:23);
    }else if(album){
      this.button(rect(w-91,79,67,33),'图鉴奖励',{type:'rewards'},'#fffaf2','#527e63',12,'#cbddc6');
    }
    const cardW=(w-58-18)/3,cardH=album?Math.min(158,cardW+22):180;
    list.configure(29,listTop,cardW,cardH+9,9);list.resize(cards.length,h);
    if(album&&this.albumCategory!==selected){list.locate(0);this.albumCategory=selected;}
    if(this.locate&&!album){list.locate(current);this.locate=false;}
    c.save();roundPath(c,24,list.top,w-48,Math.max(1,h-list.top-12),0);c.clip();
    for(const {index,box,hit} of list.visible()){
      const a=cards[index],locked=!album&&!a.unlocked,mid=box.x+box.w/2;
      c.save();if(locked)c.globalAlpha=.70;
      surface(c,box,15,album?vertical(c,box.y,box.h,'#fffdf4','#ebf3e9'):locked?'#eaece7':'#f2f9e9',locked?'#daded6':album&&a.collected?'#9abb93':'#d5e3cb',2);
      const side=Math.min(cardW-10,100);
      c.save();if(locked)c.globalAlpha=.62;
      this.picture(a.collected?a.portrait:a.silhouette,rect(mid-side/2,box.y+(album?6:locked?13:20),side,side));
      c.restore();
      if(album&&!a.collected){surface(c,rect(box.x+box.w-23,box.y+5,18,19),8,'#f6faf4');label(c,'?',box.x+box.w-14,box.y+15,13,'#385448',700,'center');}
      const ty=album?box.y+side+19:box.y+(locked?126:133);
      label(c,album?order(a.displayNumber)+' · '+a.name:stageTitle(a),mid,ty,Math.min(13,cardW*.132),locked?'#959c95':'#567961',800,'center');
      if(locked){label(c,'完成前面的已启用',mid,ty+24,10.8,'#949c94',700,'center');label(c,'关卡后开放',mid,ty+38,10.8,'#949c94',700,'center');}
      else if(!album)label(c,a.completed?'已通关 · 可重玩':'可以挑战',mid,ty+23,10.8,'#567961',700,'center');
      c.restore();this.target(hit,album?{type:'detail',animalId:a.animalId}:{type:'start',levelId:a.levelId});
    }
    c.restore();
  }
  private albumDialog(a:AnimalCard){
    const {ctx:c,w,h}=this, width=w-24,height=Math.min(h-18,606),x=12,y=(h-height)/2,mid=w/2;
    surface(c,rect(0,0,w,h),0,'rgba(22,42,32,.58)');
    surface(c,rect(x,y,width,height),18,'#fff','#becdbd');
    label(c,a.category||'图鉴 '+order(a.displayNumber),mid,y+34,13,'#56705b',650,'center');
    const side=Math.min(w*.64,height*.36,260),artY=y+48;
    this.picture(a.collected?a.portrait:a.silhouette,rect(mid-side/2,artY,side,side));
    const nameY=artY+side+20;
    label(c,order(a.displayNumber)+' · '+a.name,mid,nameY,17,'#274d36',750,'center');
    this.paragraph(a.description,nameY+36,width-58,14);
    const tail=y+height-144;
    this.paragraph(a.collected?'已收集':'通关任一关联关卡即可首次解锁；使用道具同样有效。',tail-37,width-54,14);
    label(c,a.collected?'对应关卡：'+stageTitle(a):'通关第 '+(a.sortOrder??a.level.order)+' 关即可收藏',mid,tail+10,14,'#375e42',500,'center');
    this.button(rect(x+26,y+height-104,width-52,67),'关闭',{type:'album'},'#70bf89','#fff',19,'#66ad7f');
  }
  private paragraph(text:string,y:number,width:number,size:number){
    const c=this.ctx;c.font=size+'px sans-serif';let row='';
    for(const ch of text){if(row&&c.measureText(row+ch).width>=width){label(c,row,this.w/2,y,size,'#58665e',500,'center');y+=22;row='';}row+=ch;}
    if(row)label(c,row,this.w/2,y,size,'#58665e',500,'center');
  }
  private pixelBoard(a:AnimalCard,grid:readonly number[],area:Rect,immutable:boolean){
    const {ctx:c,frame:f,ratio:p}=this,{width:cols,height:rows}=a.level.board;
    if(this.texture.paint(c,a,grid,area,f,p,immutable))return;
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
    const immutable=m.immutableRuntime===true;
    const visual=this.motion.frame(r,now,immutable),rescued=visual.rescueSlots.some(Boolean)||(m.economy?.rescue.used??0)>0;
    const slots=visual.slots.length,rescue=rescued?visual.rescueSlots.length:0,geometry=this.geometry;
    const {width:cols,height:rows}=a.level.board;
    if(!geometry||geometry.cols!==cols||geometry.rows!==rows||geometry.w!==w||geometry.h!==h||geometry.slots!==slots||geometry.rescue!==rescue){
      this.geometry={w,h,slots,rescue,cols,rows,layout:webBattleLayout(w,h,slots,rescue,cols,rows)};
    }
    const g=this.geometry!.layout;
    const cells=a.level.board.cells;
    if(!immutable||this.originalBoard?.cells!==cells)this.originalBoard={cells,total:cells.reduce((n,k)=>n+Number(k>=0),0)};
    const grid=this.net.pending(visual.grid,now),{inner,innerWidth,panelPad}=g,total=this.originalBoard.total;
    const captured=total-(grid===visual.grid?visual.remaining:grid.reduce((n,k)=>n+Number(k>=0),0));
    const hy=g.tiny?3:7,small=w<345;
    const front=this.front(m);
    if(m.practice){
      label(c,'口袋动物捕捉',8,hy+16,16,'#234337',750);
      this.button(rect(w-90,hy,81,32),'跳过试玩',{type:'practice-skip'});
    }else{
    energyBadge(front,rect(8,hy,72,32),true);
    const titleSize=Math.max(9,Math.min(17,(w-235)/6));
    label(c,'口袋动物捕捉',85,hy+16,titleSize,'#234337',750);
    this.button(rect(w-147,hy,54,32),'⌂ 首页',{type:'home'});
    this.button(rect(w-87,hy,42,32),'重开',{type:'retry'});
    headerIcon(front,rect(w-39,hy,32,32),'settings');
    }
    surface(c,g.field,13,'#fffef6','#ced9c7');
    label(c,m.practice?'捕捉体验 · 小鸡':zooChapterReview?'动物园试玩 · '+stageTitle(a):a.categoryId==='zoo'&&m.cards.length===5?'画布试玩 · '+stageTitle(a):'第 '+(a.sortOrder??a.level.order)+' / '+m.cards.length+' 关 · '+stageTitle(a),inner,g.field.y+panelPad+8,small?11:13,'#234337',700);
    label(c,captured+' / '+total+' 像素',inner+innerWidth,g.field.y+panelPad+8,11,'#506457',400,'right');
    surface(c,rect(inner,g.field.y+panelPad+21,innerWidth,4),2,'#d8dfce');
    if(captured>0)surface(c,rect(inner,g.field.y+panelPad+21,innerWidth*captured/total,4),2,'#56856a');
    surface(c,g.boardRim,6,'#e6e9db','#c5cfc1',1.5);this.pixelBoard(a,grid,g.board,immutable);
    surface(c,g.zone,9,'#eef2e7');
    const occupied=visual.slots.filter(Boolean).length;
    if(occupied>=4)surface(c,rect(g.zone.x+3,g.zone.y+(g.compact?3:18),g.zone.w-6,g.zone.h-(g.compact?6:21)),12,occupied>=5?'#f2d3cd':'#f7edce',occupied>=5?'#d44e48':'#d9a83a',2);
    label(c,'捕捉槽位',inner+5,g.zone.y+(g.compact?g.zone.h/2-6:10),11,'#234337',700);
    label(c,occupied+'/'+visual.slots.length,g.compact?inner+25:inner+innerWidth-5,g.zone.y+(g.compact?g.zone.h/2+9:10),11,'#506457',800,g.compact?'center':'right');
    const drawSlots=(spots:typeof g.slots,balls:typeof visual.slots)=>spots.forEach((p,i)=>{
      const ball=balls[i];if(!ball?.visible){slotRing(c,p.x,p.y,g.ballRadius,i===5);return;}
      c.save();c.globalAlpha=ball.alpha;webBall(c,p.x,p.y+ball.dy,g.ballRadius*ball.scale,a.level.palette[ball.color],ball.remaining,{open:ball.open,impact:ball.impact});c.restore();
    });
    drawSlots(g.slots,visual.slots);if(g.rescueSlots.length){
      const ry=g.rescueSlots[0].y;
      c.save();c.setLineDash?.([4,3]);surface(c,rect(inner,ry-g.ballRadius-3,innerWidth,2*g.ballRadius+6),12,'#e5f3f1','#6a969c');c.restore();
      label(c,'救援区',inner+8,ry,12,'#285e60',650);drawSlots(g.rescueSlots,visual.rescueSlots);
    }
    if(m.practice){
      surface(c,g.toolPanel,13,'#fff9e9','#dfd5aa');
      const at=center(g.toolPanel),text=guide[m.practice.step];
      label(c,text,at.x,at.y,Math.min(15,(g.toolPanel.w-22)/text.length),'#315640',650,'center');
      const focus=m.practice.step===1?g.boardRim:m.practice.step===3?g.zone:null;
      if(focus){c.save();c.strokeStyle='#d6a742';c.lineWidth=2;roundPath(c,focus.x,focus.y,focus.w,focus.h,6);c.stroke();c.restore();}
    }else{
    surface(c,g.toolPanel,13,'#fffef6','#ced9c7');if(!g.compact)label(c,'道具',inner,g.toolPanel.y+panelPad+6,11,'#234337',700);
    for(const [i,t] of g.tools.entries()){
      const tool=tools[i],colors=toolbarColors[i],watch=m.inventory[tool]===0,disabled=m.toolEnabled?!m.toolEnabled(tool):tool==='undo'&&captured===0&&!r.slots.some(Boolean);
      c.save();if(disabled)c.globalAlpha=.55;
      surface(c,t,9,colors[0],m.grabMode&&tool==='grab'?'#f0ad30':colors[1],2);
      const p=center(t);if(w>380)drawSymbol(c,tool,p.x-15,p.y-6,15);label(c,toolNames[i],p.x+(w>380?8:0),p.y-6,11,colors[2],800,'center');
      if(watch){
        const iconX=p.x-19,iconY=p.y+5;
        c.lineWidth=1.1;surface(c,rect(iconX,iconY,11,8),2,colors[0],colors[2]);
        c.fillStyle=colors[2];c.beginPath();c.moveTo(iconX+4,iconY+1.7);c.lineTo(iconX+8,iconY+4);c.lineTo(iconX+4,iconY+6.3);c.closePath();c.fill();
        label(c,'看视频',p.x+7,p.y+9,10,colors[2],500,'center');
      }else label(c,'库存 '+m.inventory[tool],p.x,p.y+9,10,colors[2],500,'center');
      c.restore();
      if(!disabled)this.target(t,watch?{type:'tool',tool,watch:true}:{type:'tool',tool});
    }
    }
    surface(c,g.queuePanel,13,'#fffef6','#ced9c7');
    label(c,'捕捉球',inner,g.queuePanel.y+panelPad+7,12,'#234337',700);
    if(!immutable||this.queueInfo?.state!==r||this.queueInfo.grab!==m.grabMode||this.queueInfo.screen!==m.screen)this.queueInfo=inspectQueue(m,r);
    const {count,links,selectable}=this.queueInfo;
    label(c,'剩余捕捉球：'+count+' 个',inner+innerWidth,g.queuePanel.y+panelPad+7,11,'#506457',400,'right');
    const visible=(links.pairs.length||links.hidden.length)?new Map<number,PaintedBall>():null;
    const free=this.motion.freeNormalSlots(r,now);
    for(let col=0;col<4;col++)for(let row=0;row<3;row++){
      const ball=r.queue[col]?.[row];if(!ball)continue;
      const box=g.queue[col][row],p=center(box);p.y+=visual.queueOffset(col,row);
      const room=free>=(ball.bond!=null?2:1),can=room&&selectable[col][row];
      c.save();if(!can)c.globalAlpha=.60;
      if(can||ball.bond){c.beginPath();c.arc(p.x,p.y,g.ballRadius+(can?3:1),0,Math.PI*2);c.lineWidth=can?2:1.5;c.strokeStyle=can?'#83a68a':'#e7c47f';c.stroke();}
      this.spheres.draw(c,p.x,p.y,g.ballRadius,a.level.palette[ball.c],ball.n,this.ratio);
      if(row===0&&(col===m.hintColumn||m.practice?.step===2&&can)){c.beginPath();c.arc(p.x,p.y,g.ballRadius+5,0,Math.PI*2);c.lineWidth=3;c.strokeStyle='#e6b94d';c.stroke();}
      c.restore();
      visible?.set(ball.id,{...p,id:ball.id,r:g.ballRadius});if(room)this.target(box,{type:'pick',column:col,row});
    }
    const painted=visible?[...visible.values()]:[],routes:ReturnType<typeof bondRoute>[]=[];
    for(const {from,to} of links.pairs){
      const points=bondRoute(visible!.get(from.ball.id)!,visible!.get(to.ball.id)!,painted,routes,m.visibleBondPolicy);
      routes.push(points);this.link(points);
    }
    for(const {from,to} of links.hidden){
      const p=visible!.get(from.ball.id)!,dir=to.column>from.column?1:-1;
      const x=p.x+dir*p.r*.72,y=p.y-p.r*.70;
      surface(c,rect(x-9,y-6,18,12),5,'#fff4cf','#855020',1);
      label(c,partnerMarker(from,to),x,y+1,9,'#613d17',700,'center');
    }
    if(!m.practice){
    label(c,m.grabMode?'随手拿：选择可见捕捉球':visual.active?'捕捉中 · 可继续选择':'选择合适颜色的捕捉球',8,g.footer+15,11,'#234337',700);
    this.button(rect(w-64,g.footer,56,30),'提示',{type:'hint'},'#fff','#273a30',12);
    }
    drawCaptureMotion(c,visual,{...g,width:a.level.board.width,height:a.level.board.height},a.level.palette,webBall);
    this.net.draw(c,g.board,a.level.board.width,a.level.board.height,a.level.palette,now,()=>this.sound?.('capture'));
    return visual.active||this.net.active(now);
  }
  private link(points:{x:number;y:number}[]){
    const c=this.ctx;
    c.beginPath();
    for(const cmd of roundedBond(points)){
      if(cmd[0]==='M')c.moveTo(cmd[1],cmd[2]);
      else if(cmd[0]==='Q')c.quadraticCurveTo(cmd[1],cmd[2],cmd[3],cmd[4]);
      else c.lineTo(cmd[1],cmd[2]);
    }
    c.lineCap='round';c.lineJoin='round';c.strokeStyle='#855020';c.lineWidth=2.5;c.stroke();
    for(const p of [points[0],points[points.length-1]])circle(c,p.x,p.y,2.4,'#fff3cf','#805321');
  }
  private result(m:ViewModel,a:AnimalCard,now:number){
    const {ctx:c,w,h}=this;this.battle(m,a,now);this.targets=[];
    surface(c,rect(0,0,w,h),0,'rgba(20,36,29,.80)');
    const win=m.screen==='win',fresh=win&&m.firstCatch,width=Math.min(350,w*.92),height=fresh?Math.min(448,h-22):win?225:187;
    const x=(w-width)/2,mid=w/2;
    const y=m.practice?Math.max(0,Math.min(h-height,this.safeCenterY-height/2)):(h-height)/2;
    surface(c,rect(x,y,width,height),18,'#fffdf4',win?'#bcccb6':'#bd6256');
    if(win){drawSymbol(c,'celebrate',mid,y+32,32);}
    else{c.save();c.translate(mid,y+32);c.beginPath();c.moveTo(-2,13);c.bezierCurveTo?.(-23,-2,-14,-19,-2,-9);c.lineTo(2,-4);c.lineTo(-2,0);c.lineTo(3,4);c.closePath();c.fillStyle='#bd6256';c.fill();c.beginPath();c.moveTo(4,11);c.lineTo(6,4);c.lineTo(2,0);c.lineTo(6,-5);c.bezierCurveTo?.(20,-20,25,-1,4,11);c.fill();c.restore();}
    label(c,fresh?'新动物解锁！':win?'捕捉成功！':'挑战失败！',mid,y+61,23,'#273a30',900,'center');
    if(m.practice){
      this.paragraph(win?'你已经掌握捕捉技巧，快去收集更多动物吧！':'再试一次，先选底部同色的球。',y+98,width-42,14);
      const by=y+height-62,gap=10,two=!win||m.practice.book;
      const bw=two?(width-38-gap)/2:width-48;
      this.button(rect(two?x+19:mid-bw/2,by,bw,44),win?(m.practice.resumeOther?'继续上次挑战':'开始正式挑战'):'免费重新体验',
        {type:win?'practice-formal':'retry'},'#397658','#fff',14,'#397658');
      if(two)this.button(rect(x+19+bw+gap,by,bw,44),win?'返回首页':'跳过试玩',{type:win?'practice-home':'practice-skip'});
      if(win){this.revealAt??=now;const t=Math.min(1,(now-this.revealAt)/580);
        if(t<1){for(const side of [-1,1])star(c,mid+side*(34+12*t),y+33-9*t,5*Math.sin(Math.PI*t),'#e6af3c');return true;}}
      return false;
    }
    const last=m.cards[m.cards.length-1]===a;
    const allWon=win&&last&&m.cards.every(card=>card.completed);
    this.paragraph(allWon?'已完成全部 '+m.cards.length+' 关'+(fresh?'，已加入动物图鉴。':'！'):fresh?'已加入动物图鉴':win?'成功完成 '+stageTitle(a)+'！收藏记录已保留。':'捕捉槽位已满。',y+96,width-42,14);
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
    const count=win?3:2,by=y+height-62,gap=win?6:10,bw=(width-38-gap*(count-1))/count;
    this.button(rect(x+19,by,bw,44),fresh?(last?'再次挑战':'继续挑战'):win&&!last?'下一关':'重新挑战',win&&!last?{type:'next'}:{type:'retry'},win?'#397658':'#bd6256','#fff',14,win?'#397658':'#bd6256');
    if(win)this.button(rect(x+19+bw+gap,by,bw,44),fresh?'查看图鉴':'再玩一局',fresh?{type:'album'}:{type:'retry'},'#fff','#273a30',14,'#fff');
    this.button(rect(x+19+(bw+gap)*(count-1),by,bw,44),'返回首页',{type:'home'},'#e6e8df','#426a50',14,'#e6e8df');return animating;
  }
}
