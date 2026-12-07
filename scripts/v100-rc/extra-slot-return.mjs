import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openStage} from '../../wechat-minigame/packed-level.mjs';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {installAdvertProbe} from './advert-host.mjs';

// Run against an unchanged V0.30.1 checkout to create genuine legacy saves via its own rules.
const baseline=process.argv[2];
if(!baseline)throw Error('Supply the 3c647e9 V0.30.1 checkout for the legacy-save fixtures');
const dir=resolve('docs/v100-rc/interaction/slot-return');
await mkdir(dir,{recursive:true});
const {OperationsSession}=await importTypeScript(join(baseline,'wechat-minigame/src/operations-session.ts'));
const levels=JSON.parse(await readFile(join(baseline,'wechat-minigame/generated/runtime-campaign.json'))).map(openStage);
const report={source:'Windows Chrome offline Canvas and controlled WeChat SDK/lifecycle callbacks; no real ad display.',cases:[],touches:[],errors:[],screens:[]};
const cases=[
  {name:'visible-from-first-touch',steps:['close']},
  {name:'show-before-close',steps:['hide','show','close']},
  {name:'close-before-foreground',steps:['interrupt','hide','close','show','end']},
  {name:'close-before-show-promise',steps:['hide','interrupt','close','resolve','end','show'],delayed:true},
  {name:'legacy-spent-expanded',used:'expanded'},
  {name:'legacy-spent-reverted',used:'reverted'}
];
function nativeLifecycle(){
  const hooks=window.slotProbe={};wx.onAudioInterruptionBegin=f=>{hooks.interrupt=f;};wx.onAudioInterruptionEnd=f=>{hooks.end=f;};
  const original=wx.createRewardedVideoAd;
  wx.createRewardedVideoAd=opts=>{
    const native=original(opts),start=native.show;
    native.show=async()=>{
      await start();
      if(hooks.delayed)await new Promise(resolve=>{hooks.resolve=resolve;});
    };
    return native;
  };
}
const setup=new Function('('+installAdvertProbe.toString()+')();('+nativeLifecycle.toString()+')();');
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
report.browser=browser.version();
async function inspect(h,n){
  const denominator='0/'+n;
  await h.label(denominator);
  const drawn=await h.page.evaluate(expected=>{
    const top=testProbe.labels.find(l=>l.t==='捕捉槽位').y,bottom=testProbe.labels.find(l=>l.t==='撤回').y;
    const plus=testProbe.labels.filter(l=>l.t==='+'&&l.y>=top-13&&l.y<bottom);
    const el=document.querySelector('canvas'),bounds=el.getBoundingClientRect(),ctx=el.getContext('2d'),last=plus.at(-1);
    const sx=el.width/bounds.width,sy=el.height/bounds.height;
    const rect={x:Math.max(0,Math.round((last.x-bounds.x-28)*sx)),y:Math.max(0,Math.round((last.y-bounds.y-28)*sy)),w:Math.round(56*sx),h:Math.round(56*sy)};
    const data=ctx.getImageData(rect.x,rect.y,rect.w,rect.h).data;
    let bonusStroke=0;
    for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-187)+Math.abs(data[i+1]-141)+Math.abs(data[i+2]-223)<20 && data[i+3]>225)bonusStroke++;
    return {denominator:expected,emptyCenters:plus.map(l=>({x:Math.round(l.x),y:Math.round(l.y)})),rightmostInside:last.x+20<bounds.right,bonusPurplePixels:bonusStroke};
  },denominator);
  assert.equal(drawn.emptyCenters.length,n);
  assert(drawn.rightmostInside);
  if(n===6)assert(drawn.bonusPurplePixels>10);
  else assert.equal(drawn.bonusPurplePixels,0);
  return drawn;
}
try{
 for(const scenario of cases){
  const storage=new Map(),config=structuredClone(DEFAULT_CONFIG);
  config.initialTools={undo:scenario.used==='reverted'?1:0,extra:scenario.used?1:0,grab:0,net:0};
  const game=new OperationsSession(levels,storage,{catalogAnimals:levels,config});
  assert(game.start(levels[0].levelId).ok);
  if(scenario.used==='reverted')assert(game.pick(2).ok);
  if(scenario.used)assert(game.tool('extra').ok);
  if(scenario.used==='reverted')assert(game.tool('undo').ok);
  storage.set('animal-catcher.wechat.capture-practice.v1','completed');
  const h=await openHost(browser,{output:dir,report,beforeGame:setup,size:{width:393,height:852},display:{top:46,bottom:34,capsuleBottom:88,dpr:3}});
  try {
    await h.page.evaluate(rows=>{for(const [k,v] of rows)localStorage.setItem(k,v);},[...storage]);await h.page.reload();
    await h.label('继续上次挑战');await h.tap('继续上次挑战');
    const n=scenario.used==='expanded'?6:5,before=await inspect(h,n);
    const row={...scenario,before};
    await h.tap('撤回');assert.equal(await h.page.evaluate(()=>adProbe.shows.length),0);
    await h.page.evaluate(flag=>{slotProbe.delayed=flag;},!!scenario.delayed);
    await h.tap('+1槽');
    if(!scenario.used){
      await h.page.waitForFunction(()=>adProbe.shows.length===1);
      for(const step of scenario.steps){
        await h.page.evaluate(s=>{
          if(s==='hide'||s==='show')for(const fn of testProbe[s])fn();
          else if(s==='close')adProbe.close(true);
          else slotProbe[s]();
        },step);await h.page.waitForTimeout(75);
      }
    }
    row.after=await inspect(h,scenario.used?n:6);
    const s=await h.saved();row.remainingInventory=s.economy.inventory.extra;
    row.grants=s.economy.ledger.filter(e=>e.kind==='ad-tool'&&e.tools?.extra===1).length;
    row.uses=s.economy.ledger.filter(e=>e.kind==='tool-use'&&e.tool==='extra').length;
    row.shows=await h.page.evaluate(()=>adProbe.shows.length);
    assert.equal(row.remainingInventory,0);assert.equal(row.uses,1);assert.equal(row.grants,Number(!scenario.used));assert.equal(row.shows,Number(!scenario.used));
    if(scenario.name==='visible-from-first-touch')await h.shot('sixth-slot');
    report.cases.push(row);
  }finally{await h.close();}
 }
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await writeFile(join(dir,'observations.json'),JSON.stringify(report,null,2)+'\n');await browser.close();}
console.log('Six rendered-slot and lifecycle cases passed in the offline host.');
