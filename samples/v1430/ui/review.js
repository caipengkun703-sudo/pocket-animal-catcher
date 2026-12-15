'use strict'
const viewer=document.getElementById('viewer'),choices=document.getElementById('modes'),select=document.getElementById('mode')
const models=window.GalleryFixtures
const names={empty:'新玩家',old100:'旧版 100',old125:'旧版 125',partial:'部分分类',all:'全部解锁',repeat:'重复通关',invalid:'异常 ID',missing:'缺失数据',legacy100:'旧格式迁移'}
let current=models.find(x=>x.id==='partial')
function choose(p){
  current=p
  select.value=p.id
  for(const button of choices.children)button.setAttribute('aria-pressed',button.dataset.key===p.id)
  viewer.contentWindow.postMessage({kind:'album-save',save:p.save},'*')
}
for(const p of models){
  const name=names[p.id]||p.label
  const b=document.createElement('button')
  b.dataset.key=p.id
  b.innerHTML=name+'<small>'+p.count+' / 210</small>'
  b.onclick=()=>choose(p)
  choices.append(b)
  select.add(new Option(name+'　'+p.count+' / 210',p.id))
}
select.onchange=()=>choose(models.find(x=>x.id===select.value))
addEventListener('message',e=>{
  if(e.source!==viewer.contentWindow)return
  if(e.data?.kind==='album-ready')choose(current)
  if(e.data?.kind==='album-count')document.querySelector('output').textContent=e.data.value+' / 210'
})
viewer.src='index.html'
