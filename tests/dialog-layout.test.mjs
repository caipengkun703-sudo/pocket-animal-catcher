import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const result=await build({entryPoints:['wechat-minigame/src/economy-panels.ts'],bundle:true,define:{__WECHAT_DEV_ADS__:'true'},format:'esm',write:false});
const {economyPanel}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
function draw(screen,chargeable=true){
  const labels=[],targets=[];
  const c={save(){},restore(){},beginPath(){},moveTo(){},arcTo(){},arc(){},closePath(){},fill(){},stroke(){},
    measureText:text=>({width:[...text].length*13}),fillText(text,x,y){labels.push({text,x,y,align:this.textAlign});}};
  const m={screen,adState:'playing',adReady:true,adScene:'energy',economy:{simulatedAds:true,
    energy:{enabled:true,value:0,maximum:5,remainingMs:300000,adAmount:2,adUsed:0,adDailyLimit:5},
    rescue:{available:true,chargeable,chargeOnExit:chargeable,reason:'观看测试广告可将两颗未完成球移至救援区。',used:0,limit:1}}};
  economyPanel({c,m,w:320,h:481,viewport:{x:0,y:-69,w:320,h:568},target:(r,a)=>targets.push({...r,type:a.destination??a.type})});
  return {labels,targets};
}
for(const [screen,first,second] of [['exit-confirm','cancel-exit','confirm-exit'],['energy','ad','back'],
  ['rescue','retry','home'],['advert','sim-complete','sim-close']]){
  test('Canvas confirmation geometry and hit targets: '+screen,()=>{
    const {targets,labels}=draw(screen);
    const title=labels[0];assert.equal(title.x,160);assert.equal(title.align,'center');
    const a=targets.find(x=>x.type===first),b=targets.find(x=>x.type===second);
    assert.ok(a&&b);assert.equal(a.w,b.w);assert.equal(a.h,screen==='energy'?34:44);assert.equal(a.h,b.h);
    if(screen==='energy'){assert.ok(b.y>a.y+a.h);assert.equal(a.x+a.w/2,160);assert.equal(b.x+b.w/2,160);}
    else {assert.equal(a.y,b.y);assert.equal(b.x-a.x-a.w,10);assert.equal((a.x+b.x+b.w)/2,160);}
    for(const r of [a,b])assert.ok(r.x>=0&&r.x+r.w<=320&&r.y>0&&r.y+r.h<481);
    if(screen==='exit-confirm'){
      for(const line of ['退出当前挑战？','退出后将结束本次挑战。','退出已开始的挑战将扣除 1 点体力。']){
        const label=labels.find(l=>l.text===line);assert.equal(label?.x,160);assert.equal(label.align,'center');
      }
      const free=draw(screen,false);assert.ok(free.labels.every(l=>!l.text.includes('扣除')));
      assert.deepEqual(free.targets.map(r=>r.type),targets.map(r=>r.type));
    }
  });
}
