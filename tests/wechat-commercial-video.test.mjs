import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const result=await build({entryPoints:['wechat-minigame/src/wechat-video.ts'],write:false,bundle:true,format:'esm',platform:'node'});
const {wechatVideo}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const units={undo:'one-shared-tool-slot',net:'one-shared-tool-slot',energy:'another-slot'};

function client({version='3.7.7',create,show}={}){
  const instances=[],failures=[],loads=[];
  const host={getAppBaseInfo:()=>({SDKVersion:version}),createRewardedVideoAd(options){
    create?.();
    const sdk={
      options,showCalls:0,destroyCalls:0,
      load:async()=>{},show:async()=>{sdk.showCalls++;await show?.();},
      onClose(fn){this.closed=fn;},offClose(fn){assert.equal(fn,this.closed);this.closed=null;},
      onError(fn){this.error=fn;},offError(fn){assert.equal(fn,this.error);this.error=null;},
      onLoad(fn){this.loaded=fn;},offLoad(fn){assert.equal(fn,this.loaded);this.loaded=null;},
      destroy(){this.destroyCalls++;}
    };
    instances.push(sdk);return sdk;
  }};
  const api=wechatVideo(host,units,(scene,id)=>loads.push([scene,id]),(...args)=>failures.push(args));
  function request(scene,id,controller=new AbortController()){
    return api.adapter.play({scene,rewardId:id,signal:controller.signal,onState:async state=>assert.equal(state,'playing')});
  }
  return {api,instances,failures,loads,request};
}

test('无填充分享页自 3.7.7 起显式禁用，旧多实例基础库正常加载',async()=>{
  for(const [version,disable] of [['2.8.0',false],['3.7.6',false],['3.7.7',true],['3.10.1',true],['4.0.0',true]]){
    const f=client({version});
    f.api.preload('undo');await turn();
    const [sdk]=f.instances;
    assert.equal(sdk.options.multiton,true);
    assert.equal(sdk.options.disableFallbackSharePage,disable?true:undefined);
    assert.equal(sdk.showCalls,0);
    f.api.discard();assert.equal(sdk.destroyCalls,1);
  }
});
test('平台报告兜底分享时按无填充处理，完整关闭事件不能授奖',async()=>{
  const f=client();f.api.preload('undo');
  f.instances[0].loaded({useFallbackSharePage:true});
  const terminal=await f.request('undo','u1');
  assert.equal(terminal,'load-failed');
  assert.equal(f.instances[0].showCalls,0);
  assert.deepEqual(f.failures,[['undo','u1',{kind:'no-fill',code:1004,phase:'load'}]]);
});
test('共用道具位的前一个关闭和错误回调无法完成后一请求或更改其提示',async()=>{
  const f=client(),first=f.request('undo','u2');await turn();
  const old=f.instances[0],oldClose=old.closed,oldError=old.error;
  oldClose({isEnded:false});assert.equal(await first,'closed');
  const next=f.request('net','n1');await turn();const current=f.instances[1];
  assert.notEqual(old,current);assert.equal(old.options.adUnitId,current.options.adUnitId);
  const before=f.api.failure;
  oldClose({isEnded:true});oldError({errCode:1004});
  assert.equal(f.api.failure,before);assert.deepEqual(f.failures,[]);
  current.closed({isEnded:true});assert.equal(await next,'completed');
  assert.deepEqual(f.loads,[['undo','u2'],['net','n1']]);
  assert.equal(old.destroyCalls,1);assert.equal(current.destroyCalls,1);
});
test('SDK 同时返回 promise 和事件错误只记录一次，可重新选择其他场景',async()=>{
  const f=client();f.api.preload('energy');
  const [sdk]=f.instances;
  const reason={errCode:1000,errMsg:'request:fail network disconnected'};
  sdk.load=async()=>{sdk.error(reason);throw reason;};
  assert.equal(await f.request('energy','e1'),'load-failed');
  assert.deepEqual(f.failures,[['energy','e1',{kind:'network',code:1000,phase:'load'}]]);
  const next=f.request('net','n2');await turn();f.instances[1].error({errCode:1003});
  assert.equal(await next,'play-failed');
  assert.deepEqual(f.failures[1],['net','n2',{kind:'sdk',code:1003,phase:'playback'}]);
});
test('创建广告组件异常按当前请求记录一次且不尝试显示',async()=>{
  const f=client({create(){throw {errCode:1002};}});
  assert.equal(await f.request('undo','u3'),'load-failed');
  assert.deepEqual(f.failures,[['undo','u3',{kind:'sdk',code:1002,phase:'load'}]]);
  assert.equal(f.api.nativeOverlay,false);
});
test('关闭时只接受布尔真，缺失参数或展示失败均不能确认完整观看',async()=>{
  for(const event of [undefined,{}, {isEnded:'true'}, {isEnded:1}]){
    const f=client(),ad=f.request('energy','e2');await turn();
    f.instances[0].closed(event);assert.equal(await ad,'closed');
  }
  const f=client({show(){f.instances[0].closed({isEnded:true});throw {errCode:1003};}});
  assert.equal(await f.request('net','n3'),'play-failed');
  assert.deepEqual(f.failures,[['net','n3',{kind:'sdk',code:1003,phase:'show'}]]);
});
test('取消未确认的原生遮罩后可恢复操作，迟到 SDK 事件被丢弃',async()=>{
  const controller=new AbortController(),f=client();
  const first=f.request('net','cancelled',controller);await turn();
  const sdk=f.instances[0],close=sdk.closed,err=sdk.error;
  controller.abort();assert.equal(await first,'closed');assert.equal(f.api.nativeOverlay,false);
  close({isEnded:true});err({errCode:1004});
  assert.equal(sdk.destroyCalls,1);assert.deepEqual(f.failures,[]);
});
test('清理监听器抛错仍销毁对象，已获确认的结果可正常结算',async()=>{
  const f=client(),first=f.request('undo','u4');await turn();const sdk=f.instances[0];
  sdk.offClose=()=>{throw Error('native callback already removed');};
  sdk.offError=()=>{throw Error('native callback already removed');};
  sdk.closed({isEnded:true});
  assert.equal(await first,'completed');assert.equal(sdk.destroyCalls,1);
  const next=f.request('energy','e3');await turn();f.instances[1].closed({isEnded:false});
  assert.equal(await next,'closed');
});
test('加载或拉起不返回时自动恢复为失败，迟到回调不能升级为完成',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const phase of ['load','show']){
    const f=client();
    f.api.preload('net');
    const sdk=f.instances[0];
    let resolve;
    const delayed=new Promise(done=>{resolve=done;});
    sdk[phase]=()=>delayed;
    const play=f.request('net','timeout-'+phase);
    await turn();
    const close=sdk.closed;
    t.mock.timers.tick(phase==='load'?15000:20000);
    assert.equal(await play,phase==='load'?'load-failed':'play-failed');
    assert.deepEqual(f.failures,[['net','timeout-'+phase,{kind:'timeout',phase}]]);
    assert.equal(f.api.nativeOverlay,false);
    resolve();close({isEnded:true});await turn();
    assert.equal(sdk.destroyCalls,1);
  }
});
test('前一弹窗预加载的分享通知不会污染当前体力广告',async()=>{
  const f=client();f.api.preload('undo');await turn();
  const stale=f.instances[0].loaded;
  const promise=f.request('energy','clean');await turn();
  stale({useFallbackSharePage:true});
  f.instances[1].closed({isEnded:true});
  assert.equal(await promise,'completed');assert.deepEqual(f.failures,[]);
});
