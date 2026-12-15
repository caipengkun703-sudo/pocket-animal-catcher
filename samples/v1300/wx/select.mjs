import {surface,webButton} from '../../../wechat-minigame/src/web-paint.ts'
import {line,circle,star} from '../../../wechat-minigame/src/paint.ts'
import {numbered,legendRow} from '../../v1230-labels/wx/labels.mjs'
const white='#fffef6',ink='#234a54',sea='#1d7685',muted='#52727a',green='#25916e'
const chapters={prehistoric:'史前动物',insect:'昆虫王国'}
const fields=['全部','新增','样例','史前','昆虫']
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
const verdicts=['待确认','通过','需调整']
const prefix='pocket-animal.stage3.manual.v1.'
const blank=()=>({verdict:0,tags:[],memo:''})
const safeText=s=>typeof s==='string'?Array.from(s).slice(0,96).join(''):''
const checkNote=x=>x&&Number.isInteger(x.verdict)&&verdicts[x.verdict]&&Array.isArray(x.tags)&&x.tags.every(t=>tags.includes(t))&&typeof x.memo==='string'
const noteKey=s=>prefix+s.id+'.'+s.fp
const pageSize=8

export function selectScreen({c,list,txt,thumbnail,area,start,refresh}){
  let scene='list',filter=0,page=0,group=0,focus=list[0],draft,fromGame=false,editing=false
  let status='',backScene='list',selectedNote=null
  const cache=new Map()
  const notes=s=>{
    if(!cache.has(s.id)){
      let parsed=null
      try{const raw=wx.getStorageSync?.(noteKey(s));parsed=raw?JSON.parse(raw):null}catch{}
      cache.set(s.id,checkNote(parsed)?parsed:null)
    }
    return cache.get(s.id)
  }
  const selectable=()=>list.filter(s=>filter===0||filter===1&&!s.sample||filter===2&&s.sample||filter===3&&s.category==='prehistoric'||filter===4&&s.category==='insect')
  const go=next=>{scene=next;refresh()}
  function view(s){
    focus=s
    if(!selectable().includes(s))filter=0
    page=Math.floor(selectable().indexOf(s)/pageSize)
    go('inspect')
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
  const finishTyping=e=>{
    if(editing&&draft){
      if(typeof e?.value==='string')draft.memo=safeText(e.value)
      editing=false;refresh()
    }
  }
  wx.onKeyboardInput?.(e=>{if(editing&&draft){draft.memo=safeText(e.value);refresh()}})
  wx.onKeyboardConfirm?.(e=>{if(editing){finishTyping(e);wx.hideKeyboard?.({})}})
  wx.onKeyboardComplete?.(finishTyping)
  wx.onHide(()=>{if(editing)finishTyping()})
  function input(){
    const fallback=()=>{editing=false;status='此设备无法输入，可选标签后保存';refresh()}
    if(!wx.showKeyboard||!wx.onKeyboardInput||!(wx.onKeyboardConfirm||wx.onKeyboardComplete))return fallback()
    editing=true
    try{wx.showKeyboard({defaultValue:draft.memo,maxLength:96,multiple:false,confirmHold:false,confirmType:'done',fail:fallback})}catch{fallback()}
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
    const artSize=Math.min(w*.455,h-10)
    surface(c,{x:x+5,y:y+(h-artSize)/2,w:artSize,h:artSize},11,s.category==='prehistoric'?'#fff0dc':'#def4ec')
    thumbnail(s.level,x+5+artSize/2,y+h/2,artSize-5)
    const right=w-artSize-10,mid=x+w-5-right/2
    txt(s.order+' · '+s.id,mid,y+h*.213,Math.min(h*.19,13,right/5.3),s.sample?'#996117':sea,720)
    txt(s.name,mid,y+h*.48,Math.min(h*.225,15,right/s.name.length),ink,760)
    badge(s.badge,mid,y+h*.77,Math.min(21,h*.286))
    if(saved)circle(c,x+10,y+9,4.3,['#7f9ea5','#42aa70','#d57c37'][saved.verdict],white)
    area(shape,()=>view(s))
  }
  function main(){
    const items=selectable(),pages=Math.max(1,Math.ceil(items.length/pageSize)),gap=7
    const ht=Math.min(H,770),t=T+(H-ht)/2
    txt('口袋动物捕捉',C,t+15,23,ink,850)
    star(c,C-93,t+14,7,'#ffb548');star(c,C+93,t+14,7,'#ffb548')
    const tab=(A-4*5)/5
    fields.forEach((s,i)=>btn(L+i*(tab+5),t+42,tab,35,s,()=>{filter=i;page=0;go('list')},filter===i,14))
    const h=(ht-187-gap*3)/4,w=(A-gap)/2
    items.slice(page*pageSize,(page+1)*pageSize).forEach((s,i)=>tile(s,L+(i%2)*(w+gap),t+92+Math.floor(i/2)*(h+gap),w,h))
    const footer=t+ht-84,nw=(A-3*gap)/4
    const next=n=>{page=(page+n+pages)%pages;refresh()}
    const nav=(i,s,action,on=false)=>btn(L+i*(nw+gap),footer,nw,38,s,action,on,14)
    if(pages>1){nav(0,'上一页',()=>next(-1));nav(3,'下一页',()=>next(1))}
    nav(1,'直选',()=>{group=Math.max(0,Math.floor(list.indexOf(items[page*pageSize])/25));go('jump')},true)
    nav(2,'曲线',()=>{focus=items[page*pageSize]||list[0];go('curve')})
    txt('共 '+items.length+' 关　·　第 '+(page+1)+' / '+pages+' 页　·　点击查看原图',C,footer+65,Math.min(13,A/23),muted,550)
  }
  function jump(){
    const t=T+Math.max(0,(H-590)/2),gap=7,groups=Math.ceil(list.length/25),w=(A-4*gap)/5
    header('按编号选关','选关',()=>go('list'))
    const width=(A-gap*(groups-1))/groups
    for(let i=0;i<groups;i++){
      const chunk=list.slice(i*25,(i+1)*25)
      btn(L+i*(width+gap),t+52,width,38,chunk[0].order+'–'+chunk[chunk.length-1].order,()=>{group=i;refresh()},i===group)
    }
    const rowH=Math.min(78,(H-161)/5)
    list.slice(group*25,(group+1)*25).forEach((s,i)=>{
      const r={x:L+(i%5)*(w+gap),y:t+107+Math.floor(i/5)*rowH,w,h:rowH-gap}
      numbered(c,r,{id:'#'+s.order,badge:s.badge},s===focus)
      area(r,()=>view(s))
    })
    legendRow(c,__LEGEND__,C,t+126+rowH*5,A)
  }
  function inspect(){
    const s=focus,l=s.level
    header(s.sample?'已验收样例':'新增关卡','选关',()=>go('list'))
    title(s,T+60)
    const y=T+117,bh=Math.min(H-274,A*1.06),w=Math.min(A,bh*1.42)
    surface(c,{x:C-w/2,y,w,h:bh},22,'#fff9eb','#fff',2,'#b8d9ce',3)
    thumbnail(l,C,y+bh/2,Math.min(w,bh)-24)
    const footer=y+bh+21
    badge(s.badge,C-48,footer,21)
    txt('V2  '+s.V2+' 分',C+28,footer,15,ink,730)
    txt(l.board.width+' × '+l.board.height+'　·　'+s.pixels+' 像素　·　'+l.queue.reduce((n,q)=>n+q.length,0)+' 颗球',C,footer+28,13,muted,600)
    const has=notes(s)
    const w2=(A-10)/2
    btn(L,footer+52,w2,42,has?'查看备注':'验收备注',()=>comment(s))
    btn(C+5,footer+52,w2,42,'开始挑战',()=>start(s),true,16)
    const set=selectable()
    if(set.length>1){
      btn(R-74,T,34,33,'‹',()=>view(arrows(set,-1)),false,22)
      btn(R-34,T,34,33,'›',()=>view(arrows(set,1)),false,22)
    }
  }
  function curve(){
    header('难度曲线','选关',()=>go('list'))
    const t=T+Math.max(0,(H-655)/2)
    const plotHeight=Math.min(330,H-308)
    const x=L+36,y=t+86,w=A-56,h=plotHeight
    const ceiling=Math.max(50,Math.ceil(Math.max(...list.map(s=>s.V2))/10)*10)
    const dx=w/(list.length-1)
    const xFor=i=>x+i*dx,height=v=>y+h*(1-v/ceiling)
    const ix=list.indexOf(focus)
    surface(c,{x:L,y:y-33,w:A,h:h+66},19,white,'#fff',2,'#b8d9ce',3)
    txt('V2',x-15,y-16,11,muted)
    for(let value=0;value<=ceiling;value+=10){
      const yy=height(value)
      txt(String(value),x-15,yy,11,muted)
      line(c,[[x,yy],[x+w,yy]],'#d4e2da',1)
    }
    const sampleEvery=list.length===5?1:10
    const pts=list.map((s,i)=>[xFor(i),height(s.V2)])
    line(c,pts,'#91aba3',2)
    line(c,[[xFor(ix),y-6],[xFor(ix),y+h+4]],sea,1.5)
    for(let i=0;i<list.length;i++){
      const s=list[i],[xx,yy]=pts[i]
      circle(c,xx,yy,i===ix?5:2.5,s.badge.ink,i===ix?'#fff':undefined)
      if((i%sampleEvery===0&&i<list.length-1)||i===list.length-1)txt(String(s.order),xx,y+h+17,11,i===ix?sea:muted,700)
      const hitL=i===0?L:xx-dx/2, hitR=i===list.length-1?R:xx+dx/2
      area({x:hitL,y:y-12,w:hitR-hitL,h:h+40},()=>{focus=s;refresh()})
    }
    const base=y+h+60
    legendRow(c,__LEGEND__,C,base,A)
    txt('点击图上任意列查看关卡',C,base+30,13,muted,550)
    txt(focus.order+' · '+focus.name+'　V2 '+focus.V2,C,base+65,Math.min(18,A/(focus.name.length+12)),ink,800)
    const step=dir=>{focus=arrows(list,dir);refresh()}
    const wButton=A*.23
    btn(L,base+96,wButton,41,'前一关',()=>step(-1))
    btn(R-wButton,base+96,wButton,41,'后一关',()=>step(1))
    btn(L+wButton+8,base+96,A-2*wButton-16,41,'查看关卡',()=>view(focus),true,16)
  }
  function note(){
    const s=selectedNote
    const back=()=>{if(editing){wx.hideKeyboard?.({});editing=false}fromGame=false;go(backScene)}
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
    area(m,()=>{if(!editing){status='';input();refresh()}})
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
    listPage(){scene='list';fromGame=false;editing=false},
    comment,
    draw(layout){
      ;({T,B,L,R,A,C}=layout)
      H=B-T
      ;({list:main,jump,inspect,curve,note})[scene]()
    }
  }
}
