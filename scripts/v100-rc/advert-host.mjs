// Passed into openHost before the unmodified release bundle. The browser is offline.
export function installAdvertProbe() {
  const state = window.adProbe = {shows: [], objects: [], failures: [], sounds: [], removedLabels: [], fault:null};
  wx.getAppBaseInfo=()=>({SDKVersion:'3.9.0'});
  wx.getAccountInfoSync=()=>({miniProgram:{envVersion:'develop'}});
  const fill=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(value,...args){
    if (/视频获取\s*\+1|获取(撤回|撤销|随手拿|捕捉网|增加槽位)/.test(String(value))) state.removedLabels.push(String(value));
    return fill.call(this,value,...args);
  };
  const mediaPlay=HTMLMediaElement.prototype.play, listened=new WeakSet();
  HTMLMediaElement.prototype.play=function(...args){
    if(!listened.has(this)){
      listened.add(this);
      this.addEventListener('playing',()=>state.sounds.push({path:this.src.split('/').pop(),action:'playing'}));
    }
    state.sounds.push({path:this.src.split('/').pop(),action:'play'});
    return mediaPlay.apply(this,args);
  };
  const oldWrite=wx.setStorageSync;
  wx.setStorageSync=(key,value)=>{
    oldWrite(key,value);
    if (!state.captureGrant || key!=='animal-catcher.wechat.player.v2') return;
    let save=JSON.parse(value);
    if(save.type==='wx-chunks') save=JSON.parse(Array.from({length:save.count},(_,i)=>localStorage.getItem(key+'.'+save.bank+'.'+i)).join(''));
    const reward=Object.values(save.economy.ads).at(-1);
    if (reward?.scene===state.captureGrant && reward.claimed && save.economy.inventory[state.captureGrant]===1) {
      state.snapshot=Object.entries(localStorage);
      state.captureGrant=null;
    }
  };
  function overlay(){
    const guard=document.createElement('div'); guard.dataset.testVideo='yes';
    guard.setAttribute('aria-label','离线微信视频接口测试');
    guard.style.cssText='position:fixed;inset:0;background:#172837ec;color:white;z-index:100;display:grid;place-content:center;text-align:center;font:600 18px system-ui;pointer-events:none;';
    const title=document.createElement('div');title.textContent='离线广告接口测试';
    const details=document.createElement('div');details.textContent='SDK 替身 · 未播放真实广告';details.style.cssText='font:14px system-ui;margin:10px 0 20px';
    const bar=document.createElement('div');bar.style.cssText='width:100%;height:3px;background:#a5d5bc;transform-origin:left;';
    bar.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:850,fill:'forwards'});
    guard.append(title,details,bar);document.body.append(guard);return guard;
  }
  wx.createRewardedVideoAd=options=>{
    const n={options,closes:new Set(),errors:new Set(),loads:new Set(),destroyed:false};
    state.objects.push(n);
    return {
      async load(){
        if (state.fault==='no-fill') {state.fault=null;const e={errCode:1004,errMsg:'no fill'};state.failures.push(e);n.errors.forEach(f=>f(e));throw e;}
        for (const f of n.loads) f({});
      },
      async show(){
        state.shows.push(options.adUnitId);
        if (state.fault==='show') {state.fault=null;throw {errCode:1003,errMsg:'show failed'};}
        state.active=n;n.mask=overlay();
      },
      onLoad:f=>n.loads.add(f),offLoad:f=>n.loads.delete(f),onClose:f=>n.closes.add(f),offClose:f=>n.closes.delete(f),
      onError:f=>n.errors.add(f),offError:f=>n.errors.delete(f),destroy(){n.destroyed=true;n.mask?.remove();}
    };
  };
  state.close=ended=>{
    if (!state.active?.mask?.isConnected) throw Error('No visible SDK substitute');
    const callbacks=[...state.active.closes];
    state.active.mask.remove();
    for(const f of callbacks){f({isEnded:ended});f({isEnded:ended});}
  };
  // Film the physical positions of genuine touchscreen taps without adding any game handlers.
  document.addEventListener('touchstart',event=>{
    if(!state.filming)return;
    const touch=event.changedTouches[0],marker=document.createElement('span');
    marker.style.cssText='position:fixed;pointer-events:none;border:2px solid #e5ad38;z-index:110;border-radius:50%;height:30px;width:30px;left:'+(touch.clientX-16)+'px;top:'+(touch.clientY-16)+'px';
    document.body.append(marker);
    marker.animate([{transform:'scale(.6)',opacity:.95},{transform:'scale(1.7)',opacity:0}],{duration:440}).finished.then(()=>marker.remove());
  },{capture:true,passive:true});
}
