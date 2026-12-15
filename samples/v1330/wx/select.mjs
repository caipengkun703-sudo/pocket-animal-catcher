import {surface,webButton} from '../../../wechat-minigame/src/web-paint.ts'
import {line,circle,star} from '../../../wechat-minigame/src/paint.ts'
import {legendRow} from '../../v1230-labels/wx/labels.mjs'
const white='#fffef6',ink='#234a54',sea='#1d7685',muted='#52727a',green='#218359'
const chapters={
  domestic:'家养动物',forest:'森林动物',grassland:'草原动物',ocean:'海洋动物',
  zoo:'动物园',prehistoric:'史前动物',insect:'昆虫王国'
}
const keys=Object.keys(chapters),legend=__LEGEND__
const history=__ARCHIVE__.map(r=>({...r,badge:legend.find(b=>b.label===r.label)}))
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
const verdicts=['待确认','通过','需调整']
const prefix='pocket-animal.stage33.manual.v1.'
const blank=()=>({verdict:0,tags:[],memo:''})
const safeText=(s,n=96)=>typeof s==='string'?Array.from(s).slice(0,n).join(''):''
const checkNote=x=>x&&Number.isInteger(x.verdict)&&verdicts[x.verdict]&&Array.isArray(x.tags)&&x.tags.every(t=>tags.includes(t))&&typeof x.memo==='string'
const noteKey=s=>prefix+s.id+'.'+s.fp

export function selectScreen({c,list,txt,thumbnail,area,start,refresh}){
  const all=history.concat(list), groups=keys.filter(k=>list.some(s=>s.category===k))
  let scene='list',category=groups[0],focus=list[0],draft,fromGame=false,editing=''
  let status='',backScene='list',selectedNote=null,query='',page=0,zoom=false,proofPage=0
  let payload='',chunks=[],part=0,copyEpoch=0
  const cache=new Map()
  const notes=s=>{
    if(!cache.has(s.id)){
      let parsed=null
      try{const raw=wx.getStorageSync?.(noteKey(s));parsed=raw?JSON.parse(raw):null}catch{}
      cache.set(s.id,checkNote(parsed)?parsed:null)
    }
    return cache.get(s.id)
  }
  const go=next=>{scene=next;refresh()}
  function view(s){
    focus=s
    if(s.level){category=s.category;go('inspect')}
    else go('curve')
  }
  function comment(sample,ingame=false){
    focus=sample
    const record=notes(sample)||blank()
    draft={verdict:record.verdict,tags:record.tags.slice(),memo:safeText(record.memo)}
    status='';fromGame=ingame;selectedNote=sample;backScene=scene;go('note')
  }
  function save(){
    const entry={...draft,tags:draft.tags.slice(),at:Date.now()}
    cache.set(selectedNote.id,entry)
    try{
      const k=noteKey(selectedNote),text=JSON.stringify(entry)
      wx.setStorageSync(k,text)
      if(wx.getStorageSync(k)!==text)throw Error()
      status='已保存到本机'
    }catch{status='仅本次打开有效，请截图留存'}
    refresh()
  }
  function exportNotes(){
    const rows=[]
    for(const s of list){
      const r=notes(s)
      if(r)rows.push({id:s.id,order:s.order,name:s.name,fingerprint:s.fp,verdict:verdicts[r.verdict],tags:r.tags,memo:r.memo,at:r.at})
    }
    payload=JSON.stringify({format:'pocket-animal-stage33',version:1,notes:rows})
    const chars=Array.from(payload)
    chunks=[]
    for(let i=0;i<chars.length;i+=480)chunks.push(chars.slice(i,i+480).join(''))
    part=0;status='';go('export')
  }
  function copy(data){
    const token=++copyEpoch
    const done=message=>{if(token===copyEpoch&&scene==='export'){status=message;refresh()}}
    const fail=()=>done('复制失败，可分段复制或截图')
    if(!wx.setClipboardData)return fail()
    try{wx.setClipboardData({data,success:()=>done('已复制到剪贴板'),fail})}catch{fail()}
  }
  function capture(e){
    if(typeof e?.value!=='string')return
    if(editing==='note')draft.memo=safeText(e.value)
    if(editing==='search'){query=safeText(e.value,18);page=0}
  }
  const finishTyping=e=>{
    if(!editing)return
    capture(e);editing='';refresh()
  }
  wx.onKeyboardInput?.(e=>{if(editing){capture(e);refresh()}})
  wx.onKeyboardConfirm?.(e=>{if(editing){finishTyping(e);wx.hideKeyboard?.({})}})
  wx.onKeyboardComplete?.(finishTyping)
  wx.onHide(()=>finishTyping())
  function input(kind){
    const search=kind==='search'
    const fallback=()=>{editing='';status=search?'键盘不可用，可从曲线定位':'此设备无法输入，可选标签后保存';refresh()}
    if(!wx.showKeyboard||!wx.onKeyboardInput||!(wx.onKeyboardConfirm||wx.onKeyboardComplete))return fallback()
    editing=kind;status=''
    try{wx.showKeyboard({defaultValue:search?query:draft.memo,maxLength:search?18:96,multiple:false,confirmHold:false,confirmType:search?'search':'done',fail:fallback})}catch{fallback()}
    refresh()
  }
  function endInput(){
    if(!editing)return
    editing='';wx.hideKeyboard?.({})
  }
  let T,B,L,R,A,C,H
  function btn(x,y,w,h,s,action,on=false,max=14){
    const box={x,y,w,h}
    const size=Math.min(max,h*.45,(w-9)/Math.max(1,Array.from(s).length))
    webButton(c,box,s,on?'#48b978':white,on?'#fff':sea,size,on?'#26865b':'#abd1ca',3,12)
    area(box,action)
  }
  function badge(b,x,y,h=20){
    const w=h*2.18
    surface(c,{x:x-w/2,y:y-h/2,w,h},h/2,b.fill,b.edge,1)
    txt(b.label,x,y,h*.61,b.ink,750)
  }
  function header(title,label,back){
    btn(L,T,58,33,label,back,false,13)
    txt(title,C,T+16,Math.min(20,(A-128)/title.length),ink,800)
  }
  function arrows(items,step){
    const i=items.indexOf(focus)
    return items[(i+step+items.length)%items.length]
  }
  function title(s,y){
    txt('第 '+s.order+' 关  ·  '+s.id+'  ·  '+chapters[s.category],C,y,13,muted,600)
    txt(s.name,C,y+30,Math.min(24,(A-34)/s.name.length),ink,820)
  }
  function tile(s,x,y,w,h){
    const shape={x,y,w,h},saved=notes(s)
    surface(c,shape,15,white,'#fff',2,'#b8d9ce',3)
    const side=Math.min(w*.235,h-7)
    surface(c,{x:x+5,y:y+(h-side)/2,w:side,h:side},11,['#fff0dc','#def4ec','#f8eacb','#daeff9','#efedfc','#ffe8d5','#def4dc'][keys.indexOf(s.category)])
    thumbnail(s.level,x+5+side/2,y+h/2,side-5)
    const mid=x+side+16,bw=Math.min(24,h*.36)
    txt(s.name,mid,y+h*.33,Math.min(18,h*.31,(w-side-120)/s.name.length),ink,790,'left')
    txt('第 '+s.order+' 关  ·  '+s.pixels+' 格',mid,y+h*.71,Math.min(h*.22,13),muted,570,'left')
    badge(s.badge,x+w-49,y+h/2,bw)
    txt('›',x+w-11,y+h/2,19,muted)
    if(saved)circle(c,x+10,y+9,4.3,['#7f9ea5','#42aa70','#d57c37'][saved.verdict],white)
    area(shape,()=>view(s))
  }
  const categoryList=()=>list.filter(s=>s.category===category)
  function main(){
    const items=categoryList(),gap=7
    const ht=Math.min(H,758),t=T+(H-ht)/2
    txt('口袋动物捕捉',C,t+13,22,ink,850)
    star(c,C-91,t+13,7,'#ffb548');star(c,C+91,t+13,7,'#ffb548')
    groups.forEach((k,i)=>{
      const row=Math.floor(i/4),count=Math.min(4,groups.length-row*4)
      const w=(A-(count-1)*gap)/count
      btn(L+(i%4)*(w+gap),t+39+row*42,w,34,chapters[k],()=>{
        category=k;focus=categoryList()[0];refresh()
      },category===k,14)
    })
    const h=(ht-201-gap*4)/5
    items.forEach((s,i)=>tile(s,L,t+129+i*(h+gap),A,h))
    const y=t+ht-60,w=(A-2*gap)/3
    btn(L,y,w,34,'查找关卡',()=>{query='';status='';page=0;go('search');input('search')},true)
    btn(L+w+gap,y,w,34,'难度曲线',()=>{zoom=false;go('curve')})
    btn(R-w,y,w,34,'导出备注',exportNotes)
    txt('新增 '+list.length+' 关　·　仅本地试玩　·　不消耗体力',C,t+ht-5,Math.min(12,A/24),muted,550)
  }
  function search(){
    header('查找关卡','选关',()=>{endInput();go('list')})
    const t=T+Math.max(0,(H-670)/2)
    const box={x:L,y:t+50,w:A-68,h:42}
    surface(c,box,12,white,editing?sea:'#b5d7cd',2)
    txt(query||'输入关号或动物名',L+12,box.y+21,Math.min(15,(A-92)/Math.max(query.length,10)),query?ink:muted,590,'left')
    area(box,()=>{if(!editing)input('search')})
    btn(R-60,box.y,60,40,'清空',()=>{endInput();query='';page=0;status='';refresh()})
    const q=query.trim().replace(/^第\s*(\d+)\s*关?$/,'$1')
    const hits=q?all.filter(s=>s.name.includes(q)||String(s.order)===q||s.id===q.toUpperCase()):list
    const size=6,pages=Math.max(1,Math.ceil(hits.length/size))
    const h=Math.min(69,(H-182)/size)
    txt(status||(!q?'新关试玩 · 旧关仅查看难度':hits.length?'找到 '+hits.length+' 关，点选查看':'没有匹配的关卡'),C,t+112,13,muted,590)
    hits.slice(page*size,(page+1)*size).forEach((s,i)=>{
      const row={x:L,y:t+132+i*h,w:A,h:h-6}
      surface(c,row,12,white,'#fff',1,'#bddbd2',2)
      txt(String(s.order),L+25,row.y+row.h/2,15,sea,730)
      txt(s.name,L+51,row.y+row.h/2,Math.min(16,(A-187)/s.name.length),ink,740,'left')
      badge(s.badge,R-91,row.y+row.h/2,20)
      txt(s.level?'试玩 ›':'曲线 ›',R-34,row.y+row.h/2,14,s.level?green:muted,700)
      area(row,()=>{endInput();zoom=false;view(s)})
    })
    if(pages>1){
      const y=t+139+h*size
      const skip=d=>{endInput();page=(page+d+pages)%pages;refresh()}
      btn(L,y,A*.28,33,'上一页',()=>skip(-1))
      btn(R-A*.28,y,A*.28,33,'下一页',()=>skip(1))
      txt((page+1)+' / '+pages,C,y+17,14,muted)
    }
  }
  function inspect(){
    const s=focus,l=s.level
    header('新增关卡','选关',()=>go('list'))
    const t=T+Math.max(0,(H-735)/2)
    title(s,t+60)
    const y=t+110,bh=Math.min(H-282,A*1.06),w=Math.min(A,bh*1.42)
    surface(c,{x:C-w/2,y,w,h:bh},22,'#fff9eb','#fff',2,'#b8d9ce',3)
    thumbnail(l,C,y+bh/2,Math.min(w,bh)-24)
    const footer=y+bh+21
    badge(s.badge,C-48,footer,21)
    txt('V2  '+s.V2+' 分',C+28,footer,15,ink,730)
    txt(l.board.width+' × '+l.board.height+'　·　'+s.pixels+' 格　·　'+s.balls+' 颗球　·　'+s.pairs+' 对绑定',C,footer+28,Math.min(13,A/24),muted,600)
    const has=notes(s)
    const w2=(A-10)/2
    btn(L,footer+49,w2,38,has?'查看备注':'验收备注',()=>comment(s))
    btn(C+5,footer+49,w2,38,'通关证明',()=>{proofPage=0;go('proof')})
    btn(L,footer+98,A,42,'开始挑战',()=>start(s),true,16)
    btn(R-74,T,34,33,'‹',()=>view(arrows(list,-1)),false,22)
    btn(R-34,T,34,33,'›',()=>view(arrows(list,1)),false,22)
  }
  function proof(){
    const s=focus,seq=s.sequence
    header('五槽通关证明','返回',()=>go('inspect'))
    const t=T+Math.max(0,(H-645)/2),per=70,pages=Math.ceil(seq.length/per)
    title(s,t+57)
    txt('共 '+seq.length+' 步  ·  峰值 '+s.peak+' 槽  ·  双选 '+s.pairs+' 次',C,t+121,15,sea,710)
    txt('按从左往右第 1 至 4 列操作，双选只记一列',C,t+150,Math.min(13,A/23),muted)
    const rowH=Math.min(46,(H-252)/7),dx=(A-57)/10
    surface(c,{x:L,y:t+170,w:A,h:rowH*7+10},16,white,'#fff',2,'#b8d9ce',3)
    const first=proofPage*per
    for(let i=0;i<per&&i+first<seq.length;i++){
      const x=L+44+dx*(i%10+.5),y=t+175+(Math.floor(i/10)+.5)*rowH
      const col=Number(seq[first+i])
      if(i%10===0)txt((i+first+1)+'',L+22,y,13,muted,700)
      circle(c,x,y,Math.min(13,dx*.445),['','#bbe8ed','#c3eac9','#ffe3ae','#eed8f7'][col])
      txt(String(col),x,y,Math.min(16,dx*.68),ink,780)
    }
    const py=t+192+rowH*7
    const skip=d=>{proofPage=(proofPage+d+pages)%pages;refresh()}
    if(pages>1){
      btn(L,py,A*.25,35,'上一页',()=>skip(-1))
      btn(R-A*.25,py,A*.25,35,'下一页',()=>skip(1))
    }
    txt((proofPage+1)+' / '+pages,C,py+18,14,muted,700)
    txt('无道具、广告及救援  ·  余量 0 格',C,py+51,13,green,650)
  }
  function curve(){
    header('难度曲线','选关',()=>{if(!focus.level)focus=categoryList()[0];go('list')})
    btn(R-68,T,68,33,zoom?'看全程':'看分类',()=>{zoom=!zoom;refresh()},zoom,13)
    const points=zoom?all.filter(s=>s.category===focus.category):all
    const t=T+Math.max(0,(H-680)/2)
    const x=L+35,y=t+113,w=A-53,h=Math.min(317,H-329)
    const ceiling=Math.max(50,Math.ceil(Math.max(...all.map(s=>s.V2))/10)*10)
    const dx=w/(points.length-1)
    const xFor=i=>x+i*dx,height=v=>y+h*(1-v/ceiling)
    const ix=points.indexOf(focus)
    txt((zoom?chapters[focus.category]:'全部分类')+'　·　'+points.length+' 关　·　按关号排列',C,t+54,14,sea,690)
    surface(c,{x:L,y:y-33,w:A,h:h+66},19,white,'#fff',2,'#b8d9ce',3)
    txt('V2',x-15,y-16,11,muted)
    for(let value=0;value<=ceiling;value+=10){
      const yy=height(value)
      txt(String(value),x-15,yy,11,muted)
      line(c,[[x,yy],[x+w,yy]],'#d4e2da',1)
    }
    const every=zoom?5:35
    const pts=points.map((s,i)=>[xFor(i),height(s.V2)])
    line(c,pts,'#91aba3',zoom?2:1.1)
    line(c,[[xFor(ix),y-6],[xFor(ix),y+h+4]],sea,1.5)
    for(let i=0;i<points.length;i++){
      const s=points[i],[xx,yy]=pts[i]
      circle(c,xx,yy,zoom?2.5:1.2,s.badge.ink)
      if(i===0||(i+1)%every===0&&points.length-1-i>=every*.6||i===points.length-1)txt(String(s.order),xx,y+h+17,11,i===ix?sea:muted,700)
    }
    circle(c,xFor(ix),height(focus.V2),5,focus.badge.ink,'#fff')
    for(let i=0;i<points.length;i++){
      const hitL=i===0?L:xFor(i)-dx/2,hitR=i===points.length-1?R:xFor(i)+dx/2
      area({x:hitL,y:y-12,w:hitR-hitL,h:h+40},()=>{focus=points[i];refresh()})
    }
    const base=y+h+58
    legendRow(c,legend,C,base,A)
    txt('点曲线定位，前后按钮微调',C,base+30,13,muted,550)
    txt(focus.order+' · '+focus.name+'　'+focus.badge.label+'  V2 '+focus.V2,C,base+60,Math.min(18,A/(focus.name.length+13)),ink,800)
    txt(chapters[focus.category]+(focus.level?'　·　新增关卡':'　·　原关仅供对照'),C,base+85,13,muted,580)
    const step=dir=>{focus=arrows(points,dir);refresh()}
    const wButton=A*.23
    btn(L,base+106,wButton,40,'前一关',()=>step(-1))
    btn(R-wButton,base+106,wButton,40,'后一关',()=>step(1))
    btn(L+wButton+8,base+106,A-2*wButton-16,40,focus.level?'查看关卡':'返回新增',()=>{
      if(focus.level)view(focus)
      else{category=groups.includes(focus.category)?focus.category:groups[0];focus=categoryList()[0];go('list')}
    },true,16)
  }
  function clipboard(){
    header('导出备注','选关',()=>{++copyEpoch;go('list')})
    const t=T+Math.max(0,(H-590)/2)
    const count=list.filter(s=>notes(s)).length
    txt('本机已有 '+count+' / '+list.length+' 条验收记录',C,t+75,18,sea,780)
    txt('导出仅写入剪贴板，请自行保管备注。',C,t+109,Math.min(14,A/20),muted)
    if(!count){
      txt('打开关卡并保存备注后再导出',C,t+185,15,ink)
      return
    }
    btn(L,t+137,A,44,'复制全部记录',()=>copy(payload),true,16)
    txt('复制失败时可按顺序复制分段，再拼在一起。',C,t+219,Math.min(13,A/22),muted)
    const skip=d=>{++copyEpoch;status='';part=(part+d+chunks.length)%chunks.length;refresh()}
    if(chunks.length>1){
      btn(L,t+250,A*.28,37,'上一段',()=>skip(-1))
      btn(R-A*.28,t+250,A*.28,37,'下一段',()=>skip(1))
    }
    txt((part+1)+' / '+chunks.length,C,t+269,15,ink)
    btn(L,t+310,A,40,'复制第 '+(part+1)+' 段',()=>copy(chunks[part]))
    txt(status,C,t+390,14,green)
  }
  function note(){
    const s=selectedNote
    const back=()=>{endInput();fromGame=false;go(backScene)}
    header('验收备注','返回',back)
    const t=T+Math.max(0,(H-590)/2),gap=7,w=(A-gap*2)/3
    const action=f=>()=>{if(editing)return;f();status='';refresh()}
    txt(s.order+' · '+s.name+'  /  '+s.id,C,t+60,Math.min(18,A/(s.name.length+11)),sea,770)
    const m={x:L,y:t+83,w:A,h:111},unit=Math.min(13,(A-24)/20)
    surface(c,m,15,white,editing?sea:'#b5d7cd',2)
    txt((editing?'输入中':'点此填写备注')+'　'+Array.from(draft.memo).length+'/96',L+12,m.y+16,12,muted,580,'left')
    const chars=Array.from(draft.memo.replace(/[\r\n]/g,' ')), columns=Math.floor((A-24)/unit)
    const rows=5,off=editing?Math.max(0,chars.length-columns*rows):0
    for(let i=0;i<rows;i++){
      const j=off+i*columns
      const more=i===rows-1&&chars.length>j+columns
      const v=chars.slice(j,j+columns-(more?1:0)).join('')+(more?'…':'')
      txt(v,L+12,m.y+36+i*(unit+3),unit,ink,540,'left')
    }
    area(m,()=>{if(!editing){status='';input('note')}})
    const b=t+203
    verdicts.forEach((v,i)=>btn(L+i*(w+gap),b,w,36,v,action(()=>draft.verdict=i),i===draft.verdict))
    tags.forEach((v,i)=>{
      const on=draft.tags.includes(v)
      btn(L+(i%3)*(w+gap),b+54+Math.floor(i/3)*44,w,34,v,action(()=>{draft.tags=on?draft.tags.filter(t=>t!==v):draft.tags.concat(v)}),on,13)
    })
    btn(C-92,b+196,184,42,'保存备注',()=>{if(!editing)save()},true,16)
    txt(status||'仅存本机，不影响正式存档',C,b+262,Math.min(13,A/20),status?green:muted,650)
  }
  return {
    get overlay(){return scene==='note'&&fromGame},
    listPage(){scene='list';fromGame=false;editing=''},
    comment,
    draw(layout){
      ;({T,B,L,R,A,C}=layout)
      H=B-T
      ;({list:main,search,inspect,curve,note,proof,export:clipboard})[scene]()
    }
  }
}
