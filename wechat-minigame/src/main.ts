import {HapticService} from './haptics';
import {RankingProbe,formalScore,type RankProbeHost} from './ranking-probe';
import {FriendRankingPage} from './friend-ranking-page';
import {rankingChannelAllowed} from './friend-ranking';
declare const __FRIEND_RANK_MODE__:'off'|'review'|'release';
declare const __FRIEND_RANK_PROBE__:boolean;
import {playerDiagnostics} from './player-diagnostics';
import {stages} from './content';
import {chooseStage,type Review} from './stage51-review';
declare const __STAGE51_LOCAL__:boolean;
declare const __LEGACY_LEVEL_DIGESTS__:Record<string,string>;
const local210=typeof __STAGE51_LOCAL__!=='undefined'&&__STAGE51_LOCAL__;
// Select the journal and resumable board by the validated catalog, independent of the review launcher.
const content210=stages.length===210;
import type {ActionResult} from './session';
import {OperationsSession} from './operations-session';
import {DEFAULT_CONFIG, TOOLS} from '../../packages/economy/config.mjs';
import {wechatVideo,type VideoUnits} from './wechat-video';
import {videoAnalytics,wechatAdContext} from './ad-analytics.mjs';
import {WECHAT_GAME_VERSION} from './version';
declare const __WECHAT_AD_UNITS__:VideoUnits;
import {TestVideo,rewardedAds,makeReceiptId} from './rewarded-ads';
import type {AdScene,AdState,EconomyPresentation,Tool} from './view-model';
declare const __WECHAT_DEV_ADS__:boolean;
declare const __WECHAT_ENERGY__:boolean;
declare const __WECHAT_TRIAL54__:boolean;
import {CapturePractice,practiceCard} from './capture-practice';
import {trialClock} from './trial-report';
import {GameView} from './view';
import {GalleryImages} from './gallery-images';
import {gameClubWindowRect,HomeGameClub} from './game-club';
import {GameAudio} from './player-audio';
import {PresentationClock} from './presentation-clock';
import {ensureRuntimeCompatibility, readDisplay, wxStorage, firstLaunchEnvironment, firstLaunchStorage, type Touches, type WxPlatform} from './platform';
import {usesVisibleBonds} from '../../packages/visible-bonds/index.mjs';
import type {ViewAction, ViewModel, Screen, AnimalCard} from './view-model';

declare const __ZOO_REVIEW__:boolean;
declare const __ZOO_STAGE2_REVIEW__:boolean;
const zooReview=typeof __ZOO_REVIEW__!=='undefined'&&__ZOO_REVIEW__;
declare const wx: WxPlatform;
declare const __CLUB_AUDIO_CHECK__:boolean;
declare const __HOME_PERF__:boolean;
import {HOME_JUMP_MS} from './home-scene';
import {HomeFrameSample} from './home-frame-sample';
import {audioCheckText} from './club-audio-check';
const SOUND='animal-catcher.wechat.preferences.sound.v1';
const MUSIC='animal-catcher.wechat.preferences.music.v1';

function startGame(host:WxPlatform,review?:Review) {
  ensureRuntimeCompatibility();
  if(!review)host.onShareAppMessage?.(()=>({title:'口袋动物捕捉'}));
  // wx makes the first created canvas the screen. All textures use createImage.
  const canvas=review?.canvas??host.createCanvas();
  const ctx=canvas.getContext('2d');
  if (!ctx) throw Error('设备无法建立 Canvas 2D 画布。');
  const homeSample=typeof __HOME_PERF__!=='undefined'&&__HOME_PERF__?new HomeFrameSample():null;
  const measureNow=()=>typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now();
  const development=typeof __WECHAT_DEV_ADS__!=='undefined' && __WECHAT_DEV_ADS__;
  const enabled=typeof __WECHAT_ENERGY__==='undefined'?DEFAULT_CONFIG.energy.enabled:__WECHAT_ENERGY__;
  const reviewPrefix=typeof __ZOO_STAGE2_REVIEW__!=='undefined'&&__ZOO_STAGE2_REVIEW__?'zoo-stage2-review:':'zoo-stage1-art2:';
  const launchEnv=content210&&!review?(playerDiagnostics?'develop':firstLaunchEnvironment(host)):undefined;
  const storage=review?.storage??(launchEnv?firstLaunchStorage(host,launchEnv):
    wxStorage(host,zooReview?reviewPrefix:development?'test-0262:':''));
  const units=typeof __WECHAT_AD_UNITS__==='undefined'?{}:__WECHAT_AD_UNITS__;
  const adContext=wechatAdContext(host,development,units);
  const analytics=videoAnalytics(storage,development,makeReceiptId,WECHAT_GAME_VERSION,adContext);
  analytics.event('game_launch');
  host.onError?.(()=>analytics.event('client_error',{kind:'script'}));
  host.onUnhandledRejection?.(()=>analytics.event('client_error',{kind:'promise'}));
  const time=trialClock(storage);
  const session=new OperationsSession(stages,storage,{catalogAnimals:stages,
    content210,legacyFingerprints:content210?__LEGACY_LEVEL_DIGESTS__:undefined,
    reviewAnimals:zooReview?stages:undefined,
    onAdRecovery:(phase,receipt,challenge)=>{
      analytics.record(phase,receipt.scene,receipt.id,challenge,receipt.provider,{adUnitId:receipt.adUnitId,environment:receipt.environment??'unknown'});
    },
    onRescueSettlement:(summary,receipt)=>{
      analytics.record('rescue-'+summary.status,'revive',receipt.id,summary,receipt.provider,{adUnitId:receipt.adUnitId,environment:receipt.environment??'unknown'});
    },
    config:{...DEFAULT_CONFIG,
      energy:typeof __WECHAT_TRIAL54__!=='undefined'&&__WECHAT_TRIAL54__
        ?{...DEFAULT_CONFIG.energy,enabled,adAmount:1}
        :{...DEFAULT_CONFIG.energy,enabled},
      simulatedAds:development}
  });
  if(content210 && session.recoveryRequired){
    host.showModal?.({title:'进度已保护',content:session.notice||'无法安全读取存档，原记录已保留，请重新打开。',showCancel:false});
    return;
  }
  let adState:AdState='loading',adReady=false,adScene:AdScene='energy';
  const simulator=development?new TestVideo((state,ready)=>{adState=state;adReady=ready;invalidate();}):null;
  const native=development||review?null:wechatVideo(host,units,
    (scene,id)=>analytics.record('loaded',scene,id,session.challenge),
    (scene,id,detail)=>analytics.record('error',scene,id,session.challenge,'platform',{errorKind:detail.kind,errorPhase:detail.phase,errorCode:detail.code}));
  const adAdapter=simulator??native?.adapter??null;
  const ads=rewardedAds({dispatch:async action=>{
    const current=session.challenge;
    const attributed=action.type==='ad-begin'?{...action,...adContext(action.scene)}:action;
    const update=await session.adStore.dispatch(attributed);
    const id=String(action.id),receipt=update.state.ads[id];
    if(receipt){
      const phase=action.type==='ad-claim'?'rewarded':action.state;
      if(phase==='playing')adState='playing';
      if(simulator&&phase==='playing')analytics.record('loaded',receipt.scene,id,current);
      if(phase&&!update.result.alreadyClaimed)analytics.record(phase,receipt.scene,id,current,receipt.provider);
    }
    return update;
  }},adAdapter);
  const haptic=new HapticService(host,storage,measureNow);
  const audio=new GameAudio(host,Date.now,content210?storage.get:undefined);
  const animationTime=new PresentationClock();
  const practice=new CapturePractice(storage,analytics.event,makeReceiptId,()=>animationTime.now());
  try { audio.setEnabled(storage.get(SOUND)!=='off'); } catch { audio.setEnabled(true); }
  try { audio.setMusicEnabled(storage.get(MUSIC)!=='off'); } catch { audio.setMusicEnabled(true); }
  let screen:Screen='home',selectedId=stages[0].levelId;
  let toast=session.notice??'',toastUntil=Date.now()+4000;
  let visible=true,settling=false,frameId:number|null=null,toastTimer:ReturnType<typeof setTimeout>|undefined;
  const gameClub=new HomeGameClub(review?{}:host,()=>{
    if(screen==='home'){audio.leaveForGameClub();analytics.event('game_club_tap');}
  });
  let display=readDisplay(host);
  const realRanking=typeof __FRIEND_RANK_MODE__!=='undefined'&&__FRIEND_RANK_MODE__!=='off'&&launchEnv&&launchEnv!=='unverified'&&rankingChannelAllowed(__FRIEND_RANK_MODE__,host)
    ?new FriendRankingPage(host,storage,()=>formalScore(session.stats.collected,stages),stages.length,invalidate,false,launchEnv):null;
  const ranking=realRanking??(typeof __FRIEND_RANK_PROBE__!=='undefined'&&__FRIEND_RANK_PROBE__
    ?new RankingProbe(host as RankProbeHost,()=>formalScore(session.stats.collected,stages),invalidate):null);
  const requestFrame=(cb:()=>void):number=> typeof requestAnimationFrame==='function'?requestAnimationFrame(cb):setTimeout(cb,16) as unknown as number;
  const cancelFrame=(id:number)=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(id):clearTimeout(id);
  const images=new GalleryImages(host,invalidate);
  const view=new GameView(ctx,path=>images.get(path),(cue,lastCompletion)=>{audio.play(cue);if(cue==='full'&&screen==='play'&&(!lastCompletion||(practice.game??session).outcome!=='win'))haptic.event('BALL_COMPLETED');},
    (width,height)=>host.createOffscreenCanvas?.({type:'2d',width,height})??null,path=>images.status(path));
  let modalBase:NonNullable<ViewModel['modalBase']>='home',categoryId='',adReturn:NonNullable<ViewModel['adReturn']>='energy',exitTo:Screen='levels';
  let earnedTool:{tool:Tool;turn:{id:string;revision:number}}|null=null;
  let cachedEconomy:EconomyPresentation|undefined,cachedLedger:unknown,tick=-1;
  let countdown:ReturnType<typeof setTimeout>|undefined;
  let hintColumn:number|null=null;
  let pinnedId:string|undefined;
  let cards:AnimalCard[]=[],lastCompleted:string[]|null=null,lastCollected:string[]|null=null;
  let appliedWidth=0,appliedHeight=0;
  function resize(schedule=true){
    display=readDisplay(host);
    const {width,height}=display.view,px=Math.round(width*display.dpr),py=Math.round(height*display.dpr);
    if(appliedWidth!==width||appliedHeight!==height||canvas.width!==px||canvas.height!==py){
      canvas.width=px;canvas.height=py;ctx!.scale(px/width,py/height);
      appliedWidth=width;appliedHeight=height;
    }
    if(schedule)invalidate();
  }
  function model():ViewModel {
    const stats=session.stats;
    const pinned=content210&&session.entry&&session.entry.version!==stages.find(s=>s.levelId===session.entry!.levelId)?.version?session.entry:null;
    if(stats.completed!==lastCompleted||stats.collected!==lastCollected||pinnedId!==pinned?.levelId){
      pinnedId=pinned?.levelId;
      const completed=new Set(stats.completed),collected=new Set(stats.collected);
      cards=stages.map((stage,i)=>({...stage,...(pinned?.levelId===stage.levelId?{level:pinned.level}:{}),portrait:stage.collection,description:stage.caption,
        unlocked:content210?session.isUnlocked(stage.levelId):zooReview||i===0||completed.has(stage.levelId)||completed.has(stages[i-1].levelId),
        completed:completed.has(stage.levelId),collected:collected.has(stage.animalId)}));
      if(realRanking&&stats.collected!==lastCollected)realRanking.observe(formalScore(stats.collected,stages));
      lastCompleted=stats.completed;lastCollected=stats.collected;
    }
    const second=Math.floor(Date.now()/1000);
    if(!cachedEconomy||cachedLedger!==session.economy||tick!==second){
      const presentation=session.presentation();
      cachedEconomy=native?.adapter.unavailable?.('revive')&&session.rescuePending
        ?{...presentation,rescue:{...presentation.rescue,available:false,reason:presentation.rescue.reason||'广告暂不可用，可放弃本次挑战。'}}
        :presentation;
      cachedLedger=session.economy;tick=second;
    }
    const board=practice.game??session;
    const gameClubShown=gameClub.sync(visible && screen==='home'&&!view.transitioning?gameClubWindowRect(display.view):null);
    return {haptics:haptic.enabled,gameClubShown,practice:practice.game?{card:practiceCard,step:practice.step,book:practice.origin==='book',resumeOther:!!session.resumeLevelId&&session.resumeLevelId!==stages[0].levelId}:undefined,canExportAds:playerDiagnostics&&(!!homeSample||(typeof __CLUB_AUDIO_CHECK__!=='undefined'&&__CLUB_AUDIO_CHECK__)||typeof host.setClipboardData==='function'),immutableRuntime:true,visibleBondPolicy:usesVisibleBonds(session.entry?.level.rules.bondPolicy),economy:practice.game?undefined:cachedEconomy,modalBase,categoryId,adState,adReady,adScene,adReturn,toolEnabled,screen,selectedId,runtime:board.runtime,inventory:stats.inventory,firstCatch:session.firstCatch,
      canSelect:(column,row)=>board.canSelect(column,row),grabMode:session.grabMode,resumable:session.resumable,resumeLevelId:session.resumeLevelId,sound:audio.enabled,
      lastAnimalId:stats.collected[stats.collected.length-1],hintColumn:practice.game&&practice.step===0?practice.recommended:hintColumn,music:audio.musicEnabled,toast:Date.now()<toastUntil?toast:'',cards};
  }
  let heartbeat:ReturnType<typeof setInterval>|undefined;
  function syncTracking(){
    const running=visible&&!ads.busy&&screen!=='advert';
    time.setRunning(running);
    if(running&&heartbeat===undefined)heartbeat=setInterval(time.snapshot,30000);
    if(!running&&heartbeat!==undefined){clearInterval(heartbeat);heartbeat=undefined;}
  }
  let offer:AdScene|undefined;
  const visibleToolOffers=new Set<Tool>();
  // An idle home uses 30 scheduled paints/sec. A tap uses consecutive native
  // animation frames until the jump lands. Battle scheduling stays independent.
  const homePeriod=1000/30;
  let nextHomePaint=0,animateJumpUntil=0;
  let homeFramePending=false;
  let homeModel:ViewModel|undefined;
  function stopHomeMotion(){
    if(homeFramePending&&frameId!==null){cancelFrame(frameId);frameId=null;}
    homeFramePending=false;homeModel=undefined;nextHomePaint=0;animateJumpUntil=0;homeSample?.pause();
  }
  function scheduleHomeMotion(){
    if(!visible||screen!=='home'||frameId!==null)return;
    homeFramePending=true;
    frameId=requestFrame(()=>{
      frameId=null;homeFramePending=false;
      if(!visible||screen!=='home')return;
      const now=animationTime.now();
      if(now>=animateJumpUntil&&now+2<nextHomePaint&&nextHomePaint-now<=homePeriod+2){
        scheduleHomeMotion();return;
      }
      if(now+2>=nextHomePaint||nextHomePaint-now>homePeriod+2){
        nextHomePaint=Math.abs(now-nextHomePaint)<homePeriod?nextHomePaint+homePeriod:now+homePeriod;
      }
      redraw(true);
    });
  }
  function redraw(onlyMotion=false){
    if(!visible)return;
    if(ranking?.opened){
      stopHomeMotion();gameClub.sync(null);ranking.draw(ctx!,display.view,display.dpr);
      // Only the open data domain knows when it has drawn. Blit its pixels while visible.
      if(ranking.needsSharedCanvasFrames&&!rankingFrame)rankingFrame=setTimeout(()=>{rankingFrame=undefined;invalidate();},100);
      return;
    }
    const now=animationTime.now();
    // The engine has committed the turn. Present its final flight and exit before opening the result.
    images.beginFrame();
    const cached=onlyMotion&&screen==='home'&&!view.transitioning&&homeModel;
    const data=cached||model();
    const start=homeSample&&screen==='home'?measureNow():0;
    const wasTransitioning=view.transitioning;
    haptic.setActive(visible&&!animationTime.paused&&(screen==='play'||screen==='win'));
    let animating=view.draw(data,display.view,now);
    if(ranking&&screen==='home'&&!view.transitioning)ranking.draw(ctx!,display.view,display.dpr);
    if(view.transitioning)gameClub.sync(null);
    if(screen==='home')homeSample?.frame(start,measureNow());
    if(screen==='home'){homeModel=view.transitioning||wasTransitioning?undefined:data;scheduleHomeMotion();}else stopHomeMotion();
    if(cached){images.endFrame();return;}
    if(settling&&!animationTime.paused&&!view.effectsActive(now)){
      settling=false;
      screen=practice.game?(practice.game.outcome==='win'?'win':'lose'):session.outcome==='win'?'win':session.rescuePending?'rescue':'lose';
      if(screen==='win')haptic.event('LEVEL_COMPLETED');else haptic.setActive(false);
      audio.play(screen==='win'?'win':'lose');
      if(screen==='win'&&!practice.game&&session.firstCatch)audio.play('unlock');
      animating=view.draw(model(),display.view,now);
    }
    if(screen==='play')haptic.capture(view.flyingPixels);haptic.flush();
    images.endFrame();
    const scene=practice.game?undefined:screen==='energy'?'energy':screen==='rescue'?'revive':undefined;
    if(scene!==offer){
      offer=scene;
      if(scene){analytics.record('exposure',scene,null,session.challenge);native?.preload(scene);}
      else if(!ads.busy)native?.discard();
    }
    for(const tool of TOOLS){
      const offered=screen==='play'&&!practice.game&&data.inventory[tool]===0&&toolEnabled(tool);
      if(offered&&!visibleToolOffers.has(tool)){
        visibleToolOffers.add(tool);analytics.record('exposure',tool,null,session.challenge);
      }else if(!offered)visibleToolOffers.delete(tool);
    }
    const overBattle=['advert','settings','energy'].includes(screen)&&modalBase==='play';
    audio.setScene(overBattle||['play','rescue','exit-confirm'].includes(screen)||screen==='advert'&&(adReturn==='rescue'||adReturn==='play')?'battle':'home');
    if(!practice.game&&!countdown&&(['home','levels','album','play','energy'].includes(screen))&&cachedEconomy?.energy.enabled&&cachedEconomy.energy.remainingMs>0){
      countdown=setTimeout(()=>{countdown=undefined;invalidate();},1000);
    }
    if((animating||settling)&&!animationTime.paused)invalidate();
  }
  function invalidate(){
    if(homeFramePending&&frameId!==null){cancelFrame(frameId);frameId=null;homeFramePending=false;}
    if(visible&&frameId===null)frameId=requestFrame(()=>{frameId=null;redraw();});
  }
  function note(text:string) {
    toast=text;toastUntil=Date.now()+2700;
    clearTimeout(toastTimer);toastTimer=setTimeout(invalidate,2750);
  }
  function startPractice(origin:'first'|'book',retry=false){
    haptic.newSession();audio.beginChallenge();
    if(retry)practice.retry();else practice.start(origin);
    hintColumn=null;toast='';settling=false;modalBase='home';screen='play';view.resetEffects();
  }
  function exitPractice(skip:boolean){
    if(!(skip?practice.skip():practice.confirmCompletion())){note('体验状态保存失败，请重试');return;}
    if(skip&&practice.origin==='book'){practice.close();leave('home');return;}
    const resumeOther=!!session.resumeLevelId&&session.resumeLevelId!==stages[0].levelId;
    const result=resumeOther?session.resume():session.start(stages[0].levelId);
    if(!result.ok){note(result.message);return;}
    if(!resumeOther)practice.formalEntered();
    practice.close();enter(result);
  }
  function enter(action:ActionResult){
    if(!action.ok){
      if(action.message.includes('体力不足')){modalBase=screen==='levels'?'levels':'home';screen='energy';}
      note(action.message);return;
    }
    haptic.newSession();audio.beginChallenge();
    hintColumn=null;selectedId=session.entry!.levelId;screen=session.rescuePending?'rescue':session.outcome==='lose'?'lose':'play';settling=false;toast='';view.resetEffects();
  }
  function leave(target:Screen){
    haptic.setActive(false);haptic.newSession();audio.stopVictory();
    if(target==='home')view.resetHomeSelection();
    session.home();modalBase='home';settling=false;view.resetEffects();toast='';screen=target;
  }
  function toolEnabled(tool:Tool):boolean {
    const active=session.challenge,runtime=session.runtime,now=animationTime.now();
    if(screen!=='play'||!visible||settling||practice.game||!runtime||!active||
      (active.status!=='playing'&&active.status!=='revived')||view.netBusy(now))return false;
    if((tool==='extra'||tool==='net')&&view.effectsActive(now))return false;
    return !session.toolUnavailable(tool,view.freeSlots(runtime,now));
  }
  function useTool(tool:Tool,turn?:{id:string;revision:number}):void {
    if(!toolEnabled(tool)||!session.runtime){
      if(turn)note('道具已存入库存');
      return;
    }
    const now=animationTime.now();
    const before=session.runtime;
    const free=view.freeSlots(before,now);
    const result=turn?session.toolForTurn(tool,turn,free):session.tool(tool,free);
    if(!result.ok){note(result.message);return;}
    hintColumn=null;toast='';
    if(tool==='undo'||tool==='net')haptic.discardPending();
    if(tool!=='grab')haptic.event('PROP_USED');
    if(tool==='undo')view.resetEffects();
    if(result.net)view.animateNet(result.net.pixels,result.net.color,now,before,session.runtime,result.events);
    view.animate(result.events,now);
    audio.play('tool');
    if(result.message)note(result.message);
    if(session.outcome==='win'||session.outcome==='lose')settling=true;
  }
  function useEarnedTool(){
    if(!earnedTool||!visible)return;
    const {tool,turn}=earnedTool;
    earnedTool=null;
    useTool(tool,turn);
  }
  async function showAd(scene:AdScene){
    if(practice.game||ads.busy||screen==='advert')return;
    const tool=scene==='energy'||scene==='revive'?undefined:scene;
    if(tool){
      if(!toolEnabled(tool)||!session.runtime||!session.canOfferToolAd(tool,view.freeSlots(session.runtime,animationTime.now())))return;
    }else if(scene==='energy'?screen!=='energy':screen!=='rescue')return;
    const requestId='ad-'+makeReceiptId(),challenge=session.challenge;
    const turn=tool&&challenge?{id:challenge.id,revision:challenge.revision}:null;
    analytics.record('click',scene,requestId,challenge);
    analytics.record('request',scene,requestId,challenge);
    const disabled=native?.adapter.unavailable?.(scene);
    if(disabled){analytics.record('unavailable',scene,requestId,challenge);note(disabled);invalidate();return;}
    haptic.setActive(false);
    adScene=scene;adReturn=tool?'play':scene==='energy'?'energy':'rescue';adState='loading';adReady=false;
    if(adAdapter){animationTime.pause('advert');audio.setAdvertActive(true);}
    screen='advert';syncTracking();invalidate();
    try{
      const result=await ads.show(scene,challenge,requestId);
      screen=adReturn;
      if(result.status==='rewarded'){
        if(scene==='revive'){screen='play';view.resetEffects();note('救援成功');}
        else if(scene==='energy')note('体力已补充');
        else if(tool&&turn)earnedTool={tool,turn};
      }else note(result.message??(result.status==='closed'?'完整观看视频后可获得奖励。':native?.failure??'视频加载失败，请稍后重试。'));
    }catch(error){
      analytics.record('error',scene,requestId,challenge,undefined,{errorKind:'transaction',errorPhase:'settlement'});
      screen=adReturn;note(error instanceof Error?error.message:'奖励保存失败，请重试');
    }
    finally{if(adAdapter){animationTime.resume('advert');audio.setAdvertActive(false);}haptic.setActive(visible&&screen==='play');useEarnedTool();syncTracking();invalidate();}
  }
  function go(target:Screen){
    if(screen==='play'||screen==='settings'&&modalBase==='play'){
      exitTo=target;modalBase='play';screen='exit-confirm';return;
    }
    leave(target);
  }
  function handle(action:ViewAction){
    // The native video owns input until its close callback. A trailing tap must not cancel it.
    if(screen==='advert'&&native?.nativeOverlay)return;
    if(settling||ads.busy&&(screen!=='advert'||!['close-ad','back','sim-complete','sim-close','sim-fail'].includes(action.type)))return;
    if(!['pick','tool','sound','pet'].includes(action.type))audio.play('click');
    switch(action.type){
      case 'cycle-animal':view.cycle(action.direction);break;
      case 'pet':{
        const now=animationTime.now();
        if(view.pet(now)){animateJumpUntil=now+HOME_JUMP_MS;audio.play('click');}
        break;
      }
      case 'export-ad-events':
        if(!playerDiagnostics)break;
        if(homeSample){host.showModal?.({title:'首页真机绘制采样',content:homeSample.report(),showCancel:false});break;}
        if(typeof __CLUB_AUDIO_CHECK__!=='undefined' && __CLUB_AUDIO_CHECK__){
          host.showModal?.({title:'游戏圈声音诊断',content:audioCheckText(audio.clubAudioReport(),audio.musicEnabled,audio.enabled),showCancel:false});break;
        }
        void analytics.exportData('json').then(events=>{
          const timing=time.snapshot();
          const data={format:'pocket-animal-trial',version:1,build:WECHAT_GAME_VERSION,scope:development?'internal':'official',
            gameClubAudio:{revision:2,musicEnabled:audio.musicEnabled,effectsEnabled:audio.enabled,events:audio.clubAudioReport()},timing,gameplay:session.testHistory(timing.since),events};
          const feedback=(message:string)=>{note(message);invalidate();};
          host.setClipboardData?.({data:JSON.stringify(data),success:()=>feedback('测试记录已复制'),fail:()=>feedback('复制失败，请重试')});
        }).catch(()=>{note('导出失败，请重试');invalidate();});
        break;
      case 'haptics':try{haptic.setEnabled(!haptic.enabled);}catch{note('震动设置保存失败，请重试。');}break;
      case 'music': {
        const enabled=!audio.musicEnabled;
        try{storage.set(MUSIC,enabled?'on':'off');audio.setMusicEnabled(enabled);}
        catch{note('音乐设置保存失败，请重试。');}
        break;
      }
      case 'hint': {
        if(view.effectsActive(animationTime.now())||session.grabMode)break;
        hintColumn=session.firstLegalColumn();
        note(hintColumn===null?'当前没有可选的球':'金框标出当前可选的球');break;
      }
      case 'settings':case 'rules':case 'energy':
        if(screen==='home'||screen==='play'||screen==='levels'||screen==='album'){modalBase=screen;screen=action.type;}
        break;
      case 'rewards':modalBase='album';screen='rewards';break;
      case 'chapter':view.chooseChapter(action.categoryId);break;
      case 'category':categoryId=action.categoryId;break;
      case 'claim-milestone':{const result=session.claimMilestone(action.id);note(result.message||'已领取图鉴奖励');break;}
      case 'ad':void showAd(action.scene);break;
      case 'close-ad':case 'sim-close':ads.cancel();break;
      case 'sim-complete':simulator?.choose('complete');break;
      case 'sim-fail':simulator?.choose('fail');break;
      case 'rescue-exit':{
        if(screen!=='rescue')break;
        const settled=session.abandonRescue();if(!settled.ok){note(settled.message);break;}
        screen='lose';
        if(action.destination==='home')leave('home');else enter(session.retry());
        break;
      }
      case 'abandon':{
        const result=session.abandonRescue();
        if(!result.ok){note(result.message);break;}
        screen='lose';break;
      }
      case 'confirm-exit':{
        const result=session.exitChallenge();
        if(!result.ok){note(result.message);break;}
        leave(exitTo);break;
      }
      case 'cancel-exit':screen='play';break;
      case 'locate':view.locateCurrent();break;
      case 'sound': {
        const enabled=!audio.enabled;
        try{storage.set(SOUND,enabled?'on':'off');audio.setEnabled(enabled);if(enabled)audio.play('tap');}
        catch{note('声音设置保存失败，请重试。');}
        break;
      }
      case 'practice-book':if(screen==='rules')startPractice('book');break;
      case 'practice-skip':if(practice.game)exitPractice(true);break;
      case 'practice-formal':if(practice.game?.outcome==='win')exitPractice(false);break;
      case 'practice-home':practice.close();leave('home');break;
      case 'start':
        if(!zooReview&&screen==='home'&&practice.shouldOffer(session.hasFormalProgress))startPractice('first');
        else enter(session.start(action.levelId));
        break;
      case 'resume': enter(session.resume());break;
      case 'retry':if(practice.game)startPractice(practice.origin,true);else enter(session.retry());break;
      case 'next': {
        const index=stages.findIndex(s=>s.levelId===session.entry?.levelId);
        if(index>=0&&index+1<stages.length)enter(session.start(stages[index+1].levelId));else leave('home');
        break;
      }
      case 'back':
        if(screen==='advert'){ads.cancel();break;}
        if(screen==='exit-confirm'){screen='play';break;}
        if(screen==='rescue')break;
        if(['energy','rewards','settings','rules'].includes(screen)){screen=modalBase;break;}
        go(screen==='detail'?'album':screen==='play'?'levels':'home');break;
      case 'home': case 'levels': case 'album': go(action.type);break;
      case 'detail': selectedId=action.animalId;screen='detail';toast='';break;
      case 'tool':{
        if(!toolEnabled(action.tool))break;
        // The touch must end on the same labelled action that the player pressed.
        if(action.watch){
          if(session.stats.inventory[action.tool]===0)void showAd(action.tool);
        }else if(session.stats.inventory[action.tool]>0)useTool(action.tool);
        break;
      }
      case 'pick': {
        if(screen!=='play'||view.netBusy(animationTime.now()))return;
        const board=practice.game??session;
        const before=board.runtime;
        if(!before||!view.hasRoom(before,action.column,action.row,animationTime.now()))return;
        const usingGrab=!practice.game&&session.grabMode;
        const result=practice.game?practice.pick(action.column,action.row):session.pick(action.column,action.row);
        if(!result.ok){
          const ball=before.queue[action.column]?.[action.row];
          let detail='';
          if(ball?.bond!=null&&before){
            for(const [col,balls] of before.queue.entries()){
              const row=balls.findIndex(b=>b.id===ball.bond&&b.bond===ball.id);
              if(row>=0){detail='伙伴在第'+(col+1)+'列第'+(row+1)+'排，需双列首位及两空槽';break;}
            }
          }
          note(detail||result.message);break;
        }
        hintColumn=null;toast='';
        if(board.runtime)view.animatePick(before,board.runtime,result.events,animationTime.now());
        const paired=board.runtime&&before.queue.flat().length-board.runtime.queue.flat().length===2;
        haptic.event(usingGrab?'PROP_USED':paired?'BOND_SELECTED':'BALL_SELECTED');
        audio.play(paired?'bond':'tap');
        if(result.message)note(result.message);
        if(board.outcome==='win'||board.outcome==='lose')settling=true;
        break;
      }
    }
    // Update hit regions before a second tap; animation frames render independently.
    redraw();
  }
  function hit(x:number,y:number){
    return view.hit(x,y);
  }
  let touch:{id:number;x:number;y:number;lastX:number;lastY:number;key:string;dragged:boolean;tabs?:boolean}|null=null;
  let rankingFrame:ReturnType<typeof setTimeout>|undefined;
  let rankingTouch:{id:number;target:string;y:number;lastY:number;dragged:boolean}|undefined;
  host.onTouchStart((event:Touches)=>{
    rankingTouch=undefined;
    if(!visible||view.transitioning||event.touches.length!==1){touch=null;return;}
    audio.unlock();
    images.retryVisible();
    const point=event.touches[0];
    if(ranking&&screen==='home'){
      const target=ranking.hit(point.clientX,point.clientY);
      if(target){touch=null;rankingTouch={id:point.identifier,target,y:point.clientY,lastY:point.clientY,dragged:false};return;}
    }
    touch={id:point.identifier,x:point.clientX,y:point.clientY,lastX:point.clientX,lastY:point.clientY,key:JSON.stringify(hit(point.clientX,point.clientY)),dragged:false};
  });
  host.onTouchMove?.(event=>{
    if(realRanking?.opened&&rankingTouch){
      const gesture=rankingTouch,point=event.touches[0];
      if(event.touches.length!==1||point.identifier!==gesture.id){rankingTouch=undefined;return;}
      if(!gesture.dragged&&Math.abs(gesture.y-point.clientY)<6)return;
      gesture.dragged=true;
      if(gesture.target==='scroll')realRanking.scroll(gesture.lastY-point.clientY);
      gesture.lastY=point.clientY;return;
    }
    if(!touch||event.touches.length!==1)return;
    const point=event.touches[0];
    if(point.identifier!==touch.id||!(screen==='levels'||screen==='album'||screen==='rewards'))return;
    if(!touch.dragged){
      const dx=Math.abs(point.clientX-touch.x),dy=Math.abs(point.clientY-touch.y);
      const tabs=screen!=='rewards'&&view.isTabStrip(touch.x,touch.y);
      if((tabs?Math.max(dx,dy):dy)<7)return;
      touch.tabs=tabs&&dx>dy;
      touch.dragged=true;
    }
    if(touch.tabs?view.scrollTabsBy(touch.lastX-point.clientX):view.scrollBy(touch.lastY-point.clientY))invalidate();
    touch.lastX=point.clientX;
    touch.lastY=point.clientY;
  });
  host.onTouchEnd(event=>{
    if(ranking&&rankingTouch){
      const start=rankingTouch;rankingTouch=undefined;
      const point=Array.from(event.changedTouches).find(t=>t.identifier===start.id);
      if(!start.dragged&&visible&&screen==='home'&&!view.transitioning&&!event.touches.length&&point&&ranking.hit(point.clientX,point.clientY)===start.target){
        ranking.act(start.target);
        if(!ranking.opened){clearTimeout(rankingFrame);rankingFrame=undefined;homeModel=undefined;}
      }
      return;
    }
    const down=touch;touch=null;
    if(down?.tabs&&view.finishTabScroll())invalidate();
    if(visible&&down?.dragged&&frameId!==null){cancelFrame(frameId);frameId=null;redraw();}
    if(!visible||!down||down.dragged||event.touches.length)return;
    const point=Array.from(event.changedTouches).find(t=>t.identifier===down.id);
    if(point&&screen==='home'&&down.key===JSON.stringify({type:'pet'})){
      const dx=point.clientX-down.x,dy=point.clientY-down.y;
      if(Math.abs(dx)>28&&Math.abs(dx)>Math.abs(dy)*1.4){view.cycle(dx<0?1:-1);invalidate();return;}
    }
    if(!point||Math.hypot(point.clientX-down.x,point.clientY-down.y)>22)return;
    const action=hit(point.clientX,point.clientY);
    if(!action||JSON.stringify(action)!==down.key)return;
    audio.unlock();
    handle(action);
  });
  host.onTouchCancel(()=>{
    if(touch?.tabs&&view.finishTabScroll())invalidate();
    touch=null;rankingTouch=undefined;
  });
  host.onHide(()=>{
    native?.setForeground(false);
    rankingTouch=undefined;clearTimeout(rankingFrame);rankingFrame=undefined;ranking?.visibility(false);
    haptic.setActive(false);stopHomeMotion();
    gameClub.sync(null);
    if(touch?.tabs)view.finishTabScroll();
    images.hide();
    visible=false;view.interruptTransition();syncTracking();analytics.event('game_background');touch=null;animationTime.pause('background');if(simulator||(!native?.nativeOverlay&&adState==='loading'))ads.cancel();if(!ads.busy)native?.discard();clearTimeout(countdown);countdown=undefined;
    if(frameId!==null){cancelFrame(frameId);frameId=null;}
    audio.hide(screen==='home');
  });
  host.onShow(()=>{native?.setForeground(true);animationTime.resume('background');visible=true;syncTracking();analytics.event('game_foreground');images.resume();resize();ranking?.visibility(true);audio.show(screen==='home');haptic.setActive(!ads.busy&&(screen==='play'||screen==='win'));useEarnedTool();});
  host.onMemoryWarning?.(()=>{view.interruptTransition();images.trim();audio.trim();view.releaseResources();invalidate();});
  host.onWindowResize?.(()=>{touch=null;view.interruptTransition();resize();});
  if(review?.direct)enter(session.start(review.direct));
  resize(false);redraw();syncTracking();
}
const reviewLauncher=local210?chooseStage:null;
try{
  if(reviewLauncher){ensureRuntimeCompatibility();reviewLauncher(wx,stages,review=>startGame(wx,review));}
  else startGame(wx);
}catch(error){
  if(typeof __WECHAT_DEV_ADS__!=='undefined'&&__WECHAT_DEV_ADS__)console.error('口袋动物捕捉启动失败',error);
  wx.showModal?.({title:'启动失败',content:'请重新打开小游戏。',showCancel:false});
}
