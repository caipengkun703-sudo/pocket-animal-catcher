import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {readFrozenIndex,readLegacyIndex} from '../scripts/v1510/content/index.mjs'

const {outputFiles}=await build({
  entryPoints:['wechat-minigame/src/view.ts'],bundle:true,write:false,format:'esm',platform:'neutral',
  define:{__STAGE51_LOCAL__:'true',__STAGE52_ART__:'true'}
})
const {GameView}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const json=file=>JSON.parse(readFileSync(new URL('../'+file,import.meta.url),'utf8'))
const art=json('campaign/v120-stage52-art/index.json')
const captions=json('wechat-minigame/art/stage52/captions.json')
const old=new Map(readLegacyIndex().map(a=>[a.animalId,a]))
const categories=['domestic','forest','grassland','ocean','zoo','prehistoric','insect']
const cards=readFrozenIndex().levels.map(row=>{
  const {animalId,levelId,name,category,categoryName,categoryOrder,displayOrder,V2,label}=row
  const {collection,silhouette}=art.byAnimalId[animalId],legacy=old.get(animalId)
  return {animalId,levelId,name,categoryId:category,category:categoryName,categoryOrder,V2,label,
    sortOrder:displayOrder,displayNumber:legacy?.displayNumber??displayOrder,description:legacy?.caption??captions[animalId],
    portrait:collection.path,silhouette:silhouette.path,collected:categoryOrder%2===1,completed:true,unlocked:true,
    level:{order:row.internalOrder,get board(){assert.fail('Gallery accessed board pixels for '+animalId)}}}
})
const byLevel=new Map(cards.map(a=>[a.levelId,a])),byAnimal=new Map(cards.map(a=>[a.animalId,a]))
const area=(width,height,top,bottom)=>({width,height,top,bottom,left:0,right:0})
const narrow=area(320,568,66,16)

function mount(viewport=narrow){
  const labels=[],images=[],stack=[]
  let dx=0,dy=0,ready=true
  const ctx=new Proxy({
    save(){stack.push([dx,dy])},restore(){[dx,dy]=stack.pop()},translate(x,y){dx+=x;dy+=y},
    measureText(s){return {width:parseFloat(this.font.split(' ')[1])*s.length}},
    fillText(t,x,y){labels.push({t,x:x+dx,y:y+dy,size:parseFloat(this.font.split(' ')[1])})},
    drawImage(image,x,y,w,h){images.push({path:image.path,x:x+dx,y:y+dy,w,h})},
    createLinearGradient:undefined
  },{get:(o,k)=>k in o?o[k]:()=>{}})
  const view=new GameView(ctx,path=>ready?{path,width:512,height:512}:null,undefined,undefined,()=>'轻触重试')
  function draw(screen,extra={},now=0){
    labels.length=images.length=0
    const active=view.draw({screen,cards,runtime:null,...extra},viewport,now)
    for(const r of view.regions){
      assert(r.x>=0&&r.y>=viewport.top&&r.x+r.w<=viewport.width+.01&&r.y+r.h<=viewport.height-viewport.bottom+.01)
      assert.deepEqual(view.hit(r.x+r.w/2,r.y+r.h/2),r.action)
    }
    return active
  }
  return {view,draw,labels,images,regions:type=>view.regions.filter(r=>r.action.type===type),
    texts:()=>labels.map(l=>l.t),ready(value){ready=value}}
}

test('Stage5.2 · 320 宽的分类栏可横滑、吸附和定位，纵向滑动不越过固定按钮',()=>{
  for(const [screen,type] of [['levels','chapter'],['album','category']]){
    const {draw,regions,view}=mount()
    const state={cards:cards.map((a,i)=>({...a,completed:i===0,unlocked:i<2}))}
    draw(screen,state)
    const tabs=regions(type)
    assert.deepEqual(tabs.map(r=>r.action.categoryId),categories.slice(0,6))
    assert(tabs.every(r=>r.w>=44&&r.h>=36))
    assert(view.isTabStrip(tabs[1].x-2,tabs[1].y+8))
    assert(!view.isTabStrip(tabs[1].x,tabs[1].y+50))
    assert(view.scrollTabsBy(35))
    assert(view.finishTabScroll())
    draw(screen,state)
    assert.deepEqual(regions(type).map(r=>r.action.categoryId),categories.slice(1))
    assert.equal(view.scrollTabsBy(20),false)
    assert(view.scrollBy(5000))
    draw(screen,state)
    assert.deepEqual(regions(type).at(-1).action.categoryId,'insect')
    if(screen==='levels'){
      assert.equal(regions('start').length,0)
      view.chooseChapter('domestic');draw(screen,state)
      assert.deepEqual(regions('start').map(r=>r.action.levelId),[cards[0].levelId])
      view.locateCurrent();draw(screen,state)
      assert.deepEqual(regions('start').map(r=>r.action.levelId),[cards[1].levelId])
    }
  }
})

for(const viewport of [narrow,area(360,640,70,18),area(390,844,91,34),area(430,932,95,34)]){
  test('Stage5.2 · '+viewport.width+' 宽逐格验证全局关号、名称、难度、状态和分类内排序',()=>{
    const {draw,labels,regions,view}=mount(viewport)
    const state={cards:[...cards].reverse()}
    draw('levels',state)
    if(viewport.width>=360)assert.deepEqual(regions('chapter').map(r=>r.action.categoryId),categories)
    for(const id of categories){
      view.chooseChapter(id)
      const seen=new Set()
      do{
        draw('levels',state)
        for(const r of regions('start')){
          if(r.h<95)continue
          const a=byLevel.get(r.action.levelId)
          assert.equal(a.categoryId,id)
          seen.add(a.categoryOrder)
          const text=labels.filter(l=>Math.abs(l.x-r.x-r.w/2)<.01&&l.y>=r.y&&l.y<r.y+r.h)
          assert.equal(text.map(l=>l.t).join(''),a.sortOrder+a.name+a.label+'已通关')
          for(const [i,l] of text.entries()){
            assert(l.size>=10&&l.size*l.t.length<r.w,a.name)
            if(i)assert(text[i-1].y+text[i-1].size/2<l.y-l.size/2,a.name)
          }
        }
      }while(view.scrollBy(90))
      assert.deepEqual([...seen],Array.from({length:30},(_,i)=>i+1))
    }
  })
}

test('Stage5.2 · 三列图鉴按分类内序号显示，点开立绘和剪影后精确恢复滚动位置',()=>{
  const {view,draw,regions,texts,images}=mount()
  for(const id of categories){
    const seen=new Set(),state={categoryId:id,cards:[...cards].reverse()}
    do{
      draw('album',state)
      const visible=regions('detail')
      assert.equal(new Set(visible.map(r=>r.x)).size,3)
      assert(texts().includes('已捕捉 15 / 30')&&texts().includes('105 / 210'))
      for(const [i,r] of visible.entries()){
        const a=byAnimal.get(r.action.animalId),path=a.collected?a.portrait:a.silhouette
        assert.equal(a.categoryId,id)
        assert.equal(images[i+1].path,path)
        if(r.h<120||seen.has(a.categoryOrder))continue
        seen.add(a.categoryOrder)
        draw('detail',{...state,selectedId:a.animalId})
        assert.deepEqual(view.regions.map(r=>r.action),[{type:'album'}])
        assert.equal(images.at(-1).path,path)
        assert(images.at(-1).w>images[i+1].w*2)
        assert(texts().join('').includes(a.description))
        assert(!texts().some(t=>/^[，。！？；、：]/.test(t)),a.name)
        assert(texts().includes(String(a.displayNumber).padStart(3,'0')+' · '+a.name))
        assert(texts().includes(a.collected?'已收集':'未收集'))
        if(!a.collected)assert(texts().includes('通关第 '+a.sortOrder+' 关即可收藏'))
        draw('album',state)
        assert.deepEqual(regions('detail'),visible)
      }
    }while(view.scrollBy(114))
    assert.deepEqual([...seen],Array.from({length:30},(_,i)=>i+1))
  }
  const large=mount(area(430,932,95,34))
  large.draw('detail',{selectedId:cards[209].animalId})
  assert(!large.texts().includes('。'))
  assert(large.texts().join('').includes(cards[209].description))
})

test('Stage5.2 · 资源失败提示重试，首获动画等图片就绪，重玩与全收集状态分开',()=>{
  const {draw,view,texts,images,ready,regions,labels}=mount()
  ready(false)
  draw('detail',{selectedId:cards[209].animalId})
  assert(texts().includes('轻触重试'))
  const state={selectedId:cards[209].levelId,cards:cards.map(a=>({...a,collected:true})),firstCatch:true}
  assert.equal(draw('win',state,100),false)
  ready(true)
  assert.equal(draw('win',state,1100),true)
  assert.equal(images.at(-1).path,cards[209].portrait)
  assert(texts().includes('已加入动物图鉴'))
  assert(texts().includes('全部收集完成')&&texts().includes('已捕捉 210 / 210'))
  assert.deepEqual(view.regions.map(r=>r.action.type),['retry','home'])
  assert(labels.find(l=>l.t==='全部收集完成').y+9<regions('retry')[0].y)
  assert.equal(draw('win',state,1700),false)
  assert.equal(draw('win',{...state,firstCatch:false},1800),false)
  assert(!texts().includes('已加入动物图鉴')&&texts().includes('已收集，收藏进度不变'))
  draw('win',{selectedId:cards[124].levelId,firstCatch:true})
  assert(!texts().includes('全部收集完成'))
  assert.deepEqual(view.regions.map(r=>r.action.type),['next','home'])
})
