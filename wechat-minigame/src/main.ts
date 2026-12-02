import {stages} from './content';
import {GameSession, type ActionResult} from './session';
import {GameView} from './view';
import {WechatTutorial} from './tutorial';
import {tutorialProgress} from '../../game/tutorial-model.mjs';
import {GalleryImages} from './gallery-images';
import {GameAudio} from './audio';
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
  let visible=true,terminalAt=0,frameId:number|null=null,toastTimer:ReturnType<typeof setTimeout>|undefined;
  let display=readDisplay(host);
  const requestFrame=(cb:()=>void):number=> typeof requestAnimationFrame==='function'?requestAnimationFrame(cb):setTimeout(cb,16) as unknown as number;
  const cancelFrame=(id:number)=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(id):clearTimeout(id);
  const images=new GalleryImages(host,invalidate);
  const view=new GameView(ctx,path=>images.get(path));
  let tutorialReturn:Screen='home';
  const progress=tutorialProgress({getItem:storage.get,setItem:storage.set},'wechat');
  const tutorial=new WechatTutorial(ctx,{
    progress:progress.read, complete:progress.complete, skip:progress.skip,
    close:()=>{screen=tutorialReturn;},sound:event=>audio.play(event)
  });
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
      music:audio.musicEnabled,toast:Date.now()<toastUntil?toast:'',cards};
  }
  function redraw(){
    if(!visible)return;
    const now=Date.now();
    if(terminalAt&&now>=terminalAt){
      terminalAt=0;
      if(session.outcome==='win'){screen='win';audio.play(session.firstCatch?'unlock':'win');}
      if(session.outcome==='lose'){screen='lose';audio.play('lose');}
    }
    audio.setScene(screen==='tutorial'||screen==='play'?'battle':'home');
    images.beginFrame();
    const animating=screen==='tutorial'?tutorial.draw(display.view,now):view.draw(model(),display.view,now);
    images.endFrame();
    if(animating||terminalAt)invalidate();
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
    selectedId=session.entry!.levelId;screen='play';terminalAt=0;toast='';view.resetEffects();
  }
  function leave(target:Screen){
    session.home();terminalAt=0;view.resetEffects();toast='';screen=target;
  }
  function handle(action:ViewAction){
    if(terminalAt)return;
    switch(action.type){
      case 'music': {
        const enabled=!audio.musicEnabled;
        try{storage.set(MUSIC,enabled?'on':'off');audio.setMusicEnabled(enabled);}
        catch{note('音乐设置保存失败，请重试。');}
        break;
      }
      case 'tutorial':
        tutorialReturn=screen==='settings'?'settings':'home';
        tutorial.open(tutorialReturn==='settings'?'picker':'resume');
        screen='tutorial';break;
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
      case 'back': leave(screen==='detail'?'album':screen==='play'?'levels':'home');break;
      case 'home': case 'levels': case 'album': leave(action.type);break;
      case 'detail': selectedId=action.animalId;screen='detail';toast='';break;
      case 'pick': case 'tool': {
        if(screen!=='play')return;
        const before=session.runtime;
        const result=action.type==='pick'?session.pick(action.column,action.row):session.tool(action.tool);
        if(!result.ok){note(result.message);break;}
        toast='';
        if(action.type==='tool'&&action.tool==='undo')view.resetEffects();
        if(action.type==='pick'&&before&&session.runtime)view.animatePick(before,session.runtime,result.events,Date.now());
        else view.animate(result.events,Date.now());
        audio.play(action.type==='tool'?'tool':!result.events.length?'tap':result.events.some(e=>e.remaining===0)?'full':'capture');
        if(result.message)note(result.message);
        if(session.outcome==='win'||session.outcome==='lose')terminalAt=Date.now()+(result.events.length?560:100);
        break;
      }
    }
    // Update hit regions before a second tap; animation frames render independently.
    redraw();
  }
  function hit(x:number,y:number){
    return screen==='tutorial'?tutorial.hit(x,y):view.hit(x,y);
  }
  let touch:{id:number;x:number;y:number;lastY:number;key:string;dragged:boolean}|null=null;
  host.onTouchStart((event:Touches)=>{
    if(!visible||event.touches.length!==1){touch=null;return;}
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
    if(typeof action==='string'){
      try{tutorial.handle(action,Date.now());}
      catch(error){console.warn('教学进度保存失败',error);host.showModal?.({title:'教学记录',content:'本地存储不可用，请重试。',showCancel:false});}
      redraw();
    }else handle(action);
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
