import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {prefix} from './paid-energy-fixture.mjs';

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--allow-file-access-from-files']});
const report={touches:[],errors:[]};
const seed={canary:'unrelated official progress'};
try{
  const game=await openHost(browser,{seed,storagePrefix:prefix,directory:resolve('../v0263.1-ios-paid-six/project'),report});
  try{
    await game.tap('开始捕捉');
    const session=await game.session();
    assert.equal(session.level.order,6);
    assert.equal(session.chargeable,true);
    for(const c of [2,2,2,3,1,0,0]){
      const head=(await game.session()).runtime.queue[c][0].id;
      const deadline=Date.now()+8000;
      do{
        await game.pick(c,0,{delay:280});
        if((await game.session()).runtime.queue[c][0]?.id!==head)break;
        assert(Date.now()<deadline);
      }while(true);
    }
    await game.tap('放弃挑战');
    await game.tap('返回首页');
    assert.equal((await game.saved()).economy.energy.value,4);
    await game.page.reload();await game.label('开始捕捉');
    const save=await game.saved(),settlements=save.economy.ledger.filter(e=>e.sessionId===session.id&&e.kind==='settlement');
    assert.equal(save.economy.energy.value,4);
    assert.equal(settlements.length,1);
    assert.deepEqual([settlements[0].energyBefore,settlements[0].energyAfter],[5,4]);
    const ordinary=await game.page.evaluate(p=>Object.keys(localStorage).filter(k=>!k.startsWith(p)).map(k=>[k,localStorage.getItem(k)]),prefix);
    assert.deepEqual(ordinary,[['animal-catcher.wechat.player.v1',JSON.stringify(seed)]]);
    assert.deepEqual(report.errors,[]);
    console.log('Windows Chrome / WeChat API test host: level 6; 5 -> 4 -> 4; one settlement; official storage untouched.');
  }finally{await game.close();}
}finally{await browser.close();}
