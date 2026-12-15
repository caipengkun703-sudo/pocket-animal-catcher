import {victoryTitle,palePixel,paleEdges} from './polish-paint';
import {Iris} from './iris';
import {badgeForEntry,badgeForScore} from '../../game/level-badges.mjs';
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
import {surface,webBall,webButton,slotRing,occupiedBonusRim,vertical} from './web-paint';
import {HomeVisit} from './home-scene';
import {homeImages,homeScreen,frontHeader,headerIcon,energyBadge,stageTitle} from './web-front';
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
const toolNames=['撤回','增加槽位','随手拿','捕捉网'];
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
  private iris=new Iris();
  private lastScene:ViewModel|null=null;
  private clubSeen=false;
  get transitioning(){return this.iris.active;}
  private get homeOverlay(){return this.lastScene?.modalBase==='home'&&['settings','energy','rules','advert'].includes(this.lastScene.screen);}
  interruptTransition(){
    this.iris.reset();
    if(this.current!=='home'&&!this.homeOverlay){this.homeVisit.leave();this.actor.release('TRANSITION');}
  }
  resetHomeSelection(){this.homeVisit.leave();}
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
  private geometry:{w:number;h:number;slots:number;rescueWidths:number[];cols:number;rows:number;layout:ReturnType<typeof webBattleLayout>}|null=null;
  constructor(ctx:Ctx,lookup:PictureLookup,private sound?:(cue:CaptureCue,lastCompletion?:boolean)=>void,createLayer?:LayerFactory,private pictureStatus?:(path:string)=>string){
    this.actor=new NativeActor(createLayer);this.ctx=ctx;this.lookup=lookup;this.motion=new CaptureTimeline(sound);this.texture=new BoardTexture(createLayer);this.spheres=new BallAtlas(createLayer);
  }
  get regions():readonly HitRegion[]{return this.targets;}
  hit(x:number,y:number){
    if(this.iris.active)return null;
    for(let i=this.targets.length-1;i>=0;i--){const r=this.targets[i];if(x>=r.x&&y>=r.y&&x<r.x+r.w&&y<r.y+r.h)return r.action;}
    return null;
  }
  private target=(r:Rect,action:ViewAction)=>{
    const {x,y}=this.frame;this.targets.push({...r,x:r.x+x,y:r.y+y,action});
  };
  scrollBy(distance:number){const list=this.current==='levels'?this.stageList:this.current==='album'?this.albumList:this.current==='rewards'?this.rewardList:null;return list?.scroll(distance)??false;}
  private chapter='';
  chooseChapter(id:string){this.chapter=id;this.locate=false;}
  locateCurrent(){this.locate=true;}
  flyingPixels=false;
  resetEffects(){this.flyingPixels=false;this.motion.reset();this.net.reset();this.revealAt=null;}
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
  animateNet(pixels:readonly number[],color:number,now:number,before:Runtime,after:Runtime,events:readonly FlightEvent[]){
    this.motion.reset(true);
    this.net.begin(pixels,color,now);
    this.motion.netRescue(before,after,events,this.net.resolvedAt);
  }
  animatePick(before:Runtime,after:Runtime,events:readonly FlightEvent[],now:number){this.motion.pick(before,after,events,now);}
  animate(events:readonly FlightEvent[],now:number){this.motion.enqueue(events,now,this.net.resolvedAt);}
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
    const changed=this.current!==m.screen;
    if(changed){
      this.iris.change(this.lastScene,m,now);
      if(this.current==='home'&&!this.iris.active&&(['levels','album'].includes(m.screen)||m.modalBase!=='home')){
        this.homeVisit.leave();this.actor.release('TRANSITION');
      }
      this.revealAt=null;this.locate ||=m.screen==='levels';
      this.current=m.screen;if(m.screen==='rewards')this.rewardList.reset();
    }
    this.lastScene=m;
    if(m.gameClubShown)this.clubSeen=true;
    if(m.screen==='home')this.homeVisit.enter(m.cards);
    const wasActive=this.iris.active;
    if(wasActive){
      const ready=()=>{
        const paths=m.screen==='home'?homeImages(this.homeVisit.featured):m.practice?[]:['settings',...tools].map(art);
        if(m.screen==='rescue')paths.push(art('lifering'));
        return paths.map(path=>this.lookup(path)).every(Boolean);
      };
      if(this.iris.compose(this.ctx,v,now,m,ready,scene=>{this.paintScene(scene,v,now,true);})){
        this.targets=[];return true;
      }
      if(m.screen!=='home'){this.homeVisit.leave();this.actor.release('TRANSITION');}
    }
    if(!m.runtime&&this.queueInfo){
      this.queueInfo=null;this.originalBoard=null;this.geometry=null;this.texture.release();this.spheres.release();
    }
    return this.paintScene(m,v,now,false);
  }
  private paintScene(m:ViewModel,v:Viewport,now:number,composing:boolean){
    this.frame=fitPage(v);this.safeCenterY=v.height/2-this.frame.y;this.ratio=v.pixelRatio||this.ctx.canvas?.width/v.width||1;
    this.w=360*this.frame.scale;this.h=this.frame.h*this.frame.scale;this.targets=[];
    const c=this.ctx,fg=!['play','lose','win','rescue','exit-confirm'].includes(m.screen)&&m.modalBase!=='play'&&m.modalBase!=='rescue';
    c.fillStyle=fg?vertical(c,0,v.height,'#90d7fa','#fff0c9'):vertical(c,0,v.height,'#92d7f9','#d8f3fa');c.fillRect(0,0,v.width,v.height);
    if(m.screen==='home'||(m.modalBase==='home'&&['settings','rules','energy','advert'].includes(m.screen))){
      const sky=this.lookup(art('sky')) as HTMLImageElement|null;
      if(sky){const factor=Math.max(v.width/(sky.width||v.width),v.height/(sky.height||v.height));
        const sw=(sky.width||v.width)*factor,sh=(sky.height||v.height)*factor;c.drawImage(sky,(v.width-sw)/2,(v.height-sh)/2,sw,sh);}

    }
    c.save();c.translate(this.frame.x,this.frame.y);
    const a=m.practice?.card??m.cards.find(x=>x.levelId===m.selectedId||x.animalId===m.selectedId)??m.cards[0];
    let active=false;
    if(!a)label(c,'关卡暂未加载',this.w/2,this.h/2,19,'#273a30',700,'center');
    else switch(m.screen){
      case 'home':homeScreen(this.front(m),this.homeVisit,now,this.lookup,this.actor,composing&&this.clubSeen);break;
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
  // Only used for entries without HD art in the standalone content review.
  private preview(a:AnimalCard,r:Rect,locked=false){
    const {board,palette}=a.level,unit=Math.min(r.w/board.width,r.h/board.height);
    const x=r.x+(r.w-board.width*unit)/2,y=r.y+(r.h-board.height*unit)/2;
    const c=this.ctx;
    c.save();
    board.cells.forEach((color,i)=>{
      if(color<0)return;
      const col=i%board.width,row=Math.floor(i/board.width);
      const x0=Math.round(x+col*unit),y0=Math.round(y+row*unit);
      c.fillStyle=locked?'#304142':palette[color];
      c.fillRect(x0,y0,Math.round(x+(col+1)*unit)-x0,Math.round(y+(row+1)*unit)-y0);
    });
    c.restore();
  }
  private chapters(m:ViewModel){
    const {ctx:c,w,h}=this,catOf=(a:AnimalCard)=>a.categoryId||a.category||'domestic';
    const current=m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
    const groups=[...new Set(m.cards.map(catOf))];
    if(this.locate||!groups.includes(this.chapter)){this.chapter=catOf(current);this.locate=false;}
    const cards=m.cards.filter(a=>catOf(a)===this.chapter);
    const short:Record<string,string>={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
    const expanded=cards.length>25;
    const number=(a:AnimalCard)=>a.sortOrder??a.level.order;
    const margin=10,inner=w-2*margin,head=46,bannerH=Math.min(134,h*.18);
    this.button(rect(margin,4,48,35),'返回',{type:'back'},'#fff6d9',theme.ink);
    label(c,'关卡选择',w/2,20,21,theme.ink,750,'center');
    label(c,m.cards.filter(a=>a.completed).length+' / '+m.cards.length,w-13,20,13,theme.ink,650,'right');
    surface(c,rect(margin,head,inner,bannerH),19,'#fff8e6','#f4d89e',2,'#9ebdc4',4);
    const scene=this.chapter==='domestic'?'island':'scenes/'+this.chapter;
    if(short[this.chapter])this.picture(art(scene),rect(16,head+5,w*.44,bannerH-11));
    else if(expanded)this.preview(cards[0],rect(16,head+5,w*.44,bannerH-11));
    if(expanded)Object.assign(short,{prehistoric:'史前',insect:'昆虫'});
    label(c,'动物世界',w*.50,head+bannerH*.23,13,'#547485',700);
    label(c,this.chapter==='domestic'?'家畜及家养动物':cards[0].category||short[this.chapter]||this.chapter,w*.50,head+bannerH*.49,18,theme.ink,750);
    label(c,expanded?'已通过 '+cards.filter(a=>a.completed).length+' / '+cards.length+' 关':'第 '+number(cards[0])+'–'+number(cards[cards.length-1])+' 关 · '+cards.length+' 关',w*.50,head+bannerH*.77,11,'#536878',550);
    const tabs=head+bannerH+11,tabW=(inner-4*(groups.length-1))/groups.length;
    groups.forEach((id,i)=>this.button(rect(margin+i*(tabW+4),tabs,tabW,33),short[id]??id,{type:'chapter',categoryId:id},id===this.chapter?'#ffcc64':'#fff5d8',theme.ink,12,'#d9b672'));
    const gridTop=tabs+47,gap=6,rows=Math.max(5,Math.ceil(cards.length/5)),side=Math.min((inner-gap*4)/5,(h-gridTop-52-gap*(rows-1))/rows);
    const x=(w-(side*5+gap*4))/2;
    cards.forEach((a,i)=>{
      const cell=rect(x+(i%5)*(side+gap),gridTop+Math.floor(i/5)*(side+gap),side,side);
      const bg=a.completed?'#a8d985':a.unlocked?'#ffcc56':'#d8e3e9',edge=a.completed?'#699850':a.unlocked?'#bb862f':'#9daeb6';
      surface(c,cell,10,bg,edge,1.5,edge,3);
      const badge=a.V2===undefined?badgeForEntry(a):badgeForScore(a.V2),mid=cell.x+side/2;
      label(c,String(number(a)),mid,cell.y+side*(badge ? .242 : .43),Math.min(22,side*(badge ? .33 : .36)),theme.ink,750,'center');
      if(badge){
        // Keep the middle band inside the original button, including the shortest five-row layout.
        const cy=cell.y+side*.556,bh=Math.min(19,side*.281),bw=Math.min(45,side*.74);
        surface(c,rect(mid-bw/2,cy-bh/2,bw,bh),bh/2,badge.fill,badge.edge,.9);
        label(c,badge.label,mid,cy,Math.min(12,bh*.73),badge.ink,700,'center');
      }
      label(c,a.completed?'已通关':a.unlocked?'可挑战':'未解锁',mid,cell.y+side*(badge ? .831 : .77),Math.min(10,side*.20),'#405361',500,'center');
      if(a.unlocked)this.target(cell,{type:'start',levelId:a.levelId});
    });
    this.button(rect(w/2-48,h-38,96,32),'定位当前关',{type:'locate'},'#fff6dd',theme.ink);
  }
  private list(m:ViewModel){
    if(m.screen==='levels'){this.chapters(m);return;}
    const {ctx:c,w,h}=this,album=true,list=this.albumList;
    const done=m.cards.filter(a=>a.collected).length,cats=albumCategories(m.cards);
    const selected=m.categoryId||cats[0]?.id||'',group=cats.find(v=>v.id===selected);
    const cards=m.cards.filter(a=>!selected||(a.categoryId||a.category)===selected).sort((a,b)=>a.displayNumber-b.displayNumber);
    const current=0,compact=h<595;
    this.button(rect(9,4,46,33),'返回',{type:'back'},theme.cream,theme.ink);
    label(c,'我的动物',w/2,20,20,theme.ink,750,'center');
    label(c,done+' / '+m.cards.length,w-12,20,13,theme.ink,650,'right');
    const bandH=compact?80:105;
    surface(c,rect(12,48,w-24,bandH),18,theme.cream,'#d8bf8d',2,'#92b5b5',3);
    this.picture(art('open-album'),rect(18,50,w*.43,bandH-5));
    label(c,group?.name||'动物图鉴',w*.50,48+bandH*.36,16,theme.ink,700);
    label(c,'已捕捉 '+(group?.collected??done)+' / '+(group?.total??m.cards.length),w*.50,48+bandH*.61,12,theme.ink,500);
    const track=rect(w*.50,48+bandH*.78,w*.39,5),frac=(group?.collected??done)/(group?.total??m.cards.length);
    surface(c,track,3,'#daddce');if(frac)surface(c,{...track,w:track.w*frac},3,'#74af66');
    if(m.economy?.milestones.length){const b=rect(w-73,48,55,21);this.button(b,'收集奖励',{type:'rewards'},'#fff6d8','#685636',10);}
    const short:Record<string,string>={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
    if(cats.length>5)Object.assign(short,{prehistoric:'史前',insect:'昆虫'});
    const tabY=bandH+61,bw=(w-24-(cats.length-1)*4)/Math.max(1,cats.length);
    cats.forEach((cat,i)=>this.button(rect(12+i*(bw+4),tabY,bw,29),short[cat.id]??cat.name,{type:'category',categoryId:cat.id},cat.id===selected?'#498866':theme.cream,cat.id===selected?'#fff':theme.ink,11));
    const listTop=tabY+40;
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
      const area=rect(mid-side/2,box.y+(album?6:locked?13:20),side,side);
      if(a.portrait==='')this.preview(a,area,!a.collected);else this.picture(a.collected?a.portrait:a.silhouette,area);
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
    const {ctx:c,w,h}=this, width=w-24,height=Math.min(h-18,434),x=12,y=(h-height)/2,mid=w/2;
    surface(c,rect(0,0,w,h),0,'rgba(22,42,32,.58)');
    surface(c,rect(x,y,width,height),23,theme.cream,'#f4d79e',3,'#a58660',5);
    label(c,a.category||'图鉴 '+order(a.displayNumber),mid,y+34,13,'#56705b',650,'center');
    const side=Math.min(w*.64,height*.36,260),artY=y+48;
    const area=rect(mid-side/2,artY,side,side);
    if(a.portrait==='')this.preview(a,area,!a.collected);else this.picture(a.collected?a.portrait:a.silhouette,area);
    const nameY=artY+side+20;
    label(c,order(a.displayNumber)+' · '+a.name,mid,nameY,17,'#274d36',750,'center');
    this.paragraph(a.description,nameY+36,width-58,14);
    const tail=y+height-94;
    this.paragraph(a.collected?'已收集':'通关任一关联关卡即可首次解锁；使用道具同样有效。',tail-37,width-54,14);
    label(c,a.collected?'对应关卡：'+stageTitle(a):'通关第 '+(a.sortOrder??a.level.order)+' 关即可收藏',mid,tail+10,14,'#375e42',500,'center');
    this.button(rect(x+26,y+height-60,width-52,42),'返回图鉴',{type:'album'},'#c7a7ea','#473455',16,'#9375b1');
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
      if(palePixel(a.level.palette[color])){paleEdges(c,x[col],y[row],w,h);continue;}
      const edge=(exposed.has(i)?1:.35)/f.scale;
      c.strokeStyle=exposed.has(i)?'rgba(255,255,255,.52)':'rgba(23,29,29,.145)';c.lineWidth=edge;
      c.strokeRect?.(x[col]+edge/2,y[row]+edge/2,w-edge,h-edge);
    }c.restore();
  }
  private battle(m:ViewModel,a:AnimalCard,now:number){
    const {ctx:c,w,h}=this,r=m.runtime;if(!r)return false;
    const immutable=m.immutableRuntime===true;
    const visual=this.motion.frame(r,now,immutable);
    this.flyingPixels=visual.flights.length>0;
    const {rescueWidths}=visual;
    const slots=visual.slots.length,geometry=this.geometry;
    const {width:cols,height:rows}=a.level.board;
    if(!geometry||geometry.cols!==cols||geometry.rows!==rows||geometry.w!==w||geometry.h!==h||geometry.slots!==slots||
      geometry.rescueWidths.length!==rescueWidths.length||rescueWidths.some((v,i)=>v!==geometry.rescueWidths[i])){
      this.geometry={w,h,slots,rescueWidths,cols,rows,layout:webBattleLayout(w,h,slots,rescueWidths,cols,rows)};
    }
    const g=this.geometry!.layout;
    const cells=a.level.board.cells;
    if(!immutable||this.originalBoard?.cells!==cells)this.originalBoard={cells,total:cells.reduce((n,k)=>n+Number(k>=0),0)};
    const grid=this.net.pending(visual.grid,now),{inner,innerWidth,panelPad}=g,total=this.originalBoard.total;
    const actualRemaining=visual.engineRemaining;
    const captured=Math.max(0,total-actualRemaining),percent=total?Math.min(100,Math.floor(captured*100/total)):0;
    const hy=4,front=this.front(m),mid=w/2;
    if(m.practice){this.button(rect(w-84,hy,77,31),'跳过试玩',{type:'practice-skip'});}
    else{energyBadge(front,rect(6,hy,77,32),true);headerIcon(front,rect(w-41,hy,34,33),'settings');}
    surface(c,rect(mid-61,hy,122,32),14,'#f2fbff','#a9ccda',1,'#78b4cc',2);
    label(c,m.practice?'捕捉体验 · 小鸡':'第 '+(a.sortOrder??a.level.order)+' 关 · '+a.name,mid,hy+16,Math.min(15,109/(a.name.length+7)),'#34465c',750,'center');
    label(c,'捕捉进度',inner,g.field.y+2,10,theme.blue,650);
    const bar=rect(inner+48,g.field.y-1,innerWidth-94,7);
    surface(c,bar,4,'#c4e5ed');if(percent>0)surface(c,{...bar,w:bar.w*captured/total},4,'#69c447');
    label(c,percent+'%',inner+innerWidth,g.field.y+2,12,theme.ink,750,'right');
    surface(c,g.boardRim,12,theme.board,'#d8f1f3',3,'#70adbf',3);this.pixelBoard(a,grid,g.board,immutable);
    const drawSlots=(spots:typeof g.slots,balls:typeof visual.slots)=>spots.forEach(p=>{
      const rescue=p.kind==='rescue';
      const ring=rescue?visual.rescueRings[p.slot]:1;
      if(!ring)return;
      c.save();
      c.globalAlpha*=ring;
      slotRing(c,p.x,p.y,g.slotRadius*ring,p.kind);
      c.restore();
      const ball=balls[p.slot];if(!ball?.visible)return;
      c.save();
      if(rescue)c.globalAlpha*=ball.alpha;
      webBall(c,p.x,p.y+ball.dy,g.slotRadius*ball.scale,a.level.palette[ball.color],ball.remaining,{open:ball.open,impact:ball.impact});c.restore();
      if(p.kind!=='normal')occupiedBonusRim(c,p.x,p.y,g.slotRadius,p.kind);
    });
    drawSlots(g.slots,visual.slots);drawSlots(g.rescueSlots,visual.rescueSlots);
    if(m.practice){
      surface(c,g.toolPanel,13,'#fff9e9','#dfd5aa');
      const at=center(g.toolPanel),text=guide[m.practice.step];
      label(c,text,at.x,at.y,Math.min(15,(g.toolPanel.w-22)/text.length),'#315640',650,'center');
      const focus=m.practice.step===1?g.boardRim:m.practice.step===3?g.zone:null;
      if(focus){c.save();c.strokeStyle='#d6a742';c.lineWidth=2;roundPath(c,focus.x,focus.y,focus.w,focus.h,6);c.stroke();c.restore();}
    }else{
    for(const [i,t] of g.tools.entries()){
      const tool=tools[i],colors=toolbarColors[i],watch=m.inventory[tool]===0;
      const disabled=m.toolEnabled?!m.toolEnabled(tool):tool==='undo'&&captured===0&&!r.slots.some(Boolean);
      c.save();if(disabled)c.globalAlpha=.62;
      surface(c,t,12,colors[0],m.grabMode&&tool==='grab'?'#e59a26':colors[1],1.5,colors[1],3);
      const p=center(t),size=Math.min(t.h*.51,39);
      this.picture(art(tool),rect(p.x-size/2,t.y+2,size,size));
      label(c,toolNames[i],p.x,t.y+t.h*.64,Math.min(12,t.h*.21),colors[2],750,'center');
      if(watch){
        const cy=t.y+t.h*.85;
        surface(c,rect(p.x-22,cy-5,12,9),2,colors[0],colors[2],1);
        c.fillStyle=colors[2];c.beginPath();c.moveTo(p.x-18,cy-3);c.lineTo(p.x-13,cy);c.lineTo(p.x-18,cy+3);c.fill();
        label(c,'看视频',p.x+6,cy,10,colors[2],650,'center');
      }else label(c,'库存 '+m.inventory[tool],p.x,t.y+t.h*.85,10,colors[2],650,'center');
      c.restore();
      if(!disabled)this.target(t,watch?{type:'tool',tool,watch:true}:{type:'tool',tool});
    }
    }
    if(!immutable||this.queueInfo?.state!==r||this.queueInfo.grab!==m.grabMode||this.queueInfo.screen!==m.screen)this.queueInfo=inspectQueue(m,r);
    const {count,links,selectable}=this.queueInfo;

    const visible=(links.pairs.length||links.hidden.length)?new Map<number,PaintedBall>():null;
    const free=this.motion.freeNormalSlots(r,now);
    for(let col=0;col<4;col++)for(let row=0;row<3;row++){
      const ball=r.queue[col]?.[row];if(!ball)continue;
      const box=g.queue[col][row],p=center(box);p.y+=visual.queueOffset(col,row);
      const room=free>=(ball.bond!=null?2:1),can=room&&selectable[col][row];
      const radius=g.ballRadius*(row===0?1:row===1?.83:.76)*(room?1:.86);c.save();
      if(can||ball.bond){c.beginPath();c.arc(p.x,p.y,radius+(can?2:1),0,Math.PI*2);c.lineWidth=can?2:1.5;c.strokeStyle=can?'#83a68a':'#e7c47f';c.stroke();}
      c.save();c.translate(p.x,p.y);c.scale(radius/g.ballRadius,radius/g.ballRadius);
      this.spheres.draw(c,0,0,g.ballRadius,a.level.palette[ball.c],ball.n,this.ratio);c.restore();
      if(row===0&&(col===m.hintColumn||m.practice?.step===2&&can)){c.beginPath();c.arc(p.x,p.y,g.ballRadius+5,0,Math.PI*2);c.lineWidth=3;c.strokeStyle='#e6b94d';c.stroke();}
      c.restore();
      visible?.set(ball.id,{...p,id:ball.id,r:radius});if(room)this.target(box,{type:'pick',column:col,row});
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
    if(m.grabMode)label(c,'随手拿：选择可见捕捉球',w/2,g.queuePanel.y-4,10,theme.ink,650,'center');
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
    const {ctx:c,w,h}=this;
    const battleAnimating=this.battle(m,a,now);
    this.targets=[];
    surface(c,rect(0,0,w,h),0,'rgba(20,36,29,.80)');
    const win=m.screen==='win',fresh=win&&m.firstCatch,width=Math.min(350,w*.92),height=win&&!m.practice?Math.min(485,h-22):win?264:216;
    const x=(w-width)/2,mid=w/2;
    const y=m.practice?Math.max(0,Math.min(h-height,this.safeCenterY-height/2)):(h-height)/2;
    surface(c,rect(x,y,width,height),21,theme.cream,win?'#e6b656':'#d79c82',3,'#93734a',5);
    const full=m.runtime?.slots.length&&m.runtime.slots.every(Boolean);
    const final=win&&!m.practice&&m.cards[m.cards.length-1]===a&&m.cards.every(card=>card.completed);
    this.picture(art(win?'ribbon':'heart'),rect(mid-(win?102:26),y+5,win?204:52,win?79:50));
    if(win){const box=rect(mid-102,y+5,204,79),img=this.lookup(art('ribbon'));
      victoryTitle(c,final?'全部关卡完成！':'捕捉成功！',img?contain(img,box):box);
    }else label(c,'下次一定行！',mid,y+65,21,'#8b4c49',800,'center');
    if(m.practice){
      this.paragraph(win?'你已经掌握捕捉技巧，快去收集更多动物吧！':'再试一次，先选底部同色的球。',y+98,width-42,14);
      const by=y+height-62,gap=10,two=!win||m.practice.book;
      const bw=two?(width-38-gap)/2:width-48;
      this.button(rect(two?x+19:mid-bw/2,by,bw,44),win?(m.practice.resumeOther?'继续上次挑战':'开始正式挑战'):'免费重新体验',
        {type:win?'practice-formal':'retry'},'#397658','#fff',14,'#397658');
      if(two)this.button(rect(x+19+bw+gap,by,bw,44),win?'返回首页':'跳过试玩',{type:win?'practice-home':'practice-skip'});
      if(win){this.revealAt??=now;const t=Math.min(1,(now-this.revealAt)/580);
        if(t<1){for(const side of [-1,1])star(c,mid+side*(34+12*t),y+33-9*t,5*Math.sin(Math.PI*t),'#e6af3c');return true;}}
      return battleAnimating;
    }
    const last=m.cards[m.cards.length-1]===a;
    const allWon=win&&last&&m.cards.every(card=>card.completed);
    if(fresh&&!allWon)label(c,'已加入动物图鉴',mid,y+96,13,'#56675e',400,'center');
    else this.paragraph(allWon?'已完成全部 '+m.cards.length+' 关'+(fresh?'，已加入动物图鉴。':'！'):fresh?'已加入动物图鉴':win?'成功完成 '+stageTitle(a)+'！收藏记录已保留。':full?'捕捉槽位已满！':'当前没有可继续的捕捉操作。',y+96,width-42,14);
    let animating=battleAnimating;
    if(win){
      const size=Math.min(175,w*.49,(height-230)*.74),artY=y+108;
      if(fresh&&(a.portrait===''||this.lookup(a.portrait))&&this.revealAt===null)this.revealAt=now;
      const t=this.revealAt===null?1:Math.min(1,(now-this.revealAt)/580),zoom=1-.24*(1-t)**3+.045*Math.sin(t*Math.PI*2);
      const area=rect(mid-size*zoom/2,artY+(size-size*zoom)/2,size*zoom,size*zoom);
      if(a.portrait==='')this.preview(a,area);else this.picture(a.portrait,area);
      if(t<1){star(c,mid-size*.36,artY+size*.20,5*Math.sin(t*Math.PI),'#e6af3c');animating=true;}
      label(c,a.name,mid,artY+size+17,19,'#273a30',700,'center');
      const group=m.cards.filter(item=>item.category===a.category);
      label(c,'图鉴 '+order(a.displayNumber)+' · '+a.category+' '+group.filter(item=>item.collected).length+' / '+group.length,mid,artY+size+43,13,'#58665e',500,'center');
    }
    if(win){
      this.button(rect(x+20,y+height-98,width-40,38),last?'重新挑战':'下一关',{type:last?'retry':'next'},'#71c64b','#fff',15);
      this.button(rect(x+20,y+height-51,width-40,37),'返回首页',{type:'home'},'#fff4d5','#79582e',15);
      return animating;
    }
    const by=y+height-60,gap=8,bw=(width-44-gap)/2;
    this.button(rect(x+22,by,bw,43),win&&!last?'下一关':'重新挑战',win&&!last?{type:'next'}:{type:'retry'},'#71c64b','#fff',15,'#4a903d');
    this.button(rect(x+22+bw+gap,by,bw,43),'返回首页',{type:'home'},'#fff4d5','#79582e',15,'#d7ac61');
    return animating;
  }
}
