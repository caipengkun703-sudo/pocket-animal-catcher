import {stages} from './content';
import {GameSession, type ActionResult} from './session';
import {GameView} from './view';
import {GalleryImages} from './gallery-images';
import {GameAudio} from './player-audio';
import {ensureRuntimeCompatibility, readDisplay, wxStorage, type Touches, type WxPlatform} from './platform';
import type {ViewAction, ViewModel, Screen, AnimalCard} from './view-model';

declare const wx: WxPlatform;
const SOUND='animal-catcher.wechat.preferences.sound.v1';
const MUSIC='animal-catcher.wechat.preferences.music.v1';

function startGame(host:WxPlatform) {
  ensureRuntimeCompatibility();
  // wx makes the first created canvas the screen. All textures use createImage.
  const canvas=host.createCanvas();
  const ctx=canvas.getContext('2d');
  if (!ctx) throw Error('设备无法建立 Canvas 2D 画布。');
  const storage=wxStorage(host);
  const session=new GameSession(stages,storage);
  const audio=new GameAudio(host);
  try { audio.setEnabled(storage.get(SOUND)!=='off'); } catch { audio.setEnabled(true); }
  try { audio.setMusicEnabled(storage.get(MUSIC)!=='off'); } catch { audio.setMusicEnabled(true); }
  let screen:Screen='home',selectedId=stages[0].levelId;
  let toast=session.notice??'',toastUntil=Date.now()+4000;
  let visible=true,settling=false,frameId:number|null=null,toastTimer:ReturnType<typeof setTimeout>|undefined;
  let display=readDisplay(host);
  const requestFrame=(cb:()=>void):number=> typeof requestAnimationFrame==='function'?requestAnimationFrame(cb):setTimeout(cb,16) as unknown as number;
  const cancelFrame=(id:number)=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(id):clearTimeout(id);
  const images=new GalleryImages(host,invalidate);
  const view=new GameView(ctx,path=>images.get(path),cue=>audio.play(cue),
    (width,height)=>host.createOffscreenCanvas?.({type:'2d',width,height})??null);
  let inventoryReturn:Screen='home',hintColumn:number|null=null;
  let cards:AnimalCard[]=[],lastCompleted:string[]|null=null,lastCollected:string[]|null=null;
  function resize(){
    display=readDisplay(host);
    canvas.width=Math.round(display.view.width*display.dpr);
    canvas.height=Math.round(display.view.height*display.dpr);
    // A canvas dimension change resets the 2D transform.
    ctx!.scale(canvas.width/display.view.width,canvas.height/display.view.height);
    invalidate();
  }
  function model():ViewModel {
    const stats=session.stats;
    if(stats.completed!==lastCompleted||stats.collected!==lastCollected){
      const completed=new Set(stats.completed),collected=new Set(stats.collected);
      cards=stages.map((stage,i)=>({...stage,portrait:stage.collection,description:stage.caption,
        unlocked:i===0||completed.has(stage.levelId)||completed.has(stages[i-1].levelId),
        completed:completed.has(stage.levelId),collected:collected.has(stage.animalId)}));
      lastCompleted=stats.completed;lastCollected=stats.collected;
    }
    return {screen,selectedId,runtime:session.runtime,inventory:stats.inventory,firstCatch:session.firstCatch,
      grabMode:session.grabMode,resumable:session.resumable,resumeLevelId:session.resumeLevelId,sound:audio.enabled,
      lastAnimalId:stats.collected[stats.collected.length-1],hintColumn,music:audio.musicEnabled,toast:Date.now()<toastUntil?toast:'',cards};
  }
  function redraw(){
    if(!visible)return;
    const now=Date.now();
    // The engine has committed the turn. Present its final flight and exit before opening the result.
    images.beginFrame();
    let animating=view.draw(model(),display.view,now);
    if(settling&&!view.effectsActive(now)){
      settling=false;
      screen=session.outcome==='win'?'win':'lose';
      audio.play(screen==='win'?'win':'lose');
      if(screen==='win'&&session.firstCatch)audio.play('unlock');
      animating=view.draw(model(),display.view,now);
    }
    images.endFrame();
    audio.setScene(screen==='play'?'battle':'home');
    if(animating||settling)invalidate();
  }
  function invalidate(){
    if(visible&&frameId===null)frameId=requestFrame(()=>{frameId=null;redraw();});
  }
  function note(text:string) {
    toast=text;toastUntil=Date.now()+2700;
    clearTimeout(toastTimer);toastTimer=setTimeout(invalidate,2750);
  }
  function enter(action:ActionResult){
    if(!action.ok){note(action.message);return;}
    hintColumn=null;selectedId=session.entry!.levelId;screen='play';settling=false;toast='';view.resetEffects();
  }
  function leave(target:Screen){
    session.home();settling=false;view.resetEffects();toast='';screen=target;
  }
  function handle(action:ViewAction){
    if(settling)return;
    if(!['pick','tool','sound'].includes(action.type))audio.play('click');
    switch(action.type){
      case 'music': {
        const enabled=!audio.musicEnabled;
        try{storage.set(MUSIC,enabled?'on':'off');audio.setMusicEnabled(enabled);}
        catch{note('音乐设置保存失败，请重试。');}
        break;
      }
      case 'hint': {
        if(view.effectsActive(Date.now())||session.grabMode)break;
        hintColumn=session.firstLegalColumn();
        note(hintColumn===null?'当前没有可选的球':'金框标出当前可选的球');break;
      }
      case 'rules': leave('rules');break;
      case 'inventory': inventoryReturn=screen;screen='inventory';break;
      case 'locate':view.locateCurrent();break;
      case 'settings': case 'checkin': leave(action.type);break;
      case 'sound': {
        const enabled=!audio.enabled;
        try{storage.set(SOUND,enabled?'on':'off');audio.setEnabled(enabled);if(enabled)audio.play('tap');}
        catch{note('声音设置保存失败，请重试。');}
        break;
      }
      case 'start': enter(session.start(action.levelId));break;
      case 'resume': enter(session.resume());break;
      case 'retry': enter(session.retry());break;
      case 'next': {
        const index=stages.findIndex(s=>s.levelId===session.entry?.levelId);
        if(index>=0&&index+1<stages.length)enter(session.start(stages[index+1].levelId));else leave('home');
        break;
      }
      case 'back': if(screen==='inventory'){screen=inventoryReturn;break;} leave(screen==='detail'?'album':screen==='play'?'levels':'home');break;
      case 'home': case 'levels': case 'album': leave(action.type);break;
      case 'detail': selectedId=action.animalId;screen='detail';toast='';break;
      case 'pick': case 'tool': {
        if(screen!=='play')return;
        if(action.type==='tool'&&(action.tool==='extra'||action.tool==='net')&&view.effectsActive(Date.now())){
          note('请等本次捕捉完成');break;
        }
        const before=session.runtime;
        const result=action.type==='pick'?session.pick(action.column,action.row):session.tool(action.tool);
        if(!result.ok){note(result.message);break;}
        hintColumn=null;toast='';
        if(action.type==='tool'&&(action.tool==='undo'||action.tool==='net'))view.resetEffects();
        if(action.type==='pick'&&before&&session.runtime)view.animatePick(before,session.runtime,result.events,Date.now());
        else view.animate(result.events,Date.now());
        if(action.type==='tool')audio.play('tool');
        else {
          const paired=before&&session.runtime&&before.queue.flat().length-session.runtime.queue.flat().length===2;
          audio.play(paired?'bond':'tap');
        }
        if(result.message)note(result.message);
        if(session.outcome==='win'||session.outcome==='lose')settling=true;
        break;
      }
    }
    // Update hit regions before a second tap; animation frames render independently.
    redraw();
  }
  function hit(x:number,y:number){
    return view.hit(x,y);
  }
  let touch:{id:number;x:number;y:number;lastY:number;key:string;dragged:boolean}|null=null;
  host.onTouchStart((event:Touches)=>{
    if(!visible||event.touches.length!==1){touch=null;return;}
    audio.unlock();
    const point=event.touches[0];
    touch={id:point.identifier,x:point.clientX,y:point.clientY,lastY:point.clientY,key:JSON.stringify(hit(point.clientX,point.clientY)),dragged:false};
  });
  host.onTouchMove?.(event=>{
    if(!touch||event.touches.length!==1)return;
    const point=event.touches[0];
    if(point.identifier!==touch.id||!(screen==='levels'||screen==='album'))return;
    if(!touch.dragged&&Math.abs(point.clientY-touch.y)<7)return;
    touch.dragged=true;
    if(view.scrollBy(touch.lastY-point.clientY))redraw();
    touch.lastY=point.clientY;
  });
  host.onTouchEnd(event=>{
    const down=touch;touch=null;
    if(!visible||!down||down.dragged||event.touches.length)return;
    const point=Array.from(event.changedTouches).find(t=>t.identifier===down.id);
    if(!point||Math.hypot(point.clientX-down.x,point.clientY-down.y)>22)return;
    const action=hit(point.clientX,point.clientY);
    if(!action||JSON.stringify(action)!==down.key)return;
    audio.unlock();
    handle(action);
  });
  host.onTouchCancel(()=>{touch=null;});
  host.onHide(()=>{
    visible=false;touch=null;
    if(frameId!==null){cancelFrame(frameId);frameId=null;}
    audio.hide();
  });
  host.onShow(()=>{visible=true;images.resume();resize();audio.show();});
  host.onMemoryWarning?.(()=>{images.trim();invalidate();});
  host.onWindowResize?.(()=>{touch=null;resize();});
  resize();redraw();
}
try{startGame(wx);}catch(error){
  console.error('动物捕捉器启动失败',error);
  wx.showModal?.({title:'启动失败',content:'请重新打开小游戏。'+(error instanceof Error?error.message:''),showCancel:false});
}
