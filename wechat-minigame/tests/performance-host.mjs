// Browser-only instrumentation installed before the unchanged player bundle.
import {installCanvasHost} from './canvas-host.mjs';

export async function installPerformanceHost(context,packages) {
  // Keeping the platform shim and measurement hook in one init script guarantees order on reload.
  await context.addInitScript({content:'('+installCanvasHost.toString()+')('+JSON.stringify({prefix:'animal-catcher.wechat.player.v1',packages})+');('+observe.toString()+')();'});
}

function observe() {
  const p=window.perfProbe={frames:[],touches:[],paints:0,reads:0,writes:0,readMs:0,writeMs:0,
    images:0,layers:0,audios:0,destroyedAudio:0,listeners:0,transactions:0,homeReady:null,firstArt:null,
    recordFrames:false,requests:0,pending:0,labels:new Map(),boardFrames:0};
  const nativeRaf=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
  const scheduled=new Set();
  window.requestAnimationFrame=cb=>{
    const id=nativeRaf(stamp=>{
      scheduled.delete(id);p.pending=scheduled.size;
      const before=p.paints,t=performance.now();
      cb(stamp);
      if(p.recordFrames&&p.paints>before)p.frames.push({stamp,duration:performance.now()-t,paints:p.paints-before});
    });
    p.requests++;scheduled.add(id);p.pending=scheduled.size;return id;
  };
  window.cancelAnimationFrame=id=>{scheduled.delete(id);p.pending=scheduled.size;nativeCancel(id);};
  for(const [name,n,duration] of [['getStorageSync','reads','readMs'],['setStorageSync','writes','writeMs']]){
    const original=wx[name];
    wx[name]=(...args)=>{const start=performance.now();try{return original(...args);}finally{p[n]++;p[duration]+=performance.now()-start;}};
  }
  const originalCanvas=wx.createCanvas.bind(wx),images=wx.createImage.bind(wx),audio=wx.createInnerAudioContext.bind(wx);
  wx.createCanvas=()=>{
    const canvas=originalCanvas(),c=canvas.getContext('2d');
    // Avoid the general QA host's per-label DOM layout query; sample only navigation and queue labels.
    const proto=CanvasRenderingContext2D.prototype;
    c.fillRect=function(x,y,w,h){if(x===0&&y===0&&w>=innerWidth-1&&h>=innerHeight-1){p.paints++;p.labels.clear();}return proto.fillRect.call(this,x,y,w,h);};
    c.fillText=function(text,x,y,...more){
      if(['开始捕捉','⌂ 首页','继续挑战','退出挑战','捕捉槽位','重开'].includes(text)){
        const m=this.getTransform(),dpr=devicePixelRatio;
        p.labels.set(text,{x:(m.a*x+m.c*y+m.e)/dpr+(this.textAlign==='left'?3:0),y:(m.b*x+m.d*y+m.f)/dpr});
        if(text==='开始捕捉'&&p.homeReady===null)p.homeReady=performance.now();
        if(text==='捕捉槽位')p.boardFrames++;
      }
      return proto.fillText.call(this,text,x,y,...more);
    };
    c.drawImage=function(img,...args){if(img.dataset?.asset&&p.firstArt===null)p.firstArt=performance.now();return proto.drawImage.call(this,img,...args);};
    return canvas;
  };
  wx.createOffscreenCanvas=({width,height})=>{p.layers++;return new OffscreenCanvas(width,height);};
  wx.createImage=()=>{p.images++;return images();};
  wx.createInnerAudioContext=()=>{
    p.audios++;const instance=audio(),destroy=instance.destroy;
    instance.destroy=()=>{p.destroyedAudio++;return destroy();};return instance;
  };
  for(const name of ['onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onHide','onShow','onWindowResize']){
    const original=wx[name];if(!original)continue;
    wx[name]=fn=>{p.listeners++;return original((...args)=>{
      const t=performance.now();fn(...args);
      if(name==='onTouchEnd'){p.transactions++;if(p.recordFrames)p.touches.push(performance.now()-t);}
    });};
  }
  window.readPerformanceSave=()=>{
    const key='animal-catcher.wechat.player.v2',raw=JSON.parse(localStorage.getItem(key)||'null');
    if(raw?.type==='wx-chunks')return JSON.parse(Array.from({length:raw.count},(_,i)=>localStorage.getItem(key+'.'+raw.bank+'.'+i)).join(''));
    return raw;
  };
}
