// Offline browser adapter. Runs the exact JavaScript emitted for wx, with local files only.
;(()=>{
  'use strict'
  const canvas=document.getElementById('surface'), listeners=new Map()
  const files=window.stage52Textures=Object.create(null)
  const url=path=>path.startsWith('data:')?path:new URL('../wechat-review/'+path,document.baseURI).href
  const viewport=()=>({windowWidth:canvas.clientWidth,windowHeight:canvas.clientHeight,pixelRatio:devicePixelRatio||1})
  const fire=(k,e)=>{for(const fn of [...listeners.get(k)||[]])fn(e)}
  const error=({title,content})=>{
    const el=document.querySelector('#error')
    el.textContent=title+'。'+content
    el.hidden=false
  }
  const ram=new Map()
  let storage
  try{storage=localStorage}catch{}
  function key(k){if(!k.startsWith('pocket.animals.52.r1:'))throw Error('体验存档路径错误');return k}
  function audio(){
    const e=new Audio()
    return {
      set src(v){e.src=url(v)},set loop(v){e.loop=v},set volume(v){e.volume=v},
      get paused(){return e.paused},get currentTime(){return e.currentTime},get duration(){return e.duration},
      seek(v){try{e.currentTime=v}catch{}},
      play:()=>e.play().catch(()=>{}),pause:()=>e.pause(),stop(){e.pause();e.currentTime=0},
      destroy(){e.pause();e.removeAttribute('src')},
      onPlay:f=>e.addEventListener('playing',f),onPause:f=>e.addEventListener('pause',f),
      onError:f=>e.addEventListener('error',f),onEnded:f=>e.addEventListener('ended',f)
    }
  }
  window.GameGlobal=window
  const wx=window.wx={
    getWindowInfo:viewport,getSystemInfoSync:viewport,
    createCanvas:()=>canvas,createOffscreenCanvas({width,height}){
      return Object.assign(document.createElement('canvas'),{width,height})
    },
    getFileSystemManager:()=>({readFile({filePath,success,fail}){
      queueMicrotask(()=>files[filePath]?success({data:files[filePath]}):fail())
    }}),
    createImage(){
      const img=new Image(),desc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
      Object.defineProperty(img,'src',{set(path){desc.set.call(img,url(path))},get(){return desc.get.call(img)}})
      return img
    },
    loadSubpackage({name,success,fail}){
      if(!/^gallery\d{2}$/.test(name))throw Error('仅支持本地分包')
      const tag=document.createElement('script')
      tag.src=name+'.js'
      tag.onload=()=>{tag.remove();success()}
      tag.onerror=()=>{tag.remove();fail({errMsg:'local package missing'})}
      document.head.append(tag)
      return {}
    },
    createInnerAudioContext:audio,
    getStorageSync:k=>storage?storage.getItem(key(k))||'':ram.get(key(k))||'',
    setStorageSync:(k,v)=>storage?storage.setItem(key(k),v):ram.set(key(k),v),
    removeStorageSync:k=>storage?storage.removeItem(key(k)):ram.delete(key(k)),
    showModal:error
  }
  for(const k of ['TouchStart','TouchMove','TouchEnd','TouchCancel','Hide','Show','WindowResize']){
    const set=new Set();listeners.set(k,set)
    wx['on'+k]=fn=>set.add(fn)
    wx['off'+k]=fn=>set.delete(fn)
  }
  const down=new Map()
  for(const [name,k] of Object.entries({pointerdown:'TouchStart',pointerup:'TouchEnd',pointermove:'TouchMove',pointercancel:'TouchCancel'})){
    canvas.addEventListener(name,e=>{
      const id=e.pointerId
      if(name==='pointerdown')canvas.setPointerCapture(id)
      else if(!down.has(id))return
      const rect=canvas.getBoundingClientRect()
      const pt={clientX:e.clientX-rect.left,clientY:e.clientY-rect.top,identifier:id}
      if(name==='pointerdown'||name==='pointermove')down.set(id,pt)
      else down.delete(id)
      e.preventDefault()
      fire(k,{touches:[...down.values()],changedTouches:[pt]})
    })
  }
  document.querySelector('#restart').addEventListener('click',()=>location.reload())
  document.addEventListener('visibilitychange',()=>fire(document.hidden?'Hide':'Show'))
  window.addEventListener('resize',()=>fire('WindowResize'))
})()
