import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {importTypeScript} from '../scripts/v0300/difficulty-audit-save.mjs';
const {HapticService,HAPTIC_KEY,HAPTIC_INTERVAL}=await importTypeScript('wechat-minigame/src/haptics.ts');
const {palePixel,paleEdges,victoryTitle}=await importTypeScript('wechat-minigame/src/polish-paint.ts');
const {HomeVisit}=await importTypeScript('wechat-minigame/src/home-scene.ts');
const {CaptureTimeline,MOTION}=await importTypeScript('wechat-minigame/src/capture-timeline.ts');
function fixture(prefs=new Map(),api='3.0.0',failing=false){let t=0;const calls=[];const h=new HapticService({getAppBaseInfo:()=>({SDKVersion:api}),vibrateShort:o=>{calls.push([t,o.type]);if(failing)o.fail();}},prefs,()=>t);
 h.setActive(true);return {h,prefs,calls,at:n=>{t=n;},fire:(type)=>{h.event(type);h.flush();}};}
test('新旧存档无震动偏好默认开启，重开只读取独立偏好',()=>{const a=fixture();assert(a.h.enabled);a.h.setEnabled(false);assert.equal(a.prefs.size,1);assert.equal(a.prefs.get(HAPTIC_KEY),'off');assert.equal(fixture(a.prefs).h.enabled,false);});
for(const kind of ['BALL_SELECTED','BOND_SELECTED','PROP_USED','CAPTURE_START','CAPTURE_PULSE','BALL_COMPLETED','LEVEL_COMPLETED'])
 test(kind+' 仅在启用且活动时映射为指定短震动',()=>{const a=fixture();a.h.setActive(false);a.fire(kind);assert.equal(a.calls.length,0);a.h.setActive(true);a.fire(kind);assert.deepEqual(a.calls,[[0,['BALL_COMPLETED','LEVEL_COMPLETED'].includes(kind)?'medium':'light']]);});
test('多球共用180ms调用窗口，停止后不补播脉冲',()=>{const a=fixture();for(let n=0;n<1000;n+=10){a.at(n);for(let lane=0;lane<7;lane++)a.h.capture(true);a.h.flush();}assert.deepEqual(a.calls.map(z=>z[0]),[0,180,360,540,720,900]);a.at(1200);a.h.capture(false);a.h.flush();assert.equal(a.calls.length,6);});
test('最高优先级合并，结束和通关不连续产生两个中震',()=>{const a=fixture();a.fire('BALL_SELECTED');a.at(35);a.h.event('BALL_COMPLETED');a.h.event('LEVEL_COMPLETED');a.h.flush();a.at(180);a.h.flush();a.at(410);a.fire('LEVEL_COMPLETED');assert.deepEqual(a.calls,[[0,'light'],[180,'medium']]);a.h.newSession();a.fire('LEVEL_COMPLETED');assert.equal(a.calls.length,3);});
for(const cause of ['preference','background/ad/page','newSession'])
 test('有待发完成反馈时清理 '+cause,()=>{const a=fixture();a.fire('BALL_SELECTED');a.at(2);a.fire('BALL_COMPLETED');if(cause==='preference'){a.h.setEnabled(false);a.h.setEnabled(true);}else if(cause==='newSession')a.h.newSession();else{a.h.setActive(false);a.h.setActive(true);}a.at(300);a.h.flush();assert.equal(a.calls.length,1);a.fire('PROP_USED');assert.equal(a.calls.length,2);});
test('不支持type的基础库与无接口环境正常静默',()=>{const a=fixture(new Map(),'2.12.9');a.fire('BALL_SELECTED');assert.deepEqual(a.calls,[]);const h=new HapticService({},new Map());h.setActive(true);h.event('BALL_COMPLETED');h.flush();});
test('平台异步拒绝或抛错，不再重试且不影响下一次逻辑调用',()=>{const a=fixture(new Map(),'2.13.0',true);a.fire('BALL_SELECTED');a.at(450);a.fire('PROP_USED');assert.equal(a.calls.length,1);let count=0;const h=new HapticService({vibrateShort(){count++;throw Error('denied');}},new Map());h.setActive(true);h.event('BALL_SELECTED');h.flush();h.event('PROP_USED');h.flush();assert.equal(count,1);});
test('真实飞行180ms、直至退场结束才释放，七像素一球用时1130ms',()=>{assert.deepEqual([MOTION.land,MOTION.shell,MOTION.fly,MOTION.shift,MOTION.pulse,MOTION.depart,HAPTIC_INTERVAL],[120,70,180,100,100,120,180]);const ball={id:1,c:0,n:7},empty={grid:Array(7).fill(-1),slots:Array(5).fill(null),queue:[[],[],[],[]]},before={...empty,queue:[[ball],[],[],[]]};const v=new CaptureTimeline();v.pick(before,empty,Array.from({length:7},(_,i)=>({ballId:1,slot:0,color:0,pixel:i,remaining:6-i})),0);assert.equal(v.frame(empty,190).flights[0].t,0);assert.equal(v.frame(empty,280).flights[0].t,.5);assert.equal(v.frame(empty,370).slots[0].remaining,5);assert.equal(v.freeNormalSlots(empty,1129),4);assert.equal(v.freeNormalSlots(empty,1130),5);});
test('实际对比度判断；边缘仅画在格内且宽度随像素等比',()=>{for(const c of ['#ffffff','#fff4df','#f5f4e8'])assert(palePixel(c));for(const c of ['#132336','#bf3040','#292929'])assert(!palePixel(c));for(const side of [5,12,36]){const calls=[];paleEdges({fillRect:(...r)=>calls.push(r),strokeRect:(...r)=>calls.push(r)},0,0,side,side);assert.equal(calls.length,3);for(const [x,y,w,h] of calls){assert(x>=0&&y>=0&&x+w<=side+.0001&&y+h<=side+.0001);}assert(calls[0][3]<side*.1);}});
test('以绶带正面和真实字形边界居中，包括不对称半角留白',()=>{const ctx={save(){},restore(){},measureText:()=>({actualBoundingBoxLeft:1,actualBoundingBoxRight:79,actualBoundingBoxAscent:18,actualBoundingBoxDescent:4}),fillText(t,x,y){this.xy=[x,y];}};victoryTitle(ctx,'捕捉成功！',{x:10,y:20,w:510,h:229});assert.deepEqual(ctx.xy,[226,122]);});
test('品牌赤狐未解锁也可展示，保留手选、刷新模型不重置、离开重置且不改变收藏',()=>{const v=new HomeVisit(),fox={animalId:'animal-forest-001',collected:false},chick={animalId:'animal-domestic-001',collected:true},locked={animalId:'locked',collected:false},a=[chick,fox,locked];v.enter(a);assert.equal(v.featured,fox);assert.equal(v.choiceCount,2);assert.equal(v.collected,1);v.cycle(-1);assert.equal(v.featured,chick);v.enter([...a]);assert.equal(v.featured,chick);v.leave();v.enter(a);assert.equal(v.featured,fox);assert.equal(fox.collected,false);v.enter(a.map(c=>({...c,collected:true})));assert.equal(v.choiceCount,3);});
test('像素魔法运行文件逐字节匹配原创成品；PCM和MP3实测指标符合目标',async()=>{const root='wechat-minigame/music/pixel-magic/',q=JSON.parse(await readFile(root+'quality.json'));for(const [name,digest] of Object.entries(q.sha256))assert.equal(createHash('sha256').update(await readFile(root+name)).digest('hex'),digest);assert.deepEqual(await readFile('wechat-minigame/dist/assets/audio/sfx/win.mp3'),await readFile(root+'victory_pixel_magic_runtime.mp3'));for(const v of [q.master,q.decodedMP3]){assert(v.seconds>=1.25&&v.seconds<=1.45&&v.peakDbFS<=-3);assert.equal(v.clippedSamples,0);assert.equal(v.tail50msMax,0);}assert(q.runtimeBytes<50000);});

test('五种逻辑屏幕上，三个开关不重叠，设置底部等宽且保留原高度',async()=>{
 const {economyPanel}=await importTypeScript('wechat-minigame/src/economy-panels.ts');
 const ctx=new Proxy({measureText:t=>({width:t.length*12}),createLinearGradient:()=>({addColorStop(){}})}, {get:(o,k)=>k in o?o[k]:(()=>{})});
 for(const [w,h] of [[360,640],[375,667],[390,844],[393,852],[430,932]]){
  const actions={};economyPanel({c:ctx,w,h,m:{screen:'settings',modalBase:'play',sound:true,music:true,haptics:true},target:(r,a)=>actions[a.type]=r});
  const {music,sound,haptics,home,back}=actions;assert(music.y+music.h<=sound.y&&sound.y+sound.h<=haptics.y&&haptics.y+haptics.h<home.y);
  assert.equal(home.w,190);assert.equal(back.w,190);assert.equal(home.x,back.x);assert.equal(home.x+home.w/2,w/2);assert.equal(home.h,34);assert.equal(back.h,40);assert(home.y+home.h<back.y&&back.y+back.h<h);
 }
});
test('撤回或清网作废的待发反馈不会在之后补振',()=>{const a=fixture();a.fire('BALL_SELECTED');a.at(60);a.fire('BALL_COMPLETED');a.h.discardPending();a.at(240);a.h.flush();assert.equal(a.calls.length,1);a.fire('PROP_USED');assert.deepEqual(a.calls.at(-1),[240,'light']);});
