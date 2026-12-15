// Chrome supplies an offline 2D canvas, a controlled clock and a synthetic touch host.
// This is not WeChat on a phone. Exercise the actual emitted game.js.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {difficultyBadge} from '../../../game/level-badges.mjs'
import {importTypeScript} from '../../../scripts/v0300/difficulty-audit-save.mjs'
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts')
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts')
const file=f=>fileURLToPath(new URL(f,import.meta.url))
const read=f=>readFileSync(file(f),'utf8')
const json=f=>JSON.parse(read('../../v1230/'+f))
const base='remaster-125-v2-candidate/'
const all=json(base+'manifest.json').levels
const options=new Set(json('proposals/REPORT.json').records.map(x=>x.id))
assert.equal(options.size,8)
const code=read('dist/game.js')
const driver=await chromium.launch({channel:'chrome',headless:true})
const report={host:'Chrome '+driver.version()+', offline Canvas, scripted wx touch. No real device measurements.',gameSHA256:createHash('sha256').update(code).digest('hex'),screens:[],replays:[]}
const screens=[[320,568,46,0],[360,640,46,0],[375,667,46,8],[390,844,87,34],[393,852,89,34],[430,932,92,34]]
try{
 for(const [index,[width,height,top,bottom]] of screens.entries()){
  const p=await driver.newPage({viewport:{width,height},offline:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(String(e)))
  p.on('request',q=>errors.push(q.url()))
  const screen={width,height,top,bottom,cards:0,shortcuts:0,entered:0}
  await p.evaluate(({width,height,top,bottom})=>{
    const canvas=document.body.appendChild(document.createElement('canvas')),ctx=canvas.getContext('2d')
    document.body.style.margin=0;canvas.style.cssText='display:block;width:100%'
    let frame,now=0,entries=[],touch
    window.requestAnimationFrame=cb=>frame=cb
    Date.now=()=>now
    const fill=ctx.fillText.bind(ctx)
    ctx.fillText=(s,x,y,...args)=>{
      if(s){
        const pt=ctx.getTransform().transformPoint({x,y}),m=ctx.measureText(s)
        entries.push({text:String(s),x:pt.x/2,y:pt.y/2,ink:ctx.fillStyle,
          left:pt.x/2-m.actualBoundingBoxLeft,right:pt.x/2+m.actualBoundingBoxRight,
          top:pt.y/2-m.actualBoundingBoxAscent,bottom:pt.y/2+m.actualBoundingBoxDescent})
      }
      return fill(s,x,y,...args)
    }
    window.wx={createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
      getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top:top-14,right:width,bottom:height-bottom}}),
      getMenuButtonBoundingClientRect:()=>({bottom:top-4}),
      onTouchStart:f=>touch=f,onShow:f=>window.show=f,onHide:f=>window.hide=f,onWindowResize:()=>{}}
    window.advance=ms=>{now+=ms;if(frame){const next=frame;entries=[];frame=null;next()}}
    window.tap=({x,y})=>{touch({touches:[{clientX:x,clientY:y}]});advance(1)}
    window.items=()=>entries
    window.press=text=>{
      const match=entries.slice().reverse().find(x=>x.text===text)??entries.find(x=>x.text.startsWith(text))
      if(!match)throw Error('Missing control '+text)
      tap(match)
    }
  },screen)
  await p.addScriptTag({content:code})
  await p.evaluate(()=>advance(17))
  const press=text=>p.evaluate(t=>press(t),text)
  const items=()=>p.evaluate(()=>items())
  const shot=async key=>{
    if([320,360,390].includes(width))await p.screenshot({path:file(key+'-'+width+'.png')})
  }
  const frame=fitPage({width,height,left:0,right:0,top,bottom})
  async function check(rows,kind){
    const text=await items(),jump=kind==='shortcuts'
    const nums=text.filter(x=>jump?/^\d{3}$/.test(x.text):/^R\d{3}$/.test(x.text))
    assert.deepEqual(nums.map(x=>x.text),rows.map(a=>jump?a.id.slice(1):a.id))
    const found=[]
    for(const [k,a] of rows.entries()){
      const number=nums[k],name=jump?number:text[text.indexOf(number)+1],badge=text[text.indexOf(name)+1]
      const b=difficultyBadge(a.levelId,options.has(a.id)?'proposal':'current')
      if(!jump){assert.equal(name.text,a.name);assert(number.bottom<name.top)}
      assert.equal(badge.text,b.label)
      assert.equal(badge.ink,b.ink.toLowerCase())
      assert(name.bottom<badge.top,JSON.stringify({width,name,badge}))
      assert(badge.left>=0&&badge.right<=width&&badge.top>top&&badge.bottom<=height-bottom)
      for(const other of text)if(other!==badge)assert(other.left>badge.right||other.right<badge.left||other.bottom<badge.top||other.top>badge.bottom,JSON.stringify({width,other,badge}))
      found.push(badge)
    }
    screen[kind]+=rows.length
    return found
  }
  await shot('cards')
  await press('直选')
  for(let i=0;i<all.length;i+=25){
    await press((i+1)+'–'+(i+25))
    const badges=await check(all.slice(i,i+25),'shortcuts')
    if(i===25)await shot('grid')
    const id=all[i+24].id
    await p.evaluate(pt=>tap(pt),badges[24])
    assert((await items()).some(x=>x.text.startsWith(id+' · 候选 · ')))
    screen.entered++
    await press('选关');await press('直选')
  }
  await press('返回列表');await press('下一页')
  let badges
  for(const [k,a] of all.entries()){
    if(k%10===0){
      if(k)await press('下一页')
      badges=await check(all.slice(k,k+10),'cards')
      if(k===30)await shot('candidate')
    }
    const proposal=options.has(a.id)
    await p.evaluate(pt=>tap(pt),badges[k%10])
    assert((await items()).some(x=>x.text===a.id+' · 候选 · '+a.name))
    screen.entered++
    if(k%screens.length===index){
      const level=json((proposal?'proposals/data/':base+'levels/')+a.id+'.json')
      const {path,fingerprint}=json((proposal?'proposals/data/':base+'proofs/')+a.id+'.proof.json')
      const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height)
      const targets=g.queue.map(([s])=>({x:frame.x+s.x+s.w/2,y:frame.y+s.y+s.h/2}))
      await p.evaluate(({path,targets})=>{
        tap(targets[path[0]]);advance(20);hide();advance(600);show();advance(10);press('重玩')
        for(const col of path){tap(targets[col]);advance(105);advance(150);advance(5000)}
      },{path,targets})
      const lines=(await items()).map(v=>v.text)
      assert(lines.includes('捕捉成功！')&&lines.includes('100%')&&lines.some(t=>t.includes('飞行 180 ms')))
      report.replays.push({id:a.id,proposal,width,steps:path.length,fingerprint,label:badges[k%10].text})
    }
    await press('选关')
    assert((await items()).some(x=>x.text===a.id),a.id)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual([screen.cards,screen.shortcuts,screen.entered],[125,125,130])
  report.screens.push(screen)
  await p.close()
  console.log(width,'passed',report.replays.length)
 }
 assert.equal(new Set(report.replays.map(r=>r.id)).size,125)
 assert.equal(report.replays.filter(r=>r.proposal).length,8)
 writeFileSync(file('desktop-checks.json'),JSON.stringify(report,null,2)+'\n')
}finally{await driver.close()}
