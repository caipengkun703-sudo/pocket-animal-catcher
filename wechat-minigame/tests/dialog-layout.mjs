import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';

const before=process.argv.includes('--before');
const source=process.argv.find(x=>x.startsWith('--dist='))?.slice(7)??'wechat-minigame/dist';
const output=resolve(process.env.AC_QA_OUTPUT??'docs/v0262.1/diagonal','dialogs');
await mkdir(output,{recursive:true});
const report={environment:'Windows Chrome, real compiled game.js in a local WeChat API Canvas host (not a physical phone)',cases:[]};
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--allow-file-access-from-files']});
report.browser=browser.version();

function observePanels(){
  const p=CanvasRenderingContext2D.prototype;
  const begin=p.beginPath,arc=p.arcTo,fill=p.fill;
  const points=new WeakMap();
  p.beginPath=function(){points.set(this,[]);return begin.call(this);};
  p.arcTo=function(x,y,...rest){
    const a=points.get(this);if(a)a.push(new DOMPoint(x,y).matrixTransform(this.getTransform()));
    return arc.call(this,x,y,...rest);
  };
  p.fill=function(...args){
    const a=points.get(this);
    if(a?.length===4&&['#fffdf4','#ffffff'].includes(this.fillStyle)){
      const xs=a.map(pt=>pt.x),ys=a.map(pt=>pt.y);
      const rect={x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
      if(this.fillStyle==='#fffdf4')window.panels={card:rect,buttons:[]};
      else window.panels?.buttons.push(rect);
    }
    return fill.apply(this,args);
  };
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1,`${a} ≠ ${b}`);
try{
  for(const size of [{width:320,height:568},{width:390,height:844},{width:430,height:932}]){
    const item={size,touches:[],errors:[]};
    const h=await openHost(browser,{size,report:item,output,directory:source});
    try{
      await h.ctx.addInitScript(observePanels);await h.page.reload();
      await h.tap('开始捕捉');await h.label('捕捉槽位');
      const sessionBefore=await h.session();assert.ok(sessionBefore);
      await h.tap('⌂ 首页');await h.label('退出当前挑战？');
      const texts=['退出当前挑战？','退出后将结束本次挑战。','继续挑战','退出挑战'];
      item.labels=await Promise.all(texts.map(t=>h.label(t)));
      item.geometry=await h.page.evaluate(()=>window.panels);
      const {card,buttons}=item.geometry,[a,b]=buttons;
      assert.equal(buttons.length,2);
      item.screenshot=(before?'before':'after')+'-wx-'+size.width+'.png';
      await h.page.screenshot({path:join(output,item.screenshot)});
      if(!before){
        near(card.x+card.w/2,size.width/2);near(card.y+card.h/2,size.height/2);
        for(const l of item.labels.slice(0,2)){near(l.x,size.width/2);assert.equal(l.align,'center');}
        near((a.x+b.x+b.w)/2,size.width/2);near(a.w,b.w);near(a.h,b.h);near(a.y,b.y);
        near(b.x-a.x-a.w,11); // one additional pixel between inset fill paths
        assert.ok(a.h>=43&&card.y>=65&&card.y+card.h<=size.height-18);
      }
      await h.tap('继续挑战');assert.deepEqual(await h.session(),sessionBefore);
      await h.tap('⌂ 首页');await h.tap('退出挑战');await h.label('开始捕捉');
      assert.equal((await h.saved()).economy.activeSessionId,null);
      assert.deepEqual(item.errors,[]);report.cases.push(item);
    }finally{await h.close();}
  }
  if(!before){
    const cards=JSON.parse(await readFile('wechat-minigame/generated/campaign.json','utf8'));
    const prior=cards.slice(0,5),seed={version:1,stats:{completed:prior.map(c=>c.levelId),
      collected:prior.map(c=>c.animalId),inventory:{undo:3,extra:3,grab:3,net:3}},active:null};
    const item={size:{width:390,height:844},levelId:cards[5].levelId,
      fixture:'Isolated V1 local save with the first five real levels complete; no actions or settlement for level 006 preloaded.',touches:[],errors:[]};
    const h=await openHost(browser,{seed,report:item,output,directory:source});
    try{
      await h.ctx.addInitScript(observePanels);await h.page.reload();await h.tap('关卡选择');await h.tap('006 · '+cards[5].name);
      await h.label('捕捉槽位');let challenge=await h.session();assert.equal(challenge.chargeable,true);assert.equal(challenge.started,false);
      await h.tap('⌂ 首页');await h.label('退出后将结束本次挑战。');
      assert.ok((await h.labels()).every(l=>!l.t.includes('扣除 1 点体力')),'unplayed exit must not show a deduction');
      await h.tap('继续挑战');const initial=(await h.saved()).economy.energy.value;
      for(let col=0;col<4&&!challenge.started;col++){await h.pick(col);challenge=await h.session();}
      assert.equal(challenge.started,true);const id=challenge.id;
      await h.tap('⌂ 首页');await h.label('退出后将结束本次挑战。');
      const warning=await h.label('退出已开始的挑战将扣除 1 点体力。');
      assert.equal(warning.align,'center');near(warning.x,195);
      item.geometry=await h.page.evaluate(()=>window.panels);
      const {card,buttons:[a,b]}=item.geometry;near(card.x+card.w/2,195);near(card.y+card.h/2,422);near(a.w,b.w);near(a.h,b.h);
      near((a.x+b.x+b.w)/2,195);near(b.x-a.x-a.w,11);
      await h.page.screenshot({path:join(output,'after-wx-paid-390.png')});
      await h.tap('继续挑战');assert.deepEqual(await h.session(),challenge);
      const afterCancel=await h.saved();assert.equal(afterCancel.economy.energy.value,initial);
      assert.equal(afterCancel.economy.ledger.filter(r=>r.kind==='settlement'&&r.sessionId===id).length,0);
      await h.tap('⌂ 首页');const point=await h.label('退出挑战');
      for(let repeat=0;repeat<2;repeat++)await h.page.touchscreen.tap(Math.round(point.x),Math.round(point.y));
      item.touches.push('退出挑战按钮坐标连续触摸两次');await h.label('开始捕捉');
      await h.page.reload();await h.label('开始捕捉');const settled=await h.saved();
      const receipts=settled.economy.ledger.filter(r=>r.kind==='settlement'&&r.sessionId===id);
      assert.equal(receipts.length,1);assert.equal(receipts[0].status,'exited');assert.equal(receipts[0].energy,-1);
      assert.equal(settled.economy.energy.value,initial-1);
      item.energy={before:initial,afterCancel:afterCancel.economy.energy.value,afterConfirmAndReload:settled.economy.energy.value};
      item.settlement=receipts[0];item.warning=warning;item.screenshot='after-wx-paid-390.png';
      assert.deepEqual(item.errors,[]);report.paid=item;
    }finally{await h.close();}
  }
}finally{await browser.close();}
await writeFile(join(output,(before?'before':'after')+'-wechat.json'),JSON.stringify(report,null,2)+'\n');
console.log('Measured',report.cases.length,'Canvas viewports and exercised both buttons in each.');
