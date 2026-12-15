// The standalone trial builds this module into the existing five-slot renderer.
const params=new URLSearchParams(location.search)
const initial=Math.max(0,samples.findIndex(s=>s.id===params.get('id')||s.order===Number(params.get('order'))))
let pair=samples[initial]
const category=pair.category==='insect'?'昆虫王国':'史前动物'
const noteKey='pocket-animal.stage3.manual.v1.'+pair.id+'.'+pair.fp
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
const verdicts=['待确认','通过','需调整']
const empty=()=>({memo:'',verdict:0,tags:[],at:0})
function readNote(raw){
  try{
    const note=JSON.parse(raw)
    if(!note||!Number.isInteger(note.verdict)||!verdicts[note.verdict]||!Array.isArray(note.tags)||!Number.isSafeInteger(note.at)||note.at<1||typeof note.memo!=='string')return empty()
    return {verdict:note.verdict,tags:note.tags.filter(t=>tags.includes(t)),memo:Array.from(note.memo).slice(0,96).join(''),at:note.at}
  }catch{return empty()}
}
let saved=readNote(new URLSearchParams(location.hash.slice(1)).get('note'))
try{
  const existing=readNote(localStorage.getItem(noteKey))
  if(existing.at>saved.at)saved=existing
  else if(saved.at>existing.at)localStorage.setItem(noteKey,JSON.stringify(saved))
}catch{}
let draft={...saved},changed=false,tip=saved.at?'已载入上次备注。':'仅在本机记录。'
const chart=()=> 'index.html?id='+pair.id+(saved.at?'#note='+encodeURIComponent(JSON.stringify(saved)):'')
function save(){
  const entry={...draft,at:Date.now()}
  saved=entry
  changed=false
  try{
    localStorage.setItem(noteKey,JSON.stringify(entry))
    tip='已保存到本机。'
  }catch{tip='浏览器限制存储，点「返回选关」带回本次备注。'}
  $('#chart').href=chart()
  try{history.replaceState(null,'',location.href.split('#')[0]+'#note='+encodeURIComponent(JSON.stringify(saved)))}catch{}
  if($('#saved'))$('#saved').textContent=tip
}
function exit(){if(changed)save();location.href=chart()}
$('#next').onclick=exit
$('#chart').onclick=e=>{e.preventDefault();exit()}
function identity(){
  document.title=pair.name+' · '+pair.order+' · 口袋动物捕捉'
  $('#chart').href=chart()
  $('#title').textContent=pair.name
  $('#level-id').textContent=String(pair.order)
  $('#tier').textContent=pair.badge.label+'   ·   V2 '+pair.V2
  Object.assign($('#tier').style,{color:pair.badge.ink,background:pair.badge.fill,borderColor:pair.badge.edge})
  $('#world').textContent=category+'　·　'+(pair.sample?'已验收样例':'新增关卡')
  $('#area').textContent=pair.id
  $('#species').textContent=pair.name
  const {board,palette}=pair.level
  $('#spec').textContent=board.width+' × '+board.height+'　·　'+pair.pixels+' 像素'
  $('#swatches').replaceChildren(...palette.map((color,i)=>{
    const dot=document.createElement('i')
    dot.style.backgroundColor=color
    dot.title=board.cells.filter(v=>v===i).length+' 像素'
    return dot
  }))
  if(!pair.image){
    const sprite=make(board.width,board.height),brush=sprite.getContext('2d')
    board.cells.forEach((v,i)=>{if(v>=0){brush.fillStyle=palette[v];brush.fillRect(i%board.width,Math.floor(i/board.width),1,1)}})
    pair.image=pair.shadow=sprite.toDataURL()
  }
  $('#sprite').src=pair.image
  $('#sprite').alt=pair.name
}
function review(panel){
  panel.innerHTML='<h3>本关评价</h3><div id="verdict"></div><p class="label">试玩感受 · 多选</p><div id="tags"></div><label class="label" for="memo">补充备注 · 最多 96 字</label><textarea id="memo" rows="3" maxlength="96" placeholder="例如，第 8 步需要提前预留两槽"></textarea><button id="save">保存备注</button><p id="saved" role="status"></p>'
  const mark=()=>{changed=true;$('#saved').textContent='切换手册会保留草稿，返回选关时自动保存。'}
  $('#saved').textContent=changed?'有未保存的草稿。':tip
  const sync=()=>{
    for(const [i,b] of Array.from($('#verdict').children).entries())b.setAttribute('aria-pressed',String(draft.verdict===i))
    for(const [i,b] of Array.from($('#tags').children).entries())b.setAttribute('aria-pressed',String(draft.tags.includes(tags[i])))
  }
  for(const [parent,labels] of [['#verdict',verdicts],['#tags',tags]]){
    labels.forEach((v,i)=>{
      const b=document.createElement('button')
      b.textContent=v
      b.onclick=()=>{
        if(parent==='#verdict')draft.verdict=i
        else draft.tags=draft.tags.includes(v)?draft.tags.filter(t=>t!==v):draft.tags.concat(v)
        sync();mark()
      }
      $(parent).append(b)
    })
  }
  sync()
  $('#memo').value=draft.memo
  $('#memo').oninput=e=>{draft.memo=Array.from(e.target.value).slice(0,96).join('');mark()}
  $('#save').onclick=save
}
function journal(){
  const panel=$('#panel')
  for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
  if(tab==='review')return review(panel)
  if(tab==='record'){
    panel.innerHTML='<h3>本局操作 · '+events.length+' 步</h3><p>从左到右为第 1 至 4 列。可点击首排，或按键盘 1 至 4。</p>'
    for(const [i,e] of Array.from(events.entries()).reverse()){
      const item=document.createElement('div');item.className='record'
      const header=document.createElement('strong')
      header.textContent='第 '+(i+1)+' 步　·　第 '+e.column+' 列　·　'+(e.at/1000).toFixed(1)+' 秒'
      item.append(header)
      for(const b of e.chosen){
        const chip=document.createElement('span')
        const color=document.createElement('i')
        color.className='swatch';color.style.backgroundColor=pair.level.palette[b.c]
        chip.append(color,document.createTextNode(String(b.n)+'　'));item.append(chip)
      }
      item.append(document.createTextNode('消除 '+e.captured+'　剩余 '+e.remaining+'　占用 '+e.slots+'/5'))
      panel.append(item)
    }
    return
  }
  const {queue}=pair.level
  const rows=[['难度档位',pair.badge.label],['捕捉球',queue.flat().length+' 颗'],['有效像素',pair.pixels+' 格'],['普通槽位','5 个']]
  const strategies=['随机选择','优先释放槽位','优先消除像素','三步前瞻']
  panel.innerHTML='<h3>V2 难度评分</h3><p class="metric">'+pair.V2+'</p><dl>'+rows.map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl><hr><h3>策略模拟通关率</h3><dl>'+pair.policy.map((v,i)=>'<dt>'+strategies[i]+'</dt><dd>'+(v*100).toFixed(2)+'%</dd>').join('')+'</dl><p>每种策略两组种子，每组 1000 局。该数据只反映策略模拟表现。</p>'
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;journal();$('#panel').scrollTop=0}
