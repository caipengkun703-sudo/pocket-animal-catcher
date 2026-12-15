// This function runs in a fresh offline Playwright context, never in the delivered web folder.
export function observe({prefix, insets, clock}) {
  const surface = () => document.getElementById('surface')
  const q = window.probe = {labels:[], pictures:[], errors:[], packs:[], images:[], frames:0, reads:0}
  const base = CanvasRenderingContext2D.prototype
  const {fillText, fillRect, drawImage} = base
  function point(c,x,y) {
    const m = c.getTransform(), r = c.canvas.getBoundingClientRect()
    return {x:r.left + (m.a*x + m.c*y + m.e)*r.width/c.canvas.width,
      y:r.top + (m.b*x + m.d*y + m.f)*r.height/c.canvas.height}
  }
  base.fillRect = function(x,y,w,h) {
    if (this.canvas.id === 'surface' && !x && !y && w >= this.canvas.clientWidth-1 && h >= this.canvas.clientHeight-1) {
      q.labels = []
      q.pictures = []
      q.actor = null
      ++q.frames
    }
    return fillRect.apply(this,arguments)
  }
  base.fillText = function(t,x,y) {
    if (this.canvas.id === 'surface') q.labels.push({t:String(t),...point(this,x,y)})
    return fillText.apply(this,arguments)
  }
  // Observe the URL assigned to each Image during the readFile callback, then record
  // the destination of each successful draw on the visible canvas. No image retention.
  const paths = new WeakMap(), layers = new WeakMap()
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  let currentFile
  Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(value){
    if (currentFile && value !== 'data:image/webp;base64,' + window.stage52Textures[currentFile]) {
      q.errors.push('Unmatched WebP data ' + currentFile)
    }
    const path = currentFile?.replace(/\.bin$/,'') ?? value.split('/wechat-review/').pop()
    paths.set(this,path)
    q.images.push(new WeakRef(this))
    this.addEventListener('error',()=>q.errors.push('Image decode failed ' + path), {once:true})
    src.set.call(this,value)
  }})
  base.drawImage = function(image,...rect) {
    const result = drawImage.apply(this,arguments)
    // The home actor composites its model into a private canvas and assembles it
    // in 64 pieces. Only allow a screenshot after it draws the full layer.
    if (this.canvas.id !== 'surface' && paths.has(image) && rect.length===4) layers.set(this.canvas,paths.get(image))
    if (this.canvas.id === 'surface' && layers.has(image) && rect.length===2) q.actor=layers.get(image)
    if (this.canvas.id === 'surface' && paths.has(image)) {
      const [x,y,w=image.width,h=image.height] = rect.slice(-4)
      const p = point(this,x,y), b = point(this,x+w,y+h)
      q.pictures.push({path:paths.get(image), ...p, w:b.x-p.x, h:b.y-p.y})
    }
    return result
  }
  let host
  Object.defineProperty(window,'wx',{get:()=>host,set(api) {
    host = api
    const fs = api.getFileSystemManager(), load = api.loadSubpackage
    api.loadSubpackage = options => {
      q.packs.push(options.name)
      return load(options)
    }
    api.getFileSystemManager = () => ({readFile(options) {
      q.reads++
      fs.readFile({...options,success(result) {
        currentFile = options.filePath
        try {options.success(result)} finally {currentFile = undefined}
      },fail() {
        q.errors.push('Missing file ' + options.filePath)
        options.fail()
      }})
    }})
    api.onMemoryWarning = fn => {q.memoryWarning=fn}
    if (insets) {
      const info = api.getWindowInfo
      api.getWindowInfo = () => {
        const original = info()
        return {...original,safeArea:{top:insets.top, left:insets.left,
          bottom:original.windowHeight-insets.bottom, right:original.windowWidth-insets.right}}
      }
      api.getMenuButtonBoundingClientRect = () => ({bottom:insets.capsule})
    }
  }})
  q.at = t => q.labels.findLast(item=>item.t===t)
  q.frame = () => ({labels:q.labels,pictures:q.pictures})
  q.save = (legacy=false) => {
    const bank = localStorage.getItem(prefix+'last')
    const k = prefix+bank+':'+(legacy?'':'v120:')+'animal-catcher.wechat.player.v2'
    const v = JSON.parse(localStorage.getItem(k))
    return v?.type === 'wx-chunks' ? JSON.parse(Array.from({length:v.count},
      (_,i)=>localStorage.getItem(k+'.'+v.bank+'.'+i)).join('')) : v
  }
  if (!clock) return
  // Only proof replays step past animation delays. Gallery, memory and layout tests
  // use the normal browser clock and native mouse input.
  let now=Date.now(), serial=0
  const callbacks = new Map()
  Date.now = () => now
  window.requestAnimationFrame = fn => {callbacks.set(++serial,fn);return serial}
  window.cancelAnimationFrame = id => callbacks.delete(id)
  q.tick = (ms=900) => {
    now+=ms
    const batch=[...callbacks.values()]
    callbacks.clear()
    for(const fn of batch) fn(now)
  }
  HTMLCanvasElement.prototype.setPointerCapture = function(){}
  q.tap = (x,y) => {
    for(const type of ['pointerdown','pointerup']) surface().dispatchEvent(
      new PointerEvent(type,{pointerId:1, clientX:x, clientY:y, bubbles:true}))
  }
  q.press = t => {
    const p = q.at(t)
    if(!p) throw Error('Missing '+t+' — '+q.labels.map(x=>x.t).slice(-25))
    q.tap(p.x,p.y)
  }
}
