import {victoryTitle,palePixel,paleEdges,uiFont} from './polish-paint';
import {Iris} from './iris';
import {badgeForEntry,badgeForScore} from '../../game/level-badges.mjs';
import {NativeActor} from './rc2-actor.mjs';
import {art,theme,contain} from './rc2-theme';
import {queueBondDisplay,partnerMarker,bondRoute,roundedBond,type PaintedBall} from '../../game/bond-display.mjs';
import {BallAtlas} from './ball-atlas';
import {BoardTexture,type LayerFactory} from './board-texture';
import {fitPage} from './layout';
import {webBattleLayout} from './web-layout';
import {guide} from './capture-practice';
import {CardList} from './card-list';
import {CategoryStrip} from './category-strip';
import {CaptureTimeline,drawCaptureMotion,type CaptureCue} from './capture-timeline';
import {NetMotion} from './net-motion';
import {albumCategories,economyPanel,PanelScroll} from './economy-panels';
import {circle,label,line,roundPath,star,type Ctx} from './paint';
import {surface,webBall,webButton,slotRing,occupiedBonusRim,vertical} from './web-paint';
import {HomeVisit} from './home-scene';
import {homeImages,homeScreen,headerIcon,energyBadge,stageTitle} from './web-front';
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

declare const __STAGE51_LOCAL__:boolean;
declare const __STAGE52_ART__:boolean;
const reviewWithoutArt=typeof __STAGE51_LOCAL__!=='undefined'&&__STAGE51_LOCAL__&&
  !(typeof __STAGE52_ART__!=='undefined'&&__STAGE52_ART__);

// Tabs follow the category index. The three card numbers belong to different
// domains: progression, position in a category and the permanent album number.
const tabNames:Record<string,string>={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园',prehistoric:'史前',insect:'昆虫'};
const categoryIds=Object.keys(tabNames);
const tabOrder=(a:string,b:string)=>categoryIds.indexOf(a)-categoryIds.indexOf(b);
const categoryOf=(a:AnimalCard)=>a.categoryId||a.category||'domestic';
const levelNumber=(a:AnimalCard)=>a.sortOrder??a.level.order;

export class GameView {
  private ctx:Ctx;
  private lookup:PictureLookup;
  private safeCenterY=0;
  private frame=fitPage({width:360,height:650,left:0,right:0,top:0,bottom:0});
  private ratio=1;
  private w=360;
  private h=650;
  private targets:HitRegion[]=[];
  private stageList=new CardList(5);
  private albumList=new CardList();
  private stageTabs=new CategoryStrip();
  private albumTabs=new CategoryStrip();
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
  private get currentTabs(){return this.current==='levels'?this.stageTabs:this.current==='album'?this.albumTabs:null;}
  isTabStrip(x:number,y:number){return this.currentTabs?.contains(x-this.frame.x,y-this.frame.y)??false;}
  scrollTabsBy(distance:number){return this.currentTabs?.scroll(distance)??false;}
  finishTabScroll(){return this.currentTabs?.snap()??false;}
  private chapter='';
  chooseChapter(id:string){
    if(id!==this.chapter)this.stageList.locate(0);
    this.chapter=id;this.locate=false;
  }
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
  private picture=(path:string,area:Rect,pending='')=>{
    const img=path&&this.lookup(path);
    if(!img){
      const status=path?this.pictureStatus?.(path)||pending:'图片暂不可用';
      if(status)label(this.ctx,status,area.x+area.w/2,area.y+area.h/2,Math.min(12,area.w/status.length),'#527e63',500,'center');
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
    const a=m.screen==='detail'?m.cards.find(x=>x.animalId===m.selectedId):
      m.practice?.card??m.cards.find(x=>x.levelId===m.selectedId)??m.cards[0];
    let active=false;
    if(!a&&m.screen==='detail'){
      label(c,'暂时找不到这只动物',this.w/2,this.h/2,16,theme.ink,650,'center');
      this.button(rect(this.w/2-65,this.h/2+28,130,40),'返回图鉴',{type:'album'});
    }else if(!a)label(c,'关卡暂未加载',this.w/2,this.h/2,19,'#273a30',700,'center');
    else switch(m.screen){
      case 'home':homeScreen(this.front(m),this.homeVisit,now,this.lookup,this.actor,composing&&this.clubSeen);break;
      case 'levels':case 'album':this.list(m);break;
      case 'detail':
        if(a.categoryId||a.category){this.list({...m,screen:'album',categoryId:categoryOf(a)});this.targets=[];}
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
  private animalPicture(a:AnimalCard,area:Rect,collected=a.collected){
    if(reviewWithoutArt&&!a.portrait)this.preview(a,area,!collected);
    else this.picture(collected?a.portrait:a.silhouette,area,'加载中…');
  }
  private scrollTrack(list:CardList,x:number){
    if(list.maxOffset<=0||!list.height)return;
    const thumb=list.height*list.height/(list.height+list.maxOffset);
    surface(this.ctx,rect(x,list.top,3,list.height),1.5,'rgba(75,110,126,.12)');
    surface(this.ctx,rect(x,list.top+list.progress*(list.height-thumb),3,thumb),1.5,'rgba(65,105,123,.54)');
  }
  private tabs(area:Rect,type:'chapter'|'category',groups:{id:string;name:string}[],selected:string,locate=false){
    const {ctx:c}=this,album=type==='category',strip=album?this.albumTabs:this.stageTabs;
    strip.layout(area,groups.length,groups.findIndex(g=>g.id===selected),locate);
    const clipped=strip.moreLeft||strip.moreRight;
    if(clipped){c.save();roundPath(c,area.x,area.y,area.w,area.h,0);c.clip();}
    groups.forEach(({id,name},i)=>{
      const cell=strip.button(i);if(!cell)return;
      const title=tabNames[id]??name,active=id===selected;
      const bg=album?(active?'#498866':theme.cream):(active?'#ffcc64':'#fff5d8');
      webButton(c,cell.box,title,bg,album&&active?'#fff':theme.ink,Math.min(12,(cell.box.w-5)/title.length),
        undefined,0,9,album?'#c3d0be':'#d9b672');
      this.target(cell.hit,{type,categoryId:id});
    });
    if(clipped){
      c.restore();
      const cy=area.y+area.h/2;
      if(strip.moreLeft)line(c,[[area.x-4,cy-4],[area.x-7,cy],[area.x-4,cy+4]],'#457082',2);
      const right=area.x+area.w;
      if(strip.moreRight)line(c,[[right+4,cy-4],[right+7,cy],[right+4,cy+4]],'#457082',2);
    }
  }
  private chapters(m:ViewModel){
    const {ctx:c,w,h,stageList:list}=this;
    const current=m.cards.find(a=>a.unlocked&&!a.completed)??m.cards[m.cards.length-1];
    const groups=[...new Set(m.cards.map(categoryOf))].sort(tabOrder);
    const locate=this.locate||!groups.includes(this.chapter);
    if(locate){this.chapter=categoryOf(current);this.locate=false;}
    const cards=m.cards.filter(a=>categoryOf(a)===this.chapter)
      .sort((a,b)=>(a.categoryOrder??levelNumber(a))-(b.categoryOrder??levelNumber(b)));
    const expanded=cards[0].categoryOrder!==undefined;
    const margin=10,inner=w-2*margin,head=46,bannerH=Math.min(134,h*.18);
    this.button(rect(margin,4,48,35),'返回',{type:'back'},'#fff6d9',theme.ink);
    label(c,'关卡选择',w/2,20,21,theme.ink,750,'center');
    label(c,m.cards.filter(a=>a.completed).length+' / '+m.cards.length,w-13,20,13,theme.ink,650,'right');
    surface(c,rect(margin,head,inner,bannerH),19,'#fff8e6','#f4d89e',2,'#9ebdc4',4);
    const scene=this.chapter==='domestic'?'island':'scenes/'+this.chapter;
    const bannerArt=rect(16,head+5,w*.44,bannerH-11);
    if(reviewWithoutArt&&['prehistoric','insect'].includes(this.chapter))this.preview(cards[0],bannerArt);
    else if(tabNames[this.chapter])this.picture(art(scene),bannerArt,'加载中…');
    label(c,'动物世界',w*.50,head+bannerH*.23,13,'#547485',700);
    const title=!expanded&&this.chapter==='domestic'?'家畜及家养动物':cards[0].category||tabNames[this.chapter]||this.chapter;
    label(c,title,w*.50,head+bannerH*.49,18,theme.ink,750);
    const summary=expanded?'已通过 '+cards.filter(a=>a.completed).length+' / '+cards.length+' 关':
      '第 '+levelNumber(cards[0])+'–'+levelNumber(cards[cards.length-1])+' 关 · '+cards.length+' 关';
    label(c,summary,w*.50,head+bannerH*.77,12,'#536878',550);
    const tabs=head+bannerH+11;
    this.tabs(rect(margin,tabs,inner,36),'chapter',groups.map(id=>({id,name:id})),this.chapter,locate);

    // Keep the legacy five rows on one page. In the expanded catalog give the
    // name its own band and scroll only the grid, with the tabs and locator fixed.
    const top=tabs+47,gap=6,rows=Math.max(5,Math.ceil(cards.length/list.columns));
    const fullWidth=(inner-gap*(list.columns-1))/list.columns;
    const cardW=expanded?fullWidth:Math.min(fullWidth,(h-top-46)/rows-gap);
    const cardH=expanded?Math.max(96,Math.min(108,cardW+34)):cardW;
    const left=(w-list.columns*(cardW+gap)+gap)/2;
    list.configure(left,top,cardW,cardH+gap,gap);
    list.resize(cards.length,h,46);
    if(locate)list.locate(cards.indexOf(current));
    if(expanded){c.save();roundPath(c,0,top,w,list.height,0);c.clip();}
    for(const {index,box,hit} of list.visible()){
      const a=cards[index],mid=box.x+box.w/2;
      const bg=a.completed?'#a8d985':a.unlocked?'#ffcc56':'#d8e3e9',edge=a.completed?'#699850':a.unlocked?'#bb862f':'#9daeb6';
      surface(c,box,10,bg,edge,1.5,edge,3);
      const badge=a.V2===undefined?badgeForEntry(a):badgeForScore(a.V2);
      const numberY=expanded ? .148 : badge ? .242 : .43;
      label(c,String(levelNumber(a)),mid,box.y+cardH*numberY,Math.min(22,cardW*(badge ? .33 : .36)),theme.ink,750,'center');
      if(expanded){
        const lines=a.name.length>5?[a.name.slice(0,5),a.name.slice(5)]:[a.name];
        const size=Math.min(12,(cardW-4)/lines[0].length);
        lines.forEach((name,i)=>label(c,name,mid,box.y+cardH*.39+(i-(lines.length-1)/2)*(size+1),size,theme.ink,600,'center'));
      }
      if(badge){
        const cy=box.y+cardH*(expanded ? .65 : .556),bh=Math.min(19,cardH*.281),bw=Math.min(45,cardW*.74);
        surface(c,rect(mid-bw/2,cy-bh/2,bw,bh),bh/2,badge.fill,badge.edge,.9);
        label(c,a.label??badge.label,mid,cy,Math.min(12,bh*.73),badge.ink,700,'center');
      }
      const status=a.completed?'已通关':a.unlocked?'可挑战':'未解锁';
      label(c,status,mid,box.y+cardH*(expanded ? .864 : badge ? .831 : .77),Math.min(expanded?11:10,cardH*.20),'#405361',500,'center');
      if(a.unlocked)this.target(hit,{type:'start',levelId:a.levelId});
    }
    if(expanded){c.restore();this.scrollTrack(list,w-6);}
    this.button(rect(w/2-48,h-38,96,32),'定位当前关',{type:'locate'},'#fff6dd',theme.ink);
  }
  private list(m:ViewModel){
    if(m.screen==='levels'){this.chapters(m);return;}
    const {ctx:c,w,h,albumList:list}=this;
    const done=m.cards.filter(a=>a.collected).length;
    const cats=albumCategories(m.cards).sort((a,b)=>tabOrder(a.id,b.id));
    const group=cats.find(v=>v.id===m.categoryId)??cats[0],selected=group?.id??'';
    const cards=m.cards.filter(a=>!selected||categoryOf(a)===selected)
      .sort((a,b)=>(a.categoryOrder??a.displayNumber)-(b.categoryOrder??b.displayNumber));
    this.button(rect(9,4,46,33),'返回',{type:'back'},theme.cream,theme.ink);
    label(c,'我的动物',w/2,20,20,theme.ink,750,'center');
    label(c,done+' / '+m.cards.length,w-12,20,13,theme.ink,650,'right');
    const bandH=h<595?80:105;
    surface(c,rect(12,48,w-24,bandH),18,theme.cream,'#d8bf8d',2,'#92b5b5',3);
    this.picture(art('open-album'),rect(18,50,w*.43,bandH-5));
    label(c,group?.name||'动物图鉴',w*.50,48+bandH*.36,16,theme.ink,700);
    label(c,'已捕捉 '+(group?.collected??done)+' / '+cards.length,w*.50,48+bandH*.61,12,theme.ink,500);
    const track=rect(w*.50,48+bandH*.78,w*.39,5),frac=(group?.collected??done)/cards.length;
    surface(c,track,3,'#daddce');if(frac)surface(c,{...track,w:track.w*frac},3,'#74af66');
    if(m.economy?.milestones.length)this.button(rect(w-73,48,55,21),'收集奖励',{type:'rewards'},'#fff6d8','#685636',10);
    const tabY=bandH+61;
    this.tabs(rect(12,tabY,w-24,36),'category',cats,selected);
    const listTop=tabY+47,margin=19,gap=9;
    const cardW=(w-margin*2-(list.columns-1)*gap)/list.columns,side=Math.min(cardW-10,124);
    list.configure(margin,listTop,cardW,side+49+gap,gap);
    list.resize(cards.length,h);
    if(this.albumCategory!==selected){list.locate(0);this.albumCategory=selected;}
    c.save();roundPath(c,0,list.top,w,list.height,0);c.clip();
    for(const {index,box,hit} of list.visible()){
      const a=cards[index],mid=box.x+box.w/2;
      surface(c,box,15,vertical(c,box.y,box.h,'#fffdf4','#ebf3e9'),a.collected?'#9abb93':'#d5e3cb',2);
      label(c,order(a.displayNumber),box.x+10,box.y+14,11,'#567961',650);
      const mark=box.x+box.w-14,cy=box.y+14;
      if(a.collected){
        circle(c,mark,cy,8,'#498866');
        line(c,[[mark-4,cy],[mark-1,cy+3],[mark+4,cy-3]],'#fff',1.7);
      }else{
        circle(c,mark,cy,8,'#e1eae6');
        label(c,'?',mark,cy+.5,12,'#385448',700,'center');
      }
      this.animalPicture(a,rect(mid-side/2,box.y+23,side,side));
      label(c,a.name,mid,box.y+box.h-15,Math.min(13,(cardW-10)/a.name.length),'#42644e',700,'center');
      this.target(hit,{type:'detail',animalId:a.animalId});
    }
    c.restore();this.scrollTrack(list,w-10);
  }
  private albumDialog(a:AnimalCard){
    const {ctx:c,w,h}=this,width=Math.min(w-24,400),height=Math.min(h-18,544),x=(w-width)/2,y=(h-height)/2,mid=w/2;
    surface(c,rect(0,0,w,h),0,'rgba(22,42,32,.58)');
    surface(c,rect(x,y,width,height),23,theme.cream,'#f4d79e',3,'#a58660',5);
    label(c,a.category||'图鉴 '+order(a.displayNumber),x+24,y+28,15,'#56705b',650);
    const tag=rect(x+width-89,y+15,68,26);
    surface(c,tag,13,a.collected?'#d5edc5':'#e1eae6');
    label(c,a.collected?'已收集':'未收集',tag.x+tag.w/2,tag.y+tag.h/2,13,a.collected?'#32643d':'#465f6e',650,'center');
    const lines=this.wrap(a.description,width-48,14,true);
    const side=Math.min(width-40,Math.max(1,height-210-lines.length*21)),artY=y+47;
    this.animalPicture(a,rect(mid-side/2,artY,side,side));
    const nameY=artY+side+21;
    label(c,order(a.displayNumber)+' · '+a.name,mid,nameY,19,'#274d36',750,'center');
    lines.forEach((row,i)=>label(c,row,mid,nameY+30+i*21,14,'#58665e',500,'center'));
    const hint=a.collected?'对应关卡：'+stageTitle(a):'通关第 '+levelNumber(a)+' 关即可收藏';
    label(c,hint,mid,y+height-88,14,'#375e42',600,'center');
    this.button(rect(x+26,y+height-60,width-52,42),'返回图鉴',{type:'album'},'#c7a7ea','#473455',16,'#9375b1');
  }
  private wrap(text:string,width:number,size:number,balance=false){
    const c=this.ctx,lines:string[]=[];
    c.font='500 '+size+'px '+uiFont;
    let row='';
    for(const ch of text){
      if(row&&c.measureText(row+ch).width>width){lines.push(row);row='';}
      row+=ch;
    }
    if(row)lines.push(row);
    // Two-line captions read better at a clause boundary. Never leave a comma
    // or a full stop at the beginning of the second line.
    if(balance&&lines.length===2){
      const stop=/[，。！？；、：]/;
      let best=Infinity;
      for(let i=1;i<text.length;i++){
        const score=Math.abs(i-text.length/2)+(stop.test(text[i-1])?0:4);
        if(score>=best||stop.test(text[i]))continue;
        const left=text.slice(0,i),right=text.slice(i);
        if(c.measureText(left).width<=width&&c.measureText(right).width<=width){
          best=score;lines[0]=left;lines[1]=right;
        }
      }
    }
    return lines;
  }
  private paragraph(text:string,y:number,width:number,size:number){
    this.wrap(text,width,size).forEach((row,i)=>label(this.ctx,row,this.w/2,y+i*22,size,'#58665e',500,'center'));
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
    const long=!m.practice&&a.name.length>=5;
    const titleW=long?Math.min(w-136,90+13*a.name.length):122,titleX=long?Math.max(88,mid-titleW/2):mid-titleW/2;
    const titleSize=long?Math.min(13,(titleW-12)/(a.name.length+6)):Math.min(15,109/(a.name.length+7));
    surface(c,rect(titleX,hy,titleW,32),14,'#f2fbff','#a9ccda',1,'#78b4cc',2);
    label(c,m.practice?'捕捉体验 · 小鸡':'第 '+levelNumber(a)+' 关 · '+a.name,titleX+titleW/2,hy+16,titleSize,'#34465c',750,'center');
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
      const ribbon=img?contain(img,box):box;
      if(final){
        // The seven-character finale uses the same central band as the five-character title.
        const scale=5/7;
        c.save();c.scale(scale,scale);
        victoryTitle(c,'全部关卡完成！',rect(ribbon.x/scale,ribbon.y/scale,ribbon.w/scale,ribbon.h/scale));
        c.restore();
      }else victoryTitle(c,'捕捉成功！',ribbon);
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
    let animating=battleAnimating;
    if(win){
      const last=m.cards[m.cards.length-1]===a;
      const collected=m.cards.filter(item=>item.collected).length;
      const group=m.cards.filter(item=>categoryOf(item)===categoryOf(a));
      const complete=collected===m.cards.length;
      label(c,fresh?'已加入动物图鉴':'已收集，收藏进度不变',mid,y+94,14,'#47644f',600,'center');
      const size=Math.max(1,Math.min(175,w*.49,height-(complete?310:288))),artY=y+108;
      if(fresh&&this.revealAt===null&&(!a.portrait||this.lookup(a.portrait)))this.revealAt=now;
      const t=!fresh||this.revealAt===null?1:Math.min(1,(now-this.revealAt)/580),zoom=1-.24*(1-t)**3+.045*Math.sin(t*Math.PI*2);
      const area=rect(mid-size*zoom/2,artY+(size-size*zoom)/2,size*zoom,size*zoom);
      this.animalPicture(a,area,true);
      if(t<1){star(c,mid-size*.36,artY+size*.20,5*Math.sin(t*Math.PI),'#e6af3c');animating=true;}
      label(c,a.name,mid,artY+size+17,19,'#273a30',700,'center');
      label(c,'图鉴 '+order(a.displayNumber)+' · '+a.category+' '+group.filter(item=>item.collected).length+' / '+group.length,mid,artY+size+43,13,'#58665e',500,'center');
      label(c,'已捕捉 '+collected+' / '+m.cards.length,mid,artY+size+64,13,'#47644f',600,'center');
      if(complete)label(c,'全部收集完成',mid,artY+size+85,15,'#94530c',750,'center');
      this.button(rect(x+20,y+height-98,width-40,38),last?'重新挑战':'下一关',{type:last?'retry':'next'},'#71c64b','#fff',15);
      this.button(rect(x+20,y+height-51,width-40,37),'返回首页',{type:'home'},'#fff4d5','#79582e',15);
      return animating;
    }
    this.paragraph(full?'捕捉槽位已满！':'当前没有可继续的捕捉操作。',y+96,width-42,14);
    const by=y+height-60,gap=8,bw=(width-44-gap)/2;
    this.button(rect(x+22,by,bw,43),'重新挑战',{type:'retry'},'#71c64b','#fff',15,'#4a903d');
    this.button(rect(x+22+bw+gap,by,bw,43),'返回首页',{type:'home'},'#fff4d5','#79582e',15,'#d7ac61');
    return animating;
  }
}
