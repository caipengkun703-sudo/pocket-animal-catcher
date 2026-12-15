import {surface,webButton} from '../../../wechat-minigame/src/web-paint.ts'
import {circle,star} from '../../../wechat-minigame/src/paint.ts'
const white='#fffef6',ink='#234a54',sea='#1d7685',muted='#52727a',green='#25916e'
const chapters={prehistoric:'史前动物',insect:'昆虫王国'}
const tags=['物种清晰','辨识困难','偏简单','难度合适','偏难','双槽压力','节奏拖沓','小屏拥挤','显示异常']
const verdicts=['待确认','通过','需调整']
const prefix='pocket-animal.stage31.manual.v1.'
const blank=()=>({verdict:0,tags:[],memo:''})
const safeText=s=>typeof s==='string'?Array.from(s).slice(0,96).join(''):''
const checkNote=x=>x&&Number.isInteger(x.verdict)&&verdicts[x.verdict]&&Array.isArray(x.tags)&&x.tags.every(t=>tags.includes(t))&&typeof x.memo==='string'
const noteKey=s=>prefix+s.id+'.'+s.fp


export function selectScreen({c,list,txt,thumbnail,area,start,refresh}){
  let scene='list',focus=list[0],side="original",draft,fromGame=false,editing=false
  let status='',backScene='list',selectedNote=null
  const cache=new Map()
  const notes=s=>{
    if(!cache.has(s.fp)){
      let parsed=null
      try{const raw=wx.getStorageSync?.(noteKey(s));parsed=raw?JSON.parse(raw):null}catch{}
      cache.set(s.fp,checkNote(parsed)?parsed:null)
    }
    return cache.get(s.fp)
  }
  const go=next=>{scene=next;refresh()}
  function view(row,variant='original'){
    focus=row;side=variant;go('compare')
  }
  function home(){go('list')}
  function listPage(s){
    fromGame=false;editing=false
    view(list.find(row=>row.id===s.id),s.variant)
  }
  function comment(sample,ingame=false){
    const record=notes(sample)||blank()
    draft={verdict:record.verdict,tags:record.tags.slice(),memo:safeText(record.memo)}
    status='';fromGame=ingame;selectedNote=sample;backScene=scene;go('note')
  }
  function save(){
    const entry={...draft,tags:draft.tags.slice(),at:Date.now()}
    cache.set(selectedNote.fp,entry)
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
  function main(){
    const ht=Math.min(735,H),t=T+(H-ht)/2
    txt('双版本试玩',C,t+16,22,ink,840)
    star(c,C-78,t+15,6,'#ffb548');star(c,C+78,t+15,6,'#ffb548')
    txt('原版与建议版对照　·　'+list.filter(x=>x.proposal).length+' 关可切换',C,t+46,13,muted,620)
    const gap=8,w=(A-gap)/2,h=(ht-108-gap*4)/5
    list.forEach((row,i)=>{
      const x=L+i%2*(w+gap), y=t+66+Math.floor(i/2)*(h+gap)
      const {order,id,name,category,original,proposal}=row
      const art=Math.min(h-12,w*.4),mid=x+art+(w-art+5)/2
      surface(c,{x,y,w,h},14,white,'#fff',1.8,'#b8d9ce',3)
      surface(c,{x:x+4,y:y+(h-art)/2,w:art,h:art},11,category==='insect'?'#d8f4e8':'#fff0d7')
      thumbnail(original.level,x+4+art/2,y+h/2,art-3)
      txt(order+' · '+id,mid,y+h*.22,Math.min(13,h*.19),sea,720)
      txt(name,mid,y+h*.49,Math.min(16,h*.235),ink,780)
      const sub=proposal?original.V2+' → '+proposal.V2:(row.observation?'观察':'保留')+' · '+original.V2
      txt(sub,mid,y+h*.78,Math.min(h*.19,13,(w-art-10)/6),proposal?green:muted,710)
      const note=notes(original)||proposal&&notes(proposal)
      if(note)circle(c,x+10,y+10,4.5,sea,white)
      area({x,y,w,h},()=>view(row))
    })
    txt('V2 评分　·　点关卡查看实测数据',C,t+ht-14,13,muted,550)
  }
  function compare(){
    const {original,proposal,observation,id,name,order,diffs}=focus
    const active=focus[side],showPair=!!proposal
    const ht=Math.min(693,H),t=T+(H-ht)/2
    const wheight=Math.min(90,ht*.127),left=L+9
    btn(L,t,58,32,'选关',home)
    txt(order+' · '+name,C,t+15,18,ink,830)
    btn(R-58,t,58,32,'大图',()=>go('art'))
    const mid=t+44+wheight/2
    thumbnail(original.level,left+wheight*.59,mid,wheight-3)
    const heroX=L+wheight+29
    txt(id+' · '+chapters[active.category]+' · '+active.pixels+' 格',heroX,mid-(diffs.length>1?19:13),Math.min(13,A/23),sea,710,'left')
    const s=diffs[0]
    const text=!showPair?(observation?'观察关，保留原版':'保留原版，暂无建议版'):s?'第 '+s.col+' 列 '+s.rows.join(s.swap?' ↔ ':'、')+' 行':'绑定配置调整'
    txt(text,heroX,mid+(diffs.length>1?1:12),Math.min(13,(R-heroX)/text.length),muted,600,'left')
    if(diffs.length>1){const other=diffs[1];txt('第 '+other.col+' 列 '+other.rows.join(other.swap?' ↔ ':'、')+' 行',heroX,mid+21,13,muted,600,'left')}
    const rows=[
      ['V2 分数',s=>String(s.V2)],
      ['随机选择',s=>(s.policy[0]*100).toFixed(2)+'%'],
      ['优先释放',s=>(s.policy[1]*100).toFixed(2)+'%'],
      ['优先消除',s=>(s.policy[2]*100).toFixed(2)+'%'],
      ['三步前瞻',s=>(s.policy[3]*100).toFixed(2)+'%'],
      ['平均槽压',s=>s.pressure+'%'],
      ['最长高压 / 唯一',s=>s.high+' / '+s.unique+' 步'],
      ['证明步数 / 双选',s=>s.steps+' / '+s.pairs+' 次']
    ]
    const tableY=t+49+wheight, rh=(ht-168-wheight)/9
    const bx=L+A*.55,px=L+A*.84
    surface(c,{x:L,y:tableY,w:A,h:rh*9},16,white,'#fff',1.6,'#b8d9ce',3)
    txt('对比指标',L+14,tableY+rh*.55,13,sea,770,'left')
    txt('原版',bx,tableY+rh*.55,14,ink,800)
    txt(showPair?'建议版':'—',px,tableY+rh*.55,14,green,800)
    rows.forEach(([label,get],i)=>{
      const y=tableY+(1.5+i)*rh
      if(i%2===0)surface(c,{x:L+5,y:y-rh/2,w:A-10,h:rh},7,'#e9f6ee')
      txt(label,L+14,y,Math.min(14,A/23),muted,600,'left')
      txt(get(original),bx,y,14,ink,710)
      txt(showPair?get(proposal):'—',px,y,14,showPair?green:muted,720)
    })
    const foot=t+ht-112
    txt('策略模拟通关率 · 每版每策略 2,000 局',C,foot+11,12,muted,560)
    const w=(A-8)/2
    btn(L,foot+30,showPair?w:A,38,'试玩原版',()=>start(original),!showPair,15)
    if(showPair)btn(C+4,foot+30,w,38,'试玩建议版',()=>start(proposal),true,15)
    const edit=(m,x)=>btn(x,foot+78,showPair?w:A,31,(notes(m)?'已记 · ':'')+m.tag+'备注',()=>comment(m),false,13)
    edit(original,L)
    if(showPair)edit(proposal,C+4)
  }
  function art(){
    const s=focus.original
    header(s.order+' · '+s.name,'返回',()=>go('compare'))
    const w=Math.min(A,H-168)
    const y=T+(H-w)/2
    surface(c,{x:C-w/2,y,w,h:w},20,'#fff9eb','#fff',2,'#b8d9ce',3)
    thumbnail(s.level,C,T+H/2,w-24)
    txt(s.level.board.width+' × '+s.level.board.height+'　·　'+s.pixels+' 像素　·　'+s.balls+' 颗球',C,y+w+26,13,muted,620)
    badge(s.badge,C-(focus.proposal?33:0),y+w+56,22)
    if(focus.proposal){txt('›',C,y+w+56,17,sea,800);badge(focus.proposal.badge,C+33,y+w+56,22)}
  }
  function note(){
    const s=selectedNote
    const back=()=>{if(editing){wx.hideKeyboard?.({});editing=false}fromGame=false;go(backScene)}
    header('验收备注','返回',back)
    const t=T+Math.max(0,(H-590)/2),gap=7,w=(A-gap*2)/3
    const action=f=>()=>{if(editing)return;f();status='';refresh()}
    txt(s.order+' · '+s.name+'  /  '+s.tag,C,t+60,Math.min(18,A/(s.name.length+11)),sea,770)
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
    home,listPage,
    comment,
    draw(layout){
      ;({T,B,L,R,A,C}=layout)
      H=B-T
      ;({list:main,compare,art,note})[scene]()
    }
  }
}
