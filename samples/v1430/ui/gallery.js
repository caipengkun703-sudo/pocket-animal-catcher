// Offline player view. The owner of the preview supplies a decoded, read-only save.
;(() => {
  'use strict'
  const {groups,animals}=window.GALLERY
  const $=selector=>document.querySelector(selector)
  const tabs=$('#tabs'),list=$('#cards'),atlas=$('#atlas'),layer=$('#layer')
  const groupOf=new Map(groups.map(g=>[g.id,g]))
  const byId=new Map(animals.map(a=>[a.animalId,a]))
  const members=new Map(groups.map(g=>[g.id,animals.filter(a=>a.group===g.id).sort((a,b)=>a.pos-b.pos)]))
  let current=groups[0],owned=new Set(),origin=null,raf=0
  const encoded=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  const adjacent=(g,d)=>groups[(groups.indexOf(g)+d+groups.length)%groups.length]
  const count=g=>members.get(g.id).filter(a=>owned.has(a.animalId)).length
  function fitTab(){
    const active=tabs.querySelector('[aria-pressed=true]')
    if(active)tabs.scrollLeft=active.offsetLeft-(tabs.clientWidth-active.offsetWidth)/2
  }
  // Only visited 208px thumbnails can remain cached. Never retain a 512px detail.
  const small=new Map()
  function hydrate(){
    // Only the viewport plus one neighbouring row. Avoid retaining images from past categories.
    raf=0
    if(!list.firstChild)return
    const row=list.firstChild.offsetHeight
    const lo=list.scrollTop-row,hi=list.scrollTop+list.clientHeight+row
    for(const card of list.children){
      const img=card.querySelector('img')
      const visible=card.offsetTop+row>lo&&card.offsetTop<hi
      if(visible&&!img.hasAttribute('src')){
        const id=card.dataset.id,cached=small.get(id)
        if(cached&&cached.dataset.url===img.dataset.url)img.replaceWith(cached)
        else{img.src=img.dataset.url;small.set(id,img)}
      }else if(!visible&&img.hasAttribute('src')){
        const stub=img.cloneNode(false)
        stub.removeAttribute('src')
        img.replaceWith(stub)
      }
    }
  }
  function queue(){if(!raf)raf=requestAnimationFrame(hydrate)}
  list.addEventListener('scroll',queue,{passive:true})
  new ResizeObserver(()=>{fitTab();queue()}).observe(list)
  function select(g){
    current=g
    const cards=members.get(g.id),n=count(g)
    $('#total').textContent=owned.size+' / '+animals.length
    $('#group').textContent=g.name
    $('#progress').textContent='已捕捉 '+n+' / '+cards.length
    $('.track i').style.width=(n*100/cards.length)+'%'
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',tab.dataset.group===g.id)
    list.innerHTML=cards.map(a=>{
      const yes=owned.has(a.animalId),name=encoded(a.name)
      return '<button class="card '+(yes?'owned':'locked')+'" data-id="'+encoded(a.animalId)+'" aria-label="第'+a.n+'关 '+name+' '+(yes?'已解锁':'未解锁')+'">'+
        '<span class="visual"><img decoding="async" alt="" data-url="'+encoded(yes?a.card:a.lockedCard)+'"></span>'+
        '<span class="identity '+(a.name.length>4?'long':'')+'"><span>'+a.n+'</span>'+name+'</span></button>'
    }).join('')
    list.scrollTop=0
    fitTab()
    hydrate()
  }
  function dismiss(){
    layer.hidden=true
    layer.replaceChildren()
    atlas.inert=false
    if(origin?.isConnected)origin.focus({preventScroll:true})
    origin=null
  }
  function dialog(html){
    if(layer.hidden)origin=document.activeElement
    layer.innerHTML='<article class="sheet"><button class="close" aria-label="关闭">×</button>'+html+'</article>'
    layer.hidden=false
    atlas.inert=true
    layer.querySelector('.close').focus({preventScroll:true})
  }
  function detail(a){
    const yes=owned.has(a.animalId)
    dialog('<h2 id="title">'+encoded(a.name)+'</h2><h3>'+current.name+'　·　第 '+a.n+' 关</h3>'+
      '<div class="portrait"><img alt="'+encoded(a.name)+(yes?'':'剪影')+'" src="'+encoded(yes?a.hd:a.shadow)+'"></div>'+
      '<p>'+(yes?encoded(a.caption):'通关第 '+a.n+' 关，解锁'+encoded(a.name)+'。')+'</p>'+
      '<button class="btn green back">返回图鉴</button>')
  }
  let shown
  function scene(g){
    shown=g
    const actor=members.get(g.id).find(a=>owned.has(a.animalId))
    dialog('<h2 id="title">'+g.scene+'</h2><h3>已捕捉 '+count(g)+' / '+members.get(g.id).length+'</h3>'+
      '<div class="stage '+g.id+'"><img class="island" src="'+g.island+'" alt="'+g.scene+'浮岛">'+
      (actor?'<img class="actor" src="'+actor.hd+'" alt="'+encoded(actor.name)+'">':'')+'</div>'+
      '<div class="pair"><button class="btn" data-turn="-1">‹ 上一座</button><button class="btn" data-turn="1">下一座 ›</button></div>'+
      '<button class="btn green enter">查看'+g.name+'图鉴</button>')
  }
  tabs.innerHTML=groups.map(g=>'<button class="btn" data-group="'+g.id+'" aria-label="'+g.name+'">'+g.short+'</button>').join('')
  $('nav').onclick=e=>{
    const el=e.target.closest('button')
    if(!el)return
    select(el.dataset.group?groupOf.get(el.dataset.group):adjacent(current,+el.dataset.dir))
  }
  list.onclick=e=>{
    const el=e.target.closest('button')
    if(el)detail(byId.get(el.dataset.id))
  }
  $('#islands').onclick=()=>scene(current)
  layer.onclick=e=>{
    const b=e.target.closest('button')
    if(e.target===layer||b?.matches('.back,.close'))dismiss()
    else if(b?.matches('.enter')){dismiss();select(shown)}
    else if(b?.dataset.turn)scene(adjacent(shown,+b.dataset.turn))
  }
  window.addEventListener('keydown',e=>{
    if(layer.hidden)return
    if(e.key==='Escape')dismiss()
    if(e.key==='Tab'){
      const keys=layer.querySelectorAll('button')
      const start=keys[0],end=keys[keys.length-1]
      if((e.shiftKey&&document.activeElement===start)||(!e.shiftKey&&document.activeElement===end)){
        e.preventDefault()
        ;(e.shiftKey?end:start).focus()
      }
    }
  })
  function load(save){
    if(!layer.hidden)dismiss()
    small.clear()
    owned=GalleryCollection.read(animals,save)
    select(current)
  }
  if(parent===window)load(window.albumInitial)
  else{
    window.addEventListener('message',e=>{
      if(e.source!==parent||e.data?.kind!=='album-save')return
      load(e.data.save)
      parent.postMessage({kind:'album-count',value:owned.size},'*')
    })
    parent.postMessage({kind:'album-ready'},'*')
  }
})()
