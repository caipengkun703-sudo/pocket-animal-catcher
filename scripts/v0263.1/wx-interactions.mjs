// Observe only native paint and storage APIs. Input always enters the shipped touch handler.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';

function observe(){
  const proto=CanvasRenderingContext2D.prototype,points=new WeakMap();
  const begin=proto.beginPath,arc=proto.arcTo,fill=proto.fill,bg=proto.fillRect;
  let labels;window.renderedRects=[];window.playingMedia=[];
  proto.fillRect=function(x,y,w,h){if(this.canvas instanceof HTMLCanvasElement&&x===0&&y===0&&w>=innerWidth-1&&h>=innerHeight-1)renderedRects.length=0;return bg.apply(this,arguments);};
  proto.beginPath=function(){points.set(this,[]);return begin.call(this);};
  proto.arcTo=function(x,y){points.get(this)?.push(new DOMPoint(x,y).matrixTransform(this.getTransform()));return arc.apply(this,arguments);};
  proto.fill=function(){if(window.testProbe && labels!==testProbe.labels){labels=testProbe.labels;renderedRects.length=0;}const pts=points.get(this);
    if(this.canvas instanceof HTMLCanvasElement&&pts?.length===4){const xs=pts.map(p=>p.x/devicePixelRatio),ys=pts.map(p=>p.y/devicePixelRatio);
      const x=Math.min(...xs),y=Math.min(...ys);renderedRects.push({x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y,color:String(this.fillStyle)});}
    return fill.apply(this,arguments);
  };
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){if(!playingMedia.includes(this))playingMedia.push(this);return play.apply(this,arguments);};
}

const output=resolve('docs/v0263.1/ui/after');await mkdir(output,{recursive:true});
const directory=resolve(process.argv[2]??'wechat-minigame/dist'),browser=await chromium.launch({channel:'chrome'});
const report={environment:'Desktop Chrome offline native Canvas and HTML audio; touchscreen emulation; WeChat API host; physical phone pending.',browser:browser.version(),cases:[]};
const previous=JSON.parse(await readFile(resolve('docs/v0263.1/ui/before/legacy-player.json')));
const snapshot=JSON.parse(previous['animal-catcher.wechat.player.v2']);
const forbidden=/动物捕捉器|森林乐园|每日签到|领取签到|道具背包|^背包$/;
const closeEnough=(a,b,t=1.5)=>assert.ok(Math.abs(a-b)<=t,`${a} / ${b} beyond tolerance ${t}`);
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
async function drawnClick(h,r){const p=center(r);await h.page.touchscreen.tap(Math.round(p.x),Math.round(p.y));await h.page.waitForTimeout(100);}
async function settingsGeometry(h,size) {
  const title=await h.label('设置'),bottom=await h.label('关闭');
  const rects=await h.page.evaluate(()=>renderedRects);
  const contains=(r,p)=>r.x<=p.x&&p.x<=r.x+r.w&&r.y<=p.y&&p.y<=r.y+r.h;
  const card=rects.filter(r=>r.w>200&&r.h>100&&contains(r,title)&&contains(r,bottom)).at(-1);
  const button=rects.filter(r=>contains(r,bottom)&&r.h>=30&&r.h<=60).at(-1);
  assert(card&&button,'Visible settings card and button');
  closeEnough(center(card).x,size.width/2);closeEnough(center(card).y,size.height/2);
  closeEnough(title.x,size.width/2);closeEnough(center(button).x,size.width/2);closeEnough(bottom.x,size.width/2);
  return {card,title,button};
}
async function inspectHeader(h,size,display,expectedSettings){
  const texts=(await h.labels()).map(l=>l.t);
  assert.ok(!texts.some(t=>forbidden.test(t)));
  assert.ok(!texts.some(t=>/音乐[开关]|音效[开关]|^音效：|^背景音乐/.test(t)));
  const art=await h.page.evaluate(()=>renderedRects);
  const squares=art.filter(r=>r.y>=display.capsuleBottom&&r.y<display.capsuleBottom+65&&Math.abs(r.w-r.h)<1.5&&r.w>=30&&r.w<=50&&r.x>size.width/2)
      .sort((a,b)=>a.x-b.x);
  const unique=squares.filter((r,i)=>!i||Math.abs(squares[i-1].x-r.x)>3);
  assert.equal(unique.length,expectedSettings,JSON.stringify(unique));
  for(const r of unique){assert(r.x+r.w<=size.width+1&&r.y>=display.capsuleBottom);}
  if(expectedSettings===2){closeEnough(unique[0].w,unique[1].w);closeEnough(unique[0].y,unique[1].y);assert(unique[1].x-unique[0].x-unique[0].w>=3);}
  return unique;
}
const ECON='animal-catcher.wechat.preferences.';
const energy=async h=>(await h.saved()).economy;
async function currentAudio(h){return h.page.evaluate(()=>playingMedia.map(e=>({file:e.src.slice(e.src.lastIndexOf('/')+1),paused:e.paused,time:e.currentTime,loop:e.loop})));}
try{
  for(const [width,height,top,bottom,capsuleBottom,dpr] of [[320,568,20,0,50,2],[390,844,47,34,75,2],[430,932,59,34,91,3]]){
    const size={width,height},display={top,bottom,capsuleBottom,dpr},item={size,display,touches:[],errors:[],screens:[]};report.cases.push(item);
    const h=await openHost(browser,{output,directory,size,display,report:item});
    try{
      await h.ctx.addInitScript(observe);
      if(width===390)await h.page.evaluate(storage=>{for(const [k,v] of Object.entries(storage))localStorage.setItem(k,v);},previous);
      await h.page.reload();await h.label('开始捕捉');await h.page.waitForFunction(()=>testProbe.art.length>0);
      const header=await inspectHeader(h,size,display,2);item.homeIcons=header;
      await drawnClick(h,header[0]);await h.label('玩法说明');const lines=(await h.labels()).map(l=>l.t);
      assert(lines.some(t=>t.includes('绑定球'))&&lines.some(t=>t.includes('五个槽位')));await h.tap('关闭');
      await drawnClick(h,header[1]);item.settings=await settingsGeometry(h,size);
      if(width===390){
        const before=await h.saved();
        assert.equal(before.economy.energy.value,snapshot.economy.energy.value);
        for(const key of ['signIn','inventory','ledger'])assert.deepEqual(before.economy[key],snapshot.economy[key]);
        assert.deepEqual(before.player,snapshot.player);
        await h.tap('背景音乐：关');await h.label('背景音乐：开');await h.label('游戏音效：关');
        await h.page.waitForFunction(()=>playingMedia.some(e=>e.loop&&!e.paused&&e.currentTime>0));
        await h.tap('游戏音效：关');await h.label('游戏音效：开');await h.page.waitForFunction(()=>playingMedia.some(e=>!e.loop&&e.currentTime>0));
        item.mediaAfterEnable=await currentAudio(h);
        await h.tap('背景音乐：开');await h.page.waitForFunction(()=>playingMedia.filter(e=>e.loop).every(e=>e.paused));
        assert.equal(await h.page.evaluate(k=>localStorage.getItem(k),ECON+'sound.v1'),'on');
        await h.page.screenshot({path:join(output,'wechat-settings.png'),scale:'css'});
        await h.page.reload();await h.label('开始捕捉');await drawnClick(h,header[1]);
        await h.label('背景音乐：关');await h.label('游戏音效：开');
        item.persistedPreferences={music:'off',sound:'on'};
      }
      await h.tap('关闭');await h.tap('开始捕捉');await h.label('捕捉槽位');
      const initial=await h.session(),gears=await inspectHeader(h,size,display,1);item.battleGear=gears[0];
      await drawnClick(h,gears[0]);await h.label('设置');await h.tap('关闭');assert.deepEqual(await h.session(),initial);
      if(width===390){
        await h.tap('捕捉网');await h.label('获取捕捉网');
        assert.ok(!(await h.labels()).some(l=>l.t.includes('背包')));
        const old=await energy(h);await h.tap('广告获取 +1');await h.page.waitForTimeout(220);
        assert.deepEqual((await energy(h)).inventory,old.inventory);assert.deepEqual((await energy(h)).ads,old.ads);
        await h.page.screenshot({path:join(output,'wechat-item.png'),scale:'css'});await h.tap('关闭');
        const now=await h.saved();assert.deepEqual(now.economy.signIn,snapshot.economy.signIn);
        assert.deepEqual(now.player,snapshot.player);
        item.migration={completed:Object.keys(now.player.completed),unlocked:Object.keys(now.player.unlocked),inventory:now.economy.inventory,signIn:now.economy.signIn,unavailableAdvertDidNotGrant:true};
      }
      if(width===430){
        await h.tap('撤回');assert.equal((await energy(h)).inventory.undo,3);
        await h.tap('+1槽');assert.equal((await h.session()).runtime.slots.length,6);await h.tap('+1槽');assert.equal((await energy(h)).inventory.extra,2);
        const expanded=(await h.session()).runtime;
        await h.pick(2,0,{delay:1400});await h.tap('撤回');assert.deepEqual((await h.session()).runtime,expanded);
        await h.tap('随手拿');await h.pick(0,1,{delay:1550});
        const grabbed=(await h.session()).runtime;assert.equal(grabbed.queue[0][0].id,expanded.queue[0][0].id);
        assert.equal(grabbed.queue[0].length,expanded.queue[0].length-1);
        await h.tap('捕捉网');const net=(await h.session()).runtime;
        assert(net.grid.filter(v=>v>=0).length<grabbed.grid.filter(v=>v>=0).length);
        const e=await energy(h);assert.deepEqual(e.inventory,{undo:2,grab:2,extra:2,net:2});item.fourTools={inventory:e.inventory,ledger:e.ledger.filter(r=>r.kind==='tool-use')};
      }
      assert.deepEqual(item.errors,[]);item.passed=true;
    }finally{await h.close();}
  }
  report.passed=true;
}catch(e){report.failure=String(e?.stack??e);throw e;}finally{await writeFile(join(output,'wechat-actions.json'),JSON.stringify(report,null,2)+'\n');await browser.close();}
