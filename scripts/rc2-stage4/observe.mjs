export function observe(){
 const p=window.s4={frames:[],decode:[],loops:[],timers:[],active:0,peakActive:0,peakCache:0,cache:0,tick:0,layers:0};
 const raf=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),ids=new Set();
 window.requestAnimationFrame=fn=>{const id=raf(t=>{ids.delete(id);const n=p.tick;fn(t);if(p.tick!==n)p.frames.push(t);});ids.add(id);p.peakActive=Math.max(p.peakActive,ids.size);return id;};
 window.cancelAnimationFrame=id=>{ids.delete(id);cancel(id);};
 const intervals=new Set(),timeouts=new Set(),interval=setInterval.bind(window),ci=clearInterval.bind(window),timeout=setTimeout.bind(window),ct=clearTimeout.bind(window);
 window.setInterval=(fn,ms,...args)=>{const id=interval(fn,ms,...args);intervals.add(id);return id;};
 window.clearInterval=id=>{intervals.delete(id);ci(id);};
 window.setTimeout=(fn,ms,...args)=>{const id=timeout(()=>{timeouts.delete(id);fn(...args);},ms);timeouts.add(id);return id;};
 window.clearTimeout=id=>{timeouts.delete(id);ct(id);};
 const create=wx.createCanvas.bind(wx),image=wx.createImage.bind(wx),off=wx.createOffscreenCanvas?.bind(wx);
 if(off)wx.createOffscreenCanvas=arg=>{p.layers++;return off(arg);};
 wx.createImage=()=>{const im=image();const t=performance.now();im.addEventListener('load',()=>p.decode.push(performance.now()-t));return im;};
 const tagged=new WeakSet(),set=Map.prototype.set,del=Map.prototype.delete,clear=Map.prototype.clear;
 Map.prototype.set=function(k,v){const result=set.call(this,k,v);if(typeof k==='string'&&/^(assets|gallery\d\d)\//.test(k)&&v instanceof HTMLImageElement){tagged.add(this);p.cache=this.size;p.peakCache=Math.max(p.cache,p.peakCache);}return result;};
 Map.prototype.delete=function(k){const result=del.call(this,k);if(tagged.has(this))p.cache=this.size;return result;};
 Map.prototype.clear=function(){const r=clear.call(this);if(tagged.has(this))p.cache=0;return r;};
 wx.createCanvas=()=>{const cv=create(),c=cv.getContext('2d'),fill=c.fillRect.bind(c),text=c.fillText.bind(c),draw=c.drawImage.bind(c);
 c.fillRect=(x,y,w,h)=>{if(!x&&!y&&w>=innerWidth-1&&h>=innerHeight-1)p.tick++;return fill(x,y,w,h);};
 c.fillText=(t,...args)=>{if((t==='开始捕捉'||t==='继续上次挑战')&&p.firstHome===undefined)p.firstHome=performance.now();return text(t,...args);};
 c.drawImage=(im,...args)=>{if(im instanceof HTMLImageElement&&p.firstTexture===undefined)p.firstTexture=performance.now();return draw(im,...args);};
 return cv;};
 p.sample=()=>({at:performance.now(),paints:p.tick,sampledFrames:p.frames.length,pendingRAF:ids.size,intervals:intervals.size,timeouts:timeouts.size,cache:p.cache,peakCache:p.peakCache,offscreenCreated:p.layers,decoded:p.decode.length});
}
