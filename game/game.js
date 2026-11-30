import './operations.css';
import './player-save.css';
import {mountPlayerSave} from './player-save-ui.mjs';
import {DATABASE,EXPERT_DATABASE} from '../packages/operations/player-store.mjs';
import {analyticsFor,installAnalyticsLifecycle} from './analytics.mjs';
import './polish.css';
import './cartoon-gallery.css';
import {confirmSelection,playableSlots} from './capture-turn.mjs';
import {browserFeedback} from './browser-feedback.mjs';
import {createFeedback,flightFrames} from './feedback.mjs';
import {browserRewardedAds} from './browser-ads.mjs';
import {createEconomyUI} from './economy-ui.mjs';
import {confirmRuntime,planRescue,settleRuntime} from '../packages/runtime-rescue/index.mjs';
import {campaignStorage} from './scoped-storage.mjs';
import {loadCampaign} from './campaign.mjs';
import {publicPlayer,bundledPlayer,usesOnlineContent} from './content-mode.mjs';
import {confirmCaptures,createCaptureAnimator} from './capture-animation.mjs';
import {createRules} from '../packages/core/index.js';
import {loadCatalog,assertLevel} from '../packages/level-format/index.js';
import {loadLegacyStorage,saveProgress as persistProgress,saveInventory as persistInventory,exportSave,importSave} from '../packages/storage/index.js';
if(publicPlayer && 'serviceWorker' in navigator){
 window.playerWorkerRegistration=navigator.serviceWorker.register(new URL('./player-sw.js',document.baseURI),{scope:'./',updateViaCache:'none'}).catch(()=>{});
}
const isPreview=!publicPlayer && new URLSearchParams(location.search).get('preview')==='1';
const isHistory=!publicPlayer && new URLSearchParams(location.search).get('history')==='1',isOfficial=!isPreview&&!isHistory;
let campaign=null,usedTools=false;
let economy=null,operationPending=false,rescueSlots=[null,null],completedBalls=[];
const inspection=new URLSearchParams(location.search).get('diagnostics')==='1';let animationAudit={peakBalls:0,peakParticles:0,duplicatePixels:0,events:[],observations:[]};
function inspectRuntime(){if(!inspection||!grid)return;let out=document.getElementById('runtimeInspection');if(!out){const details=document.createElement('details');details.append(Object.assign(document.createElement('summary'),{textContent:'运行状态（验收）'}));out=document.createElement('pre');out.id='runtimeInspection';details.append(out);document.querySelector('main').append(details);}out.textContent=JSON.stringify({scope:isOfficial?'official':isPreview?'preview':'history',levelId:levelData[level].id,epoch,grid,queue,slots,rescueSlots,active,arrivals,done,bondsActivated,animationAudit,session:economy?.session,economy:economy?.view.state});}
const memory=new Map();
const fallbackStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key)};
let legacyStorage;try{legacyStorage=window.localStorage;}catch{legacyStorage=fallbackStorage;}
// Existing tool counts/audio settings keep their original formats in a new namespace.
// Neither preview nor history mode can write these campaign values.
const internalTest=isOfficial && new URLSearchParams(location.search).get('campaign')==='internal' && (!publicPlayer||bundledPlayer);
const browserStorage=campaignStorage(legacyStorage,fallbackStorage,isOfficial,internalTest);
// Preview has its own in-memory inventory/progress and cannot write campaign saves.
const gameStorage=isPreview?fallbackStorage:browserStorage;
if(isOfficial && !internalTest) {
 const edition=new URLSearchParams(location.search).get('campaign');
 const bundled=publicPlayer || usesOnlineContent(location.search) || edition==='expert100' || edition==='expert100-v2';
 const ready=await mountPlayerSave({databaseName:bundled?EXPERT_DATABASE:DATABASE,storage:legacyStorage});
 if(!ready)await new Promise(()=>{}); // Recovery controls own the page until the player restores and reloads.
}
let levelData;
try {
 if(isOfficial){if(publicPlayer||usesOnlineContent(location.search)){const startButton=document.getElementById('frontStart');startButton.disabled=true;startButton.textContent=bundledPlayer?'正在载入关卡…':'正在校验在线关卡与素材…';}campaign=await loadCampaign();levelData=campaign.entries.map(e=>e.level);}
 else levelData=isPreview?[assertLevel(JSON.parse(sessionStorage.getItem('animal-catcher-editor-preview')||'null'))]:await loadCatalog(new URL('../levels/index.json',location.href));
}catch(error){
 const panel=document.createElement('div');panel.style.cssText='position:fixed;inset:0;z-index:99999;background:#fff;padding:48px;font:18px/1.8 sans-serif;white-space:pre-wrap';
 panel.textContent='关卡加载失败\n'+error.message;
 if(publicPlayer||usesOnlineContent(location.search)){const retry=document.createElement('button');retry.textContent=bundledPlayer?'重新载入':'重新连接';retry.onclick=()=>location.reload();panel.append(document.createElement('br'),retry);}
 else panel.append('\n请使用 npm run dev 启动，并检查 levels JSON 文件。');
 document.body.append(panel);throw error;
}
const analytics=analyticsFor(campaign?.internalTest?'internal':isOfficial?'official':isPreview?'preview':'history');
const levels=levelData.map((l,i)=>campaign?.entries[i].name??l.name),palettes=levelData.map(l=>l.palette),animalEmoji=levelData.map(l=>l.emoji);
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rules;


// V0.12: synthesized mechanical capture audio, no external assets.
let audioCtx, audioBus, soundOn=true;
try { soundOn=gameStorage.getItem('captureSound')!=='off'; } catch(e){}
function unlockAudio(){try{if(!audioCtx){audioCtx=browserFeedback.openAudio();if(!audioCtx)return;audioBus=audioCtx.createGain();audioBus.gain.value=soundOn?.65:0;const limiter=audioCtx.createDynamicsCompressor();audioBus.connect(limiter);limiter.connect(audioCtx.destination);}if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});}catch(e){}}
function tone(f,g,d,v,type='sine',delay=0){if(!soundOn||!audioCtx||!audioBus)return;try{let t=audioCtx.currentTime+delay,o=audioCtx.createOscillator(),a=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(g,t+d);a.gain.setValueAtTime(.0001,t);a.gain.exponentialRampToValueAtTime(v,t+.009);a.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(a);a.connect(audioBus);o.start(t);o.stop(t+d+.015);}catch(e){}}
function playGameTone(k){switch(k){case 'click':tone(950,420,.055,.09,'triangle');break;case 'land':tone(250,100,.095,.13,'triangle');tone(1300,650,.04,.035);break;case 'open':tone(180,780,.19,.08,'triangle');break;case 'suck':{let f=350+Math.random()*130;tone(f,1200,.15,.035,'sine');break;}case 'hit':tone(740+Math.random()*160,420,.055,.04,'triangle');break;case 'close':tone(440,140,.10,.085,'triangle');break;case 'full':tone(260,90,.13,.15,'triangle');tone(660,880,.13,.075,'sine',.06);break;case 'win': [523,659,784,1047].forEach((f,i)=>tone(f,f,.26,.09,'sine',i*.105));break;case 'warning':tone(720,580,.15,.055,'triangle');tone(690,570,.15,.05,'triangle',.17);break;case 'danger':tone(510,350,.22,.075,'sawtooth');tone(490,330,.22,.07,'sawtooth',.26);break;case 'fail':tone(330,110,.30,.08,'triangle');break;case 'bond':tone(590,700,.075,.08,'triangle');tone(830,970,.11,.065,'sine',.045);break;case 'unlock':[880,1175,1480].forEach((f,i)=>tone(f,f,.17,.06,'sine',.46+i*.08));break;}}
const feedback=createFeedback({storage:gameStorage,clock:browserFeedback.clock,playTone:playGameTone,
 vibrate:browserFeedback.vibrate});
function sfx(event){feedback.play(event);}
const hapticButton=document.getElementById('vibrationToggle');
function showHaptics(){hapticButton.textContent='震动反馈：'+(feedback.haptics?'开':'关');hapticButton.setAttribute('aria-pressed',String(feedback.haptics));}
hapticButton.onclick=()=>{feedback.setHaptics(!feedback.haptics);showHaptics();};
showHaptics();
function updateSound(){const b=document.getElementById('sound');b.textContent=soundOn?'音效：开':'音效：关';b.setAttribute('aria-pressed',String(soundOn));}
document.getElementById('sound').onclick=()=>{soundOn=!soundOn;try{gameStorage.setItem('captureSound',soundOn?'on':'off');}catch(e){}unlockAudio();if(audioBus)audioBus.gain.setTargetAtTime(soundOn?.65:0,audioCtx.currentTime,.015);updateSound();if(soundOn)sfx('click');};updateSound();

// V0.22.4: embedded original 30-second homepage BGM, independent from sound effects.
// Browsers require a user gesture before sound can start; the first homepage tap unlocks it.
const homeBgm=document.getElementById('homeBgm');
let musicOn=true, musicFade=0;
try{musicOn=gameStorage.getItem('captureHomeMusic')!=='off';}catch(e){}
const MUSIC_LEVEL=.24;
function updateMusic(){let b=document.getElementById('frontMusic');b.textContent=musicOn?'♫ 音乐开':'♫ 音乐关';b.setAttribute('aria-pressed',String(musicOn));b.setAttribute('aria-label',musicOn?'关闭首页音乐':'开启首页音乐');}
function fadeHomeMusic(to,ms=420,pauseWhenQuiet=false){
 cancelAnimationFrame(musicFade);const from=homeBgm.volume,begin=performance.now();
 function frame(now){let t=Math.min(1,(now-begin)/Math.max(1,ms));homeBgm.volume=Math.max(0,Math.min(1,from+(to-from)*(t*t*(3-2*t))));if(t<1){musicFade=requestAnimationFrame(frame);}else if(pauseWhenQuiet){homeBgm.pause();}}
 musicFade=requestAnimationFrame(frame);
}
function homeMusicWanted(){return !document.hidden&&musicOn&&!document.body.classList.contains('screen-game');}
function playHomeMusic(){
 if(!homeMusicWanted())return;
 cancelAnimationFrame(musicFade);
 if(homeBgm.paused){homeBgm.volume=0;const p=homeBgm.play();if(p&&p.then)p.then(()=>{if(homeMusicWanted())fadeHomeMusic(MUSIC_LEVEL,360);else{homeBgm.pause();homeBgm.volume=0;}}).catch(()=>{});}
 else fadeHomeMusic(MUSIC_LEVEL,360);
}
function stopHomeMusic(){fadeHomeMusic(0,380,true);}
document.getElementById('frontMusic').onclick=()=>{
 musicOn=!musicOn;try{gameStorage.setItem('captureHomeMusic',musicOn?'on':'off');}catch(e){}
 updateMusic();if(musicOn)playHomeMusic();else stopHomeMusic();
};
// The unlock event runs after the page has become interactive; no silent autoplay assumption.
document.addEventListener('pointerdown',()=>{if(homeMusicWanted()&&homeBgm.paused)playHomeMusic();},{passive:true});
updateMusic();
import {browserVisibility,visibleInterval} from './lifecycle.mjs';
const stopAudioVisibility=browserVisibility(visible=>{
 if(!visible){cancelAnimationFrame(musicFade);homeBgm.pause();audioCtx?.suspend().catch(()=>{});}
 else {if(audioCtx?.state==='suspended')audioCtx.resume().catch(()=>{});playHomeMusic();}
});

let {progress,inventory}=loadLegacyStorage(gameStorage,levels.length);
function saveProgress(){if(!isOfficial)persistProgress(gameStorage,progress);}
function syncCampaignProgress(){if(campaign)progress={captured:campaign.entries.flatMap((e,i)=>campaign.player.completed[e.levelId]?[i]:[]),unlocked:campaign.nextIndex()+1};}
syncCampaignProgress();
function saveInventory(){persistInventory(gameStorage,inventory);}
let undoHistory=[],extraMode=0,pendingAd=null,grabMode=false,netBusy=false;
function stable(){return active===0&&arrivals===0&&!netBusy;}
function snapshot(){return {grid:grid.slice(),queue:queue.map(q=>q.map(b=>({...b}))),slots:slots.map(b=>b&&b.n>0?({...b,running:false,display:b.n}):null),rescueSlots:rescueSlots.map(b=>b&&b.n>0?({...b,running:false,display:b.n}):null),completed:[...new Set([...completedBalls,...[...slots,...rescueSlots].filter(b=>b&&b.n===0).map(b=>b.id)])],serial:capturePriorityCounter,extraMode,done,bondsActivated,bondTrySignature};}
function clearMotion(){epoch++;pendingPicks.length=0;pickWriting=false;for(const gate of landingGates.values())gate.release();landingGates.clear();captureAnimator.cancel();document.querySelectorAll('.flight,.pixel-flight,.suction-ray,.net-effect,#slots .crate,#rescueSlots .crate,#board .pixel').forEach(node=>node.getAnimations().forEach(a=>a.cancel()));document.querySelectorAll('.flight,.pixel-flight,.suction-ray,.net-effect').forEach(x=>x.remove());active=0;arrivals=0;netBusy=false;}
function restoreState(state,pumpNow=true){grabMode=false;clearMotion();grid=state.grid.slice();queue=state.queue.map(q=>q.map(b=>({...b})));slots=state.slots.map(b=>b?({...b,ready:true,running:false,display:b.n}):null);rescueSlots=(state.rescueSlots??[null,null]).map(b=>b?({...b,ready:true,running:false,display:b.n}):null);completedBalls=[...(state.completed??[])];capturePriorityCounter=state.serial??Math.max(0,...[...slots,...rescueSlots].filter(Boolean).map(b=>b.serial??0));extraMode=state.extraMode;bondsActivated=state.bondsActivated??0;bondTrySignature=state.bondTrySignature??'';freshBondIds.clear();done=false;highlight=false;hintIndex=-1;pressureLevel=0;$('endOverlay').hidden=true;render();if(pumpNow)pump();}
async function checkpoint(tool,started=false,runtime=snapshot()){if(!economy?.session)return;await economy.checkpoint(runtime,undoHistory,tool,started);usedTools=economy.session.usedTools;}
function ballLocation(id){for(const [zone,list,elementId] of [['normal',slots,'slots'],['rescue',rescueSlots,'rescueSlots']]){const index=list.findIndex(b=>b?.id===id);if(index>=0)return {zone,list,index,ball:list[index],node:$(elementId).children[index]};}return null;}
function renderRescue(){let box=$('rescueZone');if(!box){box=document.createElement('section');box.id='rescueZone';box.className='rescue-zone';const title=document.createElement('h3');title.textContent='救援槽位';const list=document.createElement('div');list.id='rescueSlots';list.className='rescue-slots';list.setAttribute('aria-label','救援槽位');box.append(title,list);$('slots').after(box);}box.hidden=!(economy?.session?.revives||rescueSlots.some(Boolean));$('rescueSlots').replaceChildren(...rescueSlots.map(b=>{const n=document.createElement('div');n.className=b?'crate':'slot';if(b){ballFace(n,b.n);n.style.setProperty('--ball',palettes[level][b.c]);n.title=b.bond?'绑定伙伴 #'+b.bond:'';}else n.textContent='+';return n;}));}
function updateTools(){
 if(!grid)return;
 $('undoStock').textContent=`库存 ${inventory.undo}`;
 $('extraStock').textContent=`库存 ${inventory.extra}${extraMode?' · 已启用':''}`;
 $('grabStock').textContent=grabMode?'选择捕捉球':`库存 ${inventory.grab}`;
 $('netStock').textContent=`库存 ${inventory.net}`;
 $('toolGrab').classList.toggle('armed',grabMode);
 $('toolGrab').setAttribute('aria-pressed',String(grabMode));
 $('toolUndo').disabled=done||!stable()||(!undoHistory.length&&inventory.undo>0);
 $('toolExtra').disabled=(!stable()&&!done)||extraMode!==0||done;
 $('toolGrab').disabled=netBusy||done||(!grabMode&&(slots.every(Boolean)||!queue.some(q=>q.length)));
 $('toolNet').disabled=netBusy||!stable()||done||!grid.some((v,k)=>v>=0&&exposed(grid,k));
 $('toolHelp').textContent=grabMode?'👆 随手拿已开启：点击下方3×4任意可见球（包括第二、三排），点击道具可取消。':extraMode===1?'第六槽已开启，直到放入并腾空后自动关闭。':extraMode===2?'第六槽已使用，球离开后将自动关闭。':'撤回上一步、增加第六槽；随手拿能从当前12颗可见球中任选一颗。';
}
function openAd(type){void economy?.advert(type);}
async function useUndo(){if(operationPending||economy?.busy||done||!stable())return;if(!undoHistory.length){$('status').textContent='还没有可撤回的捕捉操作';return;}if(!inventory.undo){openAd('undo');return;}const before=snapshot(),history=structuredClone(undoHistory);operationPending=true;try{const state=undoHistory.pop();restoreState(state,false);await checkpoint('undo',true);$('status').textContent='已撤销并扣除1个撤销道具';}catch(e){undoHistory=history;restoreState(before,false);economy.error(e);}finally{operationPending=false;pump();updateTools();}}
async function useExtra(){if(operationPending||economy?.busy||!stable()||done||extraMode!==0)return;if(!inventory.extra){openAd('extra');return;}const before=snapshot();operationPending=true;try{extraMode=1;slots.push(null);await checkpoint('extra',true);render();$('status').textContent='已增加第六个普通槽位，使用后自动收回';}catch(e){restoreState(before,false);economy.error(e);}finally{operationPending=false;updateTools();}}
function useGrab(){
 if(operationPending||economy?.busy||done||netBusy)return;
 if(grabMode){grabMode=false;updateQueue();updateTools();$('status').textContent='已取消随手拿，不消耗道具';return;}
 if(slots.every(Boolean)){$('status').textContent='捕捉槽位已满，先腾出一个槽位';return;}
 if(!queue.some(q=>q.slice(0,3).length))return;
 if(!inventory.grab){openAd('grab');return;}
 grabMode=true;updateQueue();updateTools();$('status').textContent='👆 现在可以点选3×4内任意一颗可见捕捉球';
}
// V0.22.7: A net pixel consumes the same amount of capture-ball capacity.
// Rebalance on a cloned state first, preserving color totals, undo and bond integrity.
function findBalancedNetPlan(available){const hasRescue=rescueSlots.some(Boolean),combined=hasRescue?[...slots,...rescueSlots]:slots;const plan=rules.findBalancedNetPlan(grid,queue,combined,available);if(!plan)return null;return {...plan,rescueSlots:hasRescue?plan.slots.slice(slots.length):[null,null],slots:plan.slots.slice(0,slots.length)};}
async function useNet(){
 if(operationPending||economy?.busy||done||!stable())return;
 const available=[...new Set(grid.map((v,k)=>v>=0&&exposed(grid,k)?v:-1).filter(v=>v>=0))];
 if(!available.length)return;
 if(!inventory.net){openAd('net');return;}
 const plan=findBalancedNetPlan(available);
 if(!plan||!plan.pixels.length)return;
 grabMode=false;
 undoHistory.push(snapshot());if(undoHistory.length>20)undoHistory.shift();
 const planned=snapshot();planned.grid=grid.map((v,k)=>plan.pixels.includes(k)?-1:v);planned.queue=plan.queue;planned.slots=plan.slots;planned.rescueSlots=plan.rescueSlots;const remainingIds=new Set([...plan.slots,...plan.rescueSlots].filter(Boolean).map(b=>b.id));planned.completed=[...new Set([...planned.completed,...[...slots,...rescueSlots].filter(b=>b&&!remainingIds.has(b.id)).map(b=>b.id)])];let netTurn;operationPending=true;try{netTurn=confirmSelection(rules,planned,total);await checkpoint('net',true,netTurn.state);}catch(e){undoHistory.pop();economy.error(e);operationPending=false;return;}operationPending=false;netBusy=true;unlockAudio();sfx('open');
 const token=epoch,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const board=$('board'),net=document.createElement('div');net.className='net-effect';net.textContent='🥅';net.setAttribute('aria-hidden','true');
 const rect=board.getBoundingClientRect();
 Object.assign(net.style,{left:(rect.left+rect.width/2-30)+'px',top:(rect.top+rect.height*.12)+'px'});
 document.body.append(net);updateTools();
 $('status').textContent='🥅 捕捉网正在收集像素…';
 if(!reduced)net.animate([{transform:'translateY(-70px) scale(.7)',opacity:0},{transform:'translateY(0) scale(1.2)',opacity:1,offset:.3},{transform:'translateY(18px) scale(1)',opacity:1,offset:.8},{transform:'translateY(-24px) scale(.7)',opacity:0}],{duration:1250,fill:'forwards'});
 let count=0;
 for(const k of plan.pixels){
  if(token!==epoch)break;
  grid[k]=-1;count++;
  const cell=board.children[k];
  if(cell){cell.classList.add('captured');cell.animate?.([{transform:'scale(1)',opacity:1},{transform:'translateY(-12px) scale(.15)',opacity:0}],{duration:reduced?1:300,fill:'forwards'});}
  sfx('suck');
  $('count').textContent=`${total-grid.filter(v=>v>=0).length} / ${total} 像素`;
  $('bar').style.width=(100*(total-grid.filter(v=>v>=0).length)/total)+'%';
  await pause(reduced?0:85);
 }
 net.remove();
 if(token!==epoch)return;
 // Commit the corresponding capture-ball reductions in a single atomic step.
 queue=netTurn.state.queue;slots=plan.slots;rescueSlots=plan.rescueSlots;completedBalls=planned.completed;
 bondsActivated=netTurn.state.bondsActivated;bondTrySignature=netTurn.state.bondTrySignature;for(const id of netTurn.freshBondIds)freshBondIds.add(id);
 if(slots.length===6&&extraMode===2&&!slots[5]){slots.pop();extraMode=0;}
 netBusy=false;hintIndex=-1;highlight=false;
 render();pump();
 if(!done)$('status').textContent=`🥅 捕捉网收集了 ${count} 个像素，捕捉球容量已同步调整`;
}
function updateFront(){
 if(campaign){syncCampaignProgress();campaign.front(enterGame);$('frontSound').textContent=soundOn?'音效开':'音效关';return;}
 $('frontStart').disabled=false;$('frontStart').textContent='▶ 开始捕捉';
 const last=progress.captured.at(-1);$('homeAnimal').textContent=last===undefined?(isPreview?animalEmoji[0]:'🦊'):animalEmoji[last];
 $('homeAnimalName').textContent=last===undefined?(isPreview?'试玩：'+levels[0]:'森林里的小狐狸在等你！'):'最近捕捉：'+levels[last];
 $('frontCount').textContent=`已捕捉 ${progress.captured.length} / ${levels.length} 种动物 · 下一关：第 ${Math.min(progress.unlocked,levels.length)} 关`;
 $('collectedText').textContent=`收集进度 ${progress.captured.length} / ${levels.length}`;
 $('collectBar').style.width=(100*progress.captured.length/levels.length)+'%';
 $('animalCards').replaceChildren(...levels.map((name,i)=>{let card=document.createElement('div'),ok=progress.captured.includes(i);card.className='animal-card'+(ok?'':' locked');card.innerHTML=`<span class="animal-icon">${ok?escapeHTML(animalEmoji[i]):'❔'}</span><span>${ok?escapeHTML(name):'未解锁'}</span><small>${ok?'已捕捉':'第 '+(i+1)+'关'}</small>`;return card;}));
 $('levelCards').replaceChildren(...levels.map((name,i)=>{let b=document.createElement('button'),locked=i>=progress.unlocked;b.className='level-card'+(locked?' locked':'');b.innerHTML=`<span class="animal-icon">${locked?'🔒':escapeHTML(animalEmoji[i])}</span><span>第 ${i+1} 关</span><small>${locked?'尚未解锁':escapeHTML(name)+(progress.captured.includes(i)?' ✓':'')}</small>`;b.disabled=locked;b.onclick=()=>enterGame(i);return b;}));
 $('frontSound').textContent=soundOn?'🔊 音效开':'🔇 音效关';
}
function showPage(which='home'){if(which==='collection')analytics.record('album_visit');document.body.classList.remove('screen-game');$('endOverlay').hidden=true;document.querySelectorAll('.front-page').forEach(e=>e.classList.toggle('active',e.id===which+'Page'));updateFront();playHomeMusic();}
function enterGame(n){void start(n);}
let N=22;
let level=0,grid,slots,queue,total,done=false,highlight=false;
let capturePriorityCounter=0;
const $=id=>document.getElementById(id);
function art(l){return levelData[l].board.cells.slice();}
function exposed(...args){return rules.exposed(...args);}
function exposedColorInColumn(...args){return rules.exposedColorInColumn(...args);}
function nextColumnCapture(...args){return rules.nextColumnCapture(...args);}
function consume(...args){return rules.consume(...args);}
function topPairColumns(...args){return rules.topPairColumns(...args);}
function advance(...args){return rules.advance(...args);}
function outcome(...args){return rules.outcome(...args);}
function solve(...args){return rules.solve(...args);}
function rng(...args){return rules.rng(...args);}
function generate(...args){return rules.generate(...args);}
let bondsActivated=0,bondTrySignature='',freshBondIds=new Set();
let seed=20261124,difficulty=2,report,hintIndex=-1;let busy=false,epoch=0;const pause=ms=>new Promise(r=>setTimeout(r,ms));function startBase(l,frozenLevel=null){if(!levelData[l]||(!frozenLevel&&campaign&&!campaign.access(l)))return;usedTools=false;animationAudit={peakBalls:0,peakParticles:0,duplicatePixels:0,events:[],observations:[]};campaign?.reset();if(isOfficial)seed=20261124;$('endOverlay').hidden=true;clearMotion();busy=false;document.querySelectorAll(".flight,.pixel-flight,.suction-ray,.net-effect").forEach(x=>x.remove());document.querySelector("main").classList.remove("busy");level=l;capturePriorityCounter=0;const data=frozenLevel??levelData[l];N=data.board.width;palettes[l]=data.palette;
rules=createRules({size:N,levelIndex:data.rules.legacyLevelIndex,seed:frozenLevel?data.generation.seed:(data.generation.seed+seed-20261124)>>>0,bondMilestones:data.rules.bondMilestones});
grid=data.board.cells.slice();total=grid.filter(v=>v>=0).length;
report=isOfficial||frozenLevel||(seed===20261124&&difficulty===2)?{q:structuredClone(data.queue)}:generate(grid,(data.generation.seed+seed-20261124+data.rules.legacyLevelIndex)>>>0,difficulty);
bondsActivated=0;bondTrySignature='';freshBondIds.clear();
queue=report.q.map(col=>col.slice());slots=Array(5).fill(null);rescueSlots=[null,null];completedBalls=[];extraMode=0;grabMode=false;netBusy=false;undoHistory=[];pendingAd=null;if($('adPrompt'))$('adPrompt').hidden=true;active=0;arrivals=0;pressureLevel=0;done=false;highlight=false;hintIndex=-1;render();}function ballFace(node,n){node.replaceChildren();for(const cls of ["ball-light","ball-top","ball-bottom","ball-num"]){let el=document.createElement("span");el.className=cls;if(cls==="ball-num")el.textContent=n;else el.setAttribute("aria-hidden","true");node.append(el);}}
async function start(l,resuming=null,testOptions={}){
 if(operationPending||economy?.busy||!economy)return;
 operationPending=true;
 try{
  if(!levelData[l]){
   if(resuming)throw Error('当前会话关卡已停用或不在本次正式目录中，请在首页点击“放弃未结束挑战”后选择其他关卡');
   return;
  }
  if(!resuming&&economy.session&&!['won','lost','exited'].includes(economy.session.status)){
   if(!confirm('重新开始会结束当前挑战。已开始操作且不受保护的关卡将扣1体力，是否继续？')){if(!isOfficial)$('difficulty').value=String(difficulty);return;}
   // Retire old animation callbacks before the asynchronous final transaction.
   done=true;clearMotion();await economy.finish('exited');
  }
  if(!resuming && await campaign?.bundled?.requiresSwitch?.()){
   const url=new URL(location.href);url.searchParams.set('startLevel',levelData[l].id);location.replace(url);return;
  }
  if(campaign?.remote && !resuming && !await campaign.remote.refresh(levelData[l].id))return;
  if(!isOfficial&&!resuming){
   if(testOptions.seed!==undefined)seed=testOptions.seed;
   if(testOptions.difficulty!==undefined)difficulty=testOptions.difficulty;
  }
  let session=resuming;
  if(!session&&!isOfficial){
   startBase(l);
   // Only the isolated test catalog receives a materialized generated queue.
   // The original loaded level and all official catalog entries stay unchanged.
   const testLevel=structuredClone(levelData[l]);
   testLevel.queue=structuredClone(queue);testLevel.generation.seed=rules.seed;delete testLevel.referenceSolution;
   session=await economy.begin(l,testLevel);
  }else{
   session??=await economy.begin(l);
   if(campaign?.remote && session.onlineRelease && session.onlineRelease.sha256!==campaign.remote.pointer.sha256){location.reload();return;}
   const index=levelData.findIndex(d=>d.id===session.levelId);
   if(index<0)throw Error('当前会话关卡已停用，请在首页点击“放弃未结束挑战”后选择其他关卡');
   startBase(index,session.level);
  }
  undoHistory=structuredClone(session.history);usedTools=session.usedTools;restoreState(session.runtime,false);
  document.body.classList.add('screen-game');stopHomeMusic();window.scrollTo(0,0);
  if(session.status==='rescue-pending'){done=true;economy.showRescue();}else pump();
 }catch(e){if(e.message.includes('体力不足'))economy.insufficient();else economy.error(e);}
 finally{operationPending=false;}
}
async function leaveGame(){
 if(operationPending||economy?.busy)return;operationPending=true;const before=grid?snapshot():null,wasNetBusy=netBusy;done=true;clearMotion();
 try{if(economy?.session&&!['won','lost','exited'].includes(economy.session.status)){if(!wasNetBusy)await checkpoint(undefined,false,before);await economy.finish('exited');}showPage('home');}
 catch(e){if(before)restoreState(before,false);economy.error(e);}finally{operationPending=false;}
}

function ballNumber(node,n){node.querySelector(".ball-num").textContent=n;}
const spareParticles=[];
async function flyPixel(k,node,color,token,reduced,onArrival,ballId,zone){
 if(token!==epoch)return;
 const cell=$('board').children[k];
 cell.classList.add('captured');
 if(!reduced){
  const origin=cell.getBoundingClientRect(),target=node.getBoundingClientRect();
  const dx=target.left+target.width/2-origin.left-origin.width/2,dy=target.top+target.height/2-origin.top-origin.height/2;
  const ghost=spareParticles.pop()??document.createElement('div');
  ghost.className='pixel-flight';ghost.dataset.ballId=String(ballId);ghost.dataset.pixel=String(k);ghost.dataset.zone=zone;
  Object.assign(ghost.style,{left:origin.left+'px',top:origin.top+'px',width:origin.width+'px',height:origin.height+'px',background:color});
  ghost.style.setProperty('--ray',color);document.body.append(ghost);
  if(inspection){
   const live=[...document.querySelectorAll('.pixel-flight')],balls=new Set(live.map(e=>e.dataset.ballId)).size;
   animationAudit.peakBalls=Math.max(animationAudit.peakBalls,balls);animationAudit.peakParticles=Math.max(animationAudit.peakParticles,live.length);
   if(new Set(live.map(e=>e.dataset.pixel)).size!==live.length)animationAudit.duplicatePixels++;
   if(animationAudit.observations.length<200)animationAudit.observations.push({balls,particles:live.length,at:performance.now()});
  }
  const flight=ghost.animate(flightFrames(dx,dy,ballId),{duration:220,easing:'cubic-bezier(.4,.05,.7,1)',fill:'forwards'});
  try{await flight.finished;}
  catch{ /* Epoch cancellation retires in-flight particles. */ }
  finally{flight.cancel();ghost.remove();if(spareParticles.length<12)spareParticles.push(ghost);}
 }
 if(token!==epoch)return;
 onArrival();
 if(!reduced)node.querySelector('.ball-num')?.animate([{scale:'1.10'},{scale:'1'}],{duration:120});
}
let active=0,arrivals=0,pressureLevel=0;
function updatePressure(){
  const count=slots.filter(Boolean).length;
  const limit=slots.length;const next=count>=limit?2:count>=limit-1?1:0;
  const zone=$('slotZone'),msg=$('pressureText');
  zone.classList.toggle('pressure-high',next===1);
  zone.classList.toggle('pressure-critical',next===2);
  msg.className='pressure-text'+(next===1?' high':next===2?' critical':'');
  msg.textContent=next===1?`⚠ ${count}/${slots.length} · 槽位紧张`:next===2?`⚠ ${count}/${slots.length} · 槽位已满`:`${count}/${slots.length}`;
  if(next>pressureLevel&&!done){sfx(next===2?'danger':'warning');}
  pressureLevel=next;
}

// Recalculate bond geometry from the real rendered ball positions, including
// the 260ms column-slide transition. When two mates share a row, use a straight
// line instead of leaving an obsolete diagonal/elbow on the screen.
let bondLineRaf=0;
function drawBondLines(){
 cancelAnimationFrame(bondLineRaf);
 const q=$('queue');q.querySelector('.bond-lines')?.remove();
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.classList.add('bond-lines');svg.setAttribute('aria-hidden','true');svg.setAttribute('width','100%');svg.setAttribute('height','100%');
 const seen=new Set(),fresh=freshBondIds,links=[];
 for(let i=0;i<12;i++){
  const node=q.children[i],ball=queue[i%4]?.[Math.floor(i/4)];
  if(!ball?.bond||seen.has(ball.id))continue;
  let other=-1;
  for(let k=0;k<12;k++)if(queue[k%4]?.[Math.floor(k/4)]?.id===ball.bond){other=k;break;}
  if(other<0)continue;
  const mate=q.children[other];if(!node||!mate)continue;
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('pathLength','100');
  if(fresh.has(ball.id)||fresh.has(ball.bond))path.classList.add('bond-new');
  svg.append(path);
  const dots=[];
  for(let n=0;n<2;n++){
   const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
   dot.setAttribute('r','2.4');svg.append(dot);dots.push(dot);
  }
  links.push({node,mate,path,dots});seen.add(ball.id);seen.add(ball.bond);
 }
 freshBondIds.clear();if(!links.length)return;
 q.append(svg);
 function reflow(){
  if(svg.parentNode!==q)return;
  const box=svg.getBoundingClientRect();
  function pos(node){const r=node.getBoundingClientRect();return{x:r.left-box.left+r.width/2,y:r.top-box.top+r.height/2,w:r.width,h:r.height};}
  for(const {node,mate,path,dots} of links){
   const a=pos(node),b=pos(mate),dx=b.x-a.x,dy=b.y-a.y;
   let from,to,d;
   if(Math.abs(dy)<Math.min(a.h,b.h)*.25){
    // Both bonded balls are now in the same row.
    const left=a.x<b.x?a:b,right=left===a?b:a;
    from=[left.x+left.w*.36,left.y];to=[right.x-right.w*.36,right.y];
    d=`M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`;
   }else if(Math.abs(dx)<Math.min(a.w,b.w)*.25){
    const up=a.y<b.y?a:b,down=up===a?b:a;
    from=[up.x,up.y+up.h*.36];to=[down.x,down.y-down.h*.36];
    d=`M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`;
   }else{
    const up=a.y<b.y?a:b,down=up===a?b:a;
    from=[up.x,up.y+up.h*.36];to=[down.x,down.y-down.h*.36];
    const my=(from[1]+to[1])/2,dir=down.x>=up.x?1:-1;
    const radius=Math.max(0,Math.min(6,(to[1]-from[1])/4,Math.abs(to[0]-from[0])/4));
    d=`M ${from[0]} ${from[1]} L ${from[0]} ${my-radius} Q ${from[0]} ${my} ${from[0]+dir*radius} ${my} L ${to[0]-dir*radius} ${my} Q ${to[0]} ${my} ${to[0]} ${my+radius} L ${to[0]} ${to[1]}`;
   }
   path.setAttribute('d',d);
   for(let j=0;j<2;j++){dots[j].setAttribute('cx',(j?to:from)[0]);dots[j].setAttribute('cy',(j?to:from)[1]);}
  }
 }
 const begin=performance.now();
 function track(now){if(svg.parentNode!==q)return;reflow();if(now-begin<350)bondLineRaf=requestAnimationFrame(track);}
 reflow();bondLineRaf=requestAnimationFrame(track);
}
window.addEventListener('resize',()=>{if($('queue').querySelector('.bond-lines'))drawBondLines();});
function updateQueue(bump=-1){
 let p=palettes[level],q=$('queue');const rows=3;
 q.classList.toggle('grab-active',grabMode);
 const usable=playableSlots(slots,extraMode);
 const st={q:queue,ss:usable.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))};
 for(let j=0;j<rows*4;j++){
   const col=j%4,row=Math.floor(j/4),s=queue[col][row];
   let d=q.children[j];
   const tag=s?'BUTTON':'DIV';
   // Replacing a changed ball also cancels any pointer press that began on its predecessor.
   if(d?.tagName!==tag||(s&&d.dataset.pick!==String(s.id))){
     const next=document.createElement(tag);
     if(d)d.replaceWith(next);else q.append(next);
     d=next;
   }
   if(!s){d.className='empty';continue;}
   const validPair=row===0?topPairColumns(st,col,usable.length):null;
   const allowed=!!validPair || (grabMode&&row>0&&!s.bond&&usable.some(x=>!x));
   d.className='crate'+(highlight&&row===0&&col===hintIndex?' hint':'')+(grabMode?' grab-choice':'')+(s.bond?' bonded':'')+(s.bond&&!validPair?' bond-locked':'')+(freshBondIds.has(s.id)?' bond-bloom':'');
   d.style.setProperty('--ball',p[s.c]);
   if(!d.firstChild)ballFace(d,s.n);
   else if(d.dataset.capacity!==String(s.n))ballNumber(d,s.n);
   d.dataset.capacity=String(s.n);
   d.disabled=done||!allowed;
   d.setAttribute('aria-label',`第${row+1}排第${col+1}列捕捉球，容量${s.n}${s.bond?'，双球绑定':''}`);
   if(d.dataset.pick!==String(s.id)){
     const id=s.id;
     d.dataset.pick=String(id);d.onclick=()=>requestPick(col,row,id);
   }
   if(col===bump&&row===0&&!matchMedia('(prefers-reduced-motion: reduce)').matches)d.animate([{transform:'translateY(24px)'},{transform:'translateY(-5px)',offset:.8},{transform:'translateY(0)'}],{duration:260,easing:'ease-out'});
 }
 drawBondLines();
 $('remaining').textContent=`剩余捕捉球：${queue.reduce((n,c)=>n+c.length,0)} 个`;
}
async function showEnd(result,alreadySettled=false){
 const endingEpoch=epoch,endingSession=economy?.session?.id;
 if(!alreadySettled&&economy){try{await checkpoint(undefined,false);if(endingEpoch!==epoch||endingSession!==economy?.session?.id)return;if(result==='lose'){const state=await economy.fail();if(state==='pending')return;alreadySettled=true;}}catch(e){economy.error(e);return;}}
 if(endingEpoch!==epoch||endingSession!==economy?.session?.id)return;campaign?.reset();
 const win=result==='win',occupied=slots.filter(Boolean).length,available=queue.reduce((n,col)=>n+col.length,0);
 $('endDialog').classList.toggle('lose',!win);
 $('endIcon').textContent=win?'🎉':'💔';
 $('endTitle').textContent=win?'捕捉成功！':'挑战失败！';
 let first=false,saveError='';
 if(win&&economy){$('status').textContent='通关已确认，正在保存收藏…';try{const record=await economy.finish('won');first=record.newAnimal&&isOfficial;saveError=record.warning??'';syncCampaignProgress();}catch(error){saveError='收藏保存失败：'+error.message+'。可重玩此关重试。';}if(endingEpoch!==epoch)return;}
 if(win&&!campaign){if(!progress.captured.includes(level))progress.captured.push(level);progress.unlocked=Math.max(progress.unlocked,Math.min(levels.length,level+2));saveProgress();}
 $('endMessage').textContent=saveError||(win?(campaign?`成功完成 ${levels[level]}！${first?'首次收集这只动物。':'收藏记录已保留。'}`:'试玩通关成功，不写入正式收藏'):occupied>=slots.length?`${slots.length} 个捕捉槽位都被占满，剩余捕捉球无法进入，动物像素仍未清空。`:available===0?'捕捉球已全部用完，但动物像素尚未清空。':'当前已无合法操作。');
 $('endRetry').textContent=win&&level<levels.length-1?'下一关':'重新挑战';
 $('endRetry').onclick=()=>start(win&&level<levels.length-1?level+1:level);
 $('endSecondary').textContent=win?'再玩一局':'换一局';
 $('endSecondary').onclick=()=>{if(!isOfficial)seed=(seed+1)>>>0;start(level)};
 if(first){sfx('unlock');$('endTitle').textContent='新动物解锁！';if(campaign.firstCapture(level)&&!saveError)$('endMessage').textContent='已加入动物图鉴';$('endRetry').textContent=level<levels.length-1?'继续挑战':'再次挑战';$('endSecondary').textContent='查看图鉴';$('endSecondary').onclick=()=>{clearMotion();showPage('collection');campaign.focusCapturedAnimal(level);};}
 $('endOverlay').hidden=false;$('endRescue').hidden=true;updateTools();
}
function refresh(){inspectRuntime();updatePressure();const usable=playableSlots(slots,extraMode);let left=grid.filter(v=>v>=0).length;$('hint').disabled=done||active>0||arrivals>0;for(let i=0;i<12;i++){let d=$('queue').children[i],col=i%4,row=Math.floor(i/4),ball=queue[col]?.[row];if(d?.tagName==='BUTTON')d.disabled=done||!(row===0?topPairColumns({q:queue,ss:usable.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))},col,usable.length):(grabMode&&!ball?.bond&&usable.some(x=>!x)));}if(active||arrivals||pickWriting){$('status').textContent='捕捉中 · 可继续选择';return;}let result=outcome({a:grid,q:queue,ss:slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))},slots.length);const justFinished=result!=='play'&&!done;done=result!=='play';if(justFinished){sfx(result==='win'?'win':'fail');showEnd(result);}$('status').textContent=done?(left?'槽位无法继续捕捉，重开试试！':'捕捉完成！'):'选择合适颜色的捕捉球';$('next').hidden=!(done&&!left&&level<levels.length-1);updateQueue();updateTools();$('hint').disabled=done||active>0||arrivals>0;inspectRuntime();}
// Engine confirmation is serial; only presentation runs in independent ball lanes.
function pump(){
 if(done||!grid||pickWriting)return;
 const events=confirmRuntime(rules,{grid,slots,rescueSlots});
 if(events.length){if(inspection)animationAudit.events.push(...events);captureAnimator.enqueue(events);}
 for(let j=0;j<slots.length;j++){const b=slots[j];$('slots').children[j]?.classList.toggle('waiting',!!b&&b.ready&&b.n>0&&!b.running);}
 refresh();
}
const captureAnimator=createCaptureAnimator({
 limit:12,perBall:2,
 start(id){const loc=ballLocation(id);if(!loc)return;loc.ball.running=true;loc.node.classList.add('open');sfx('open');},
 changed(){const previous=active;active=captureAnimator.active;if(previous>0&&!active)queueMicrotask(()=>{if(document.body.classList.contains('screen-game'))pump();});},
 async play(event,signal){
  const token=epoch,gate=landingGates.get(event.ballId);
  if(gate)await gate.arrived;
  if(signal.aborted||token!==epoch)return;
  const loc=ballLocation(event.ballId);if(!loc)return;const t=loc.ball,node=loc.node;
  if(!t||t.id!==event.ballId||signal.aborted)return;
  node.classList.add('open');node.classList.remove('waiting');sfx('suck');
  await flyPixel(event.pixel,node,palettes[level][event.color],token,matchMedia('(prefers-reduced-motion: reduce)').matches,()=>{
   if(signal.aborted)return;sfx('hit');ballNumber(node,--t.display);
   const captured=Number($('count').textContent.split('/')[0])+1;
   $('count').textContent=`${captured} / ${total} 像素`;$('bar').style.width=(100*captured/total)+'%';
  },event.ballId,event.zone);
 },
 async finish(id,signal){
  const loc=ballLocation(id);if(!loc||signal.aborted)return;const {index:j,list,zone}=loc;
  const t=loc.ball,node=loc.node,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  node.classList.remove('open','impact');sfx('close');
  if(t.n===0&&t.display===0){
   sfx('full');node.classList.add('departing');await pause(reduced?0:115);
   if(signal.aborted||list[j]!==t)return;
   list[j]=null;if(!completedBalls.includes(t.id))completedBalls.push(t.id);node.className='slot';node.textContent='+';node.style.removeProperty('--ball');
   if(zone==='normal'&&j===5&&extraMode===2){slots.pop();extraMode=0;node.remove();$('slots').classList.remove('expanded');}
  }
  t.running=false;updateQueue();updatePressure();queueMicrotask(drainPicks);
 }
});
// A tap on another visible ball can arrive during an IndexedDB checkpoint.
// Keep its identity and validate it again after that short transaction.
const pendingPicks=[];
const landingGates=new Map();
let pickWriting=false;
function requestPick(col,row,id){
 if(queue[col]?.[row]?.id!==id||done||netBusy||economy?.busy||(operationPending&&!pickWriting))return;
 if(!pendingPicks.some(tap=>tap.id===id))pendingPicks.push({col,row,id,epoch,grabMode});
 drainPicks();
}
function drainPicks(){
 if(operationPending||pickWriting||done||netBusy||economy?.busy)return;
 while(pendingPicks.length){
  const tap=pendingPicks[0],{col,row,id}=tap;
  if(tap.epoch!==epoch||tap.grabMode!==grabMode||queue[col]?.[row]?.id!==id||
     !rules.selection(queue,playableSlots(slots,extraMode),col,row,grabMode)){
   pendingPicks.shift();continue;
  }
  // The rules permit this selection. Retain its ID until both physical
  // presentation slots are actually vacant; never reuse an animating sphere.
  if(!rules.selection(queue,slots,col,row,grabMode))return;
  pendingPicks.shift();void pick(col,row);return;
 }
}
async function pick(i,row=0){
 if(operationPending||economy?.busy||netBusy||done||row>2||row<0||!queue[i]?.[row])return;
 const selections=rules.selection(queue,slots,i,row,grabMode);
 if(!selections||!selections.length)return; // Invalid bond/one free slot: silently ignore.
 const free=slots.map((v,j)=>v?null:j).filter(v=>v!==null);
 if(free.length<selections.length)return;
 const tool=grabMode?'grab':undefined;if(grabMode&&inventory.grab<=0){grabMode=false;updateQueue();updateTools();return;}const before=snapshot(),oldHistory=structuredClone(undoHistory);grabMode=false;operationPending=true;
 undoHistory.push(snapshot());if(undoHistory.length>20)undoHistory.shift();
 pickWriting=true;unlockAudio();sfx(selections.length===2?'bond':'click');highlight=false;hintIndex=-1;
 const token=epoch,p=palettes[level],moves=[];
 for(let index=0;index<selections.length;index++){
  const {c,row:r}=selections[index],j=free[index];
  if(j===5&&extraMode===1)extraMode=2;
  const source=$('queue').children[r*4+c],target=$('slots').children[j];
  const from=source.getBoundingClientRect(),to=target.getBoundingClientRect();
  const box=queue[c].splice(r,1)[0];
  const t={...box,display:box.n,ready:false,running:false,serial:++capturePriorityCounter};slots[j]=t;
  target.classList.add('arriving');
  moves.push({box,t,from,to,target});
 }
 let turn;
 try{
  turn=confirmSelection(rules,snapshot(),total);
  await checkpoint(tool,true,turn.state);
 }catch(e){undoHistory=oldHistory;restoreState(before,false);operationPending=false;economy.error(e);return;}
 if(token!==epoch)return;
 grid=turn.state.grid;queue=turn.state.queue;bondsActivated=turn.state.bondsActivated;bondTrySignature=turn.state.bondTrySignature;
 for(const id of turn.freshBondIds)freshBondIds.add(id);
 for(const event of turn.events){
  const loc=ballLocation(event.ballId);
  if(loc)loc.ball.n=event.remaining;
 }
 for(const {box} of moves){
  let release;const arrived=new Promise(resolve=>{release=resolve;});
  landingGates.set(box.id,{arrived,release});
 }
 arrivals+=moves.length;
 if(economy.session)analytics.record('ball_select',{column:i,row,ballIds:moves.map(m=>m.box.id),bound:moves.length===2},economy.session,'pick-'+economy.session.revision);
 if(inspection)animationAudit.events.push(...turn.events);
 if(turn.events.length)captureAnimator.enqueue(turn.events);
 operationPending=false;pickWriting=false;updatePressure();updateQueue(i);updateTools();
 queueMicrotask(drainPicks);
 $('hint').disabled=true;$('status').textContent='捕捉中 · 可继续选择';
 await Promise.all(moves.map(async({box,t,from,to,target})=>{
  const ghost=document.createElement('div');ghost.className='flight';ballFace(ghost,box.n);
  Object.assign(ghost.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'});
  ghost.style.setProperty('--ball',p[box.c]);document.body.append(ghost);
  const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2;
  try{await ghost.animate([{transform:'translate(0,0)'},{transform:`translate(${dx}px,${dy}px)`}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:210,easing:'ease-out',fill:'forwards'}).finished;}catch(e){}
  ghost.remove();if(token!==epoch)return;
  sfx('land');target.className='crate landed';target.style.setProperty('--ball',p[box.c]);ballFace(target,box.n);
  t.ready=true;arrivals--;
  const gate=landingGates.get(t.id);gate?.release();landingGates.delete(t.id);
 }));
 if(token===epoch)pump();
}
import {paintBoard} from './board-view.mjs';
function render(){renderRescue();$('slots').classList.toggle('expanded',slots.length===6);$('validation').textContent='';let p=palettes[level],left=grid.filter(v=>v>=0).length;$('level').textContent=`第 ${level+1} / ${levels.length} 关 · ${levels[level]}`;$('count').textContent=`${total-left} / ${total} 像素`;$('bar').style.width=(100*(total-left)/total)+'%';paintBoard($('board'),grid,N,p,exposed);$('slots').replaceChildren(...Array.from({length:slots.length},(_,i)=>{let d=document.createElement('div'),s=slots[i];d.className=(s?'crate':'slot')+(i===5?' bonus':'');if(s)ballFace(d,s.n);else d.textContent="+";if(s)d.style.setProperty("--ball",p[s.c]);return d;}));updateQueue();updatePressure();$('status').textContent=done?(left?'槽位无法继续捕捉，重开试试！':level===levels.length-1?'全部动物捕捉完成！':'捕捉完成！'):'选择合适颜色的捕捉球';$('next').hidden=!(done&&!left&&level<levels.length-1);$('hint').disabled=done;$('hint').textContent='提示';updateTools();}
$('toolUndo').onclick=useUndo;$('toolExtra').onclick=useExtra;$('toolGrab').onclick=useGrab;$('toolNet').onclick=useNet;$('adCancel').onclick=()=>{$('adPrompt').hidden=true;pendingAd=null};$('adClaim').onclick=()=>{if(pendingAd)openAd(pendingAd);};$('gameHome').onclick=leaveGame;$('endHome').onclick=leaveGame;$('frontStart').onclick=()=>enterGame(Math.max(0,Math.min(levels.length-1,progress.unlocked-1)));$('frontLevels').onclick=()=>showPage('levels');$('frontRules').onclick=()=>showPage('rules');$('frontCollection').onclick=()=>showPage('collection');$('frontSettings').onclick=()=>showPage('settings');document.querySelectorAll('[data-home]').forEach(b=>b.onclick=()=>showPage('home'));$('mascot').onclick=()=>{const m=$('mascot');m.classList.remove('sparkle');void m.offsetWidth;m.classList.add('sparkle');};$('frontSound').onclick=()=>{$('sound').click();updateFront();};$('reset').onclick=()=>start(level);$('next').onclick=()=>start(level+1);$('hint').onclick=()=>{if(operationPending||active||arrivals||done||grabMode)return;if(rescueSlots.some(Boolean)){$('status').textContent='救援区占用时暂停基础五槽提示；清空后可继续使用。';return;}const state={a:grid,q:queue,ss:slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0)),bondsActivated,bondTrySignature};if(publicPlayer){const col=queue.findIndex((_,c)=>rules.selection(queue,slots,c));hintIndex=col;highlight=col>=0;render();$('status').textContent=col>=0?'金框标出当前可选的球':'当前没有可选的球';return;}const temporary=slots.length===6;const r=temporary?solve(state,12000,6):rules.solveLevel(state,{budget:12000,capacity:5,total,bondsActivated});highlight=!!r.path;hintIndex=r.path?.[0]??-1;render();$('status').textContent=r.path?(temporary?'金框为当前六槽局面建议；临时槽回收后请重新获取提示':'金框球可沿共享规则验证路径通关（每步等待捕捉结束）'):['unknown','budget'].includes(r.status)?'搜索达到上限，暂无法判断':'当前未找到无道具通关路径，可尝试道具或重开';};$('difficulty').onchange=e=>{if(isOfficial)return;void start(level,null,{difficulty:Number(e.target.value)});};$('random').onclick=()=>{if(isOfficial)return;void start(level,null,{seed:(seed+1)>>>0});};
$('front').inert=true;

// Campaign progress is separate from historical numeric saves and editor sessions.
if(campaign)campaign.settings(legacyStorage);
else {const notice=document.createElement('p');notice.textContent=isPreview?'编辑器试玩 · 临时进度，不写入正式图鉴':'历史关卡测试 · 临时进度，不写入正式图鉴';notice.style.cssText='text-align:center;font-weight:bold;color:#226443';document.querySelector('#front .front-head').after(notice);document.querySelector('#homePage > .front-note').textContent='历史/编辑器独立试玩 · 共 '+levels.length+' 关';}
try{economy=await createEconomyUI({scheduleRefresh:fn=>visibleInterval(fn,browserVisibility),fullSaveAvailable:publicPlayer&&!internalTest,adAdapter:await browserRewardedAds(internalTest),campaign,analytics,levels:levelData,scope:isOfficial?'official':isPreview?'preview':'history',legacyStorage,onResume:s=>start(levelData.findIndex(l=>l.id===s.levelId),s),onRevive:s=>{undoHistory=structuredClone(s.history);restoreState(s.runtime);},onAbandon:()=>showEnd('lose',true),onUpdate:view=>{inventory={...view.state.inventory};updateTools();if(inspection&&grid)inspectRuntime();}});showPage('home');}catch(error){const notice=document.createElement('p');notice.setAttribute('role','alert');notice.className='economy-message';notice.textContent='运营存档加载失败：'+error.message+'。原存档未删除，请备份后修复再刷新。';$('frontStart').before(notice);$('frontStart').disabled=true;}finally{$('front').inert=false;}
const stopAnalytics=installAnalyticsLifecycle(analytics,()=>economy?.session);
window.addEventListener('pagehide',event=>{if(event.persisted)return;done=true;clearMotion();stopAudioVisibility();stopAnalytics();economy?.close();campaign?.close();});
campaign?.mountExperience?.(legacyStorage);
if(campaign?.remote||campaign?.bundled){
 const url=new URL(location.href),requested=url.searchParams.get('startLevel');
 if(requested){
   url.searchParams.delete('startLevel');history.replaceState(null,'',url);
   const index=levelData.findIndex(item=>item.id===requested);
   if(index>=0 && campaign.access(index)) await start(index);
   else {
     showPage('levels');
     const notice=document.createElement('p');notice.setAttribute('role','status');
     notice.textContent='当前关卡目录中，该关卡已停用或尚未开放。';
     $('levelCards').before(notice);
   }
 }
}
