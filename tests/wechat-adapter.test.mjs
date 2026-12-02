import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../wechat-minigame/src/rewarded-ads.ts',import.meta.url))],
  bundle:true,platform:'node',format:'esm',write:false});
const {rewardedAds,TestVideo,makeReceiptId}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
function recordStore(){
  const actions=[];
  return {actions,async dispatch(action){actions.push(action);return {};}};
}

test('微信正式广告不可用时不建立流水，不影响后续调用',async()=>{
  const store=recordStore(),ads=rewardedAds(store,null);
  for(const scene of ['energy','revive','net','extra','undo','grab']){
    assert.equal((await ads.show(scene)).status,'unavailable');
    assert.equal(ads.busy,false);
  }
  assert.deepEqual(store.actions,[]);
});
test('测试广告延迟前不能领取，切后台立即关闭且未发奖',async()=>{
  const store=recordStore(),states=[];
  const video=new TestVideo((state,ready)=>states.push([state,ready]));
  const ads=rewardedAds(store,video);
  const shown=ads.show('extra');
  await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(states,[['loading',false]]);
  video.choose('complete');assert.equal(ads.busy,true);
  await assert.rejects(ads.show('undo'),/已有广告/);
  ads.cancel();
  assert.equal((await shown).status,'closed');
  assert.equal(store.actions.some(a=>a.type==='ad-claim'),false);
});
test('模拟广告加载失败被记录，无完整播放回调时不能领奖',async()=>{
  const store=recordStore(),video=new TestVideo(()=>{}),ads=rewardedAds(store,video);
  const shown=ads.show('net');
  await new Promise(r=>setTimeout(r,0));
  video.choose('fail');
  assert.equal((await shown).status,'load-failed');
  assert.deepEqual(store.actions.map(x=>x.type),['ad-begin','ad-state']);
});
test('同一时刻产生的微信流水标识互异并可保存',()=>{
  const ids=Array.from({length:1000},()=>makeReceiptId());
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.every(id=>/^[a-z0-9-]{1,90}$/.test(id)));
});
