// Chrome supplies an offline 2D canvas, a controlled clock and a synthetic touch host.
// This is not WeChat on a phone. Exercise the actual emitted game.js.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'
import {compile, readRows, readProof} from './build.mjs'
import {importTypeScript} from '../../../scripts/v0300/difficulty-audit-save.mjs'
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts')
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts')
const file=f=>fileURLToPath(new URL(f,import.meta.url))
const read=f=>readFileSync(file(f),'utf8')
const smoke=process.argv.includes('--smoke')
const all=await readRows(smoke)
const code=smoke?await compile(all):read('dist/game.js')
if(!smoke)assert.equal(code,await compile(all),'dist differs from current catalog')
const dir='checks/'
const variants=all.flatMap(r=>r.proposal?[r.original,r.proposal]:[r.original])
mkdirSync(file(dir),{recursive:true})
const driver=await chromium.launch({channel:'chrome',headless:true})
const report={scope:smoke?'10 archived originals':variants.length+' configurations / 10 Stage3.1 levels',host:'Chrome '+driver.version()+', offline Canvas, scripted wx touch. No real device measurements.',gameSHA256:createHash('sha256').update(code).digest('hex'),screens:[],replays:[]}
const screens=[[320,568,46,0],[360,640,46,0],[375,667,46,8],[390,844,87,34],[393,852,89,34],[430,932,92,34]]
try{
 for(const [index,[width,height,top,bottom]] of screens.entries()){
  const p=await driver.newPage({viewport:{width,height},offline:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(String(e)))
  p.on('request',q=>errors.push(q.url()))
  const screen={width,height,top,bottom,cards:0,switches:0,entered:0}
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
    const storage=new Map(),hidden=[]
    window.hide=()=>hidden.forEach(f=>f())
    window.readStorage=()=>[...storage.entries()]
    function assertKey(k){if(!/^pocket-animal\.stage31\.manual\.v1\.[NS]\d{2}\.[a-f0-9]{64}$/.test(k))throw Error(k)}
    window.wx={createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
      getWindowInfo:()=>({windowWidth:width,windowHeight:height,pixelRatio:2,safeArea:{left:0,top:top-14,right:width,bottom:height-bottom}}),
      getMenuButtonBoundingClientRect:()=>({bottom:top-4}),
      getStorageSync:k=>{assertKey(k);return storage.get(k)},
      setStorageSync:(k,v)=>{assertKey(k);storage.set(k,v)},
      onKeyboardInput:f=>window.input=f,onKeyboardConfirm:f=>window.ok=f,onKeyboardComplete:f=>window.finished=f,
      showKeyboard:({defaultValue})=>window.lastValue=defaultValue,hideKeyboard:()=>{},
      onTouchStart:f=>touch=f,onShow:f=>window.show=f,onHide:f=>hidden.push(f),onWindowResize:()=>{}}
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
    if([320,360,390].includes(width))await p.screenshot({path:file(dir+key+'-'+width+'.png')})
  }
  const frame=fitPage({width,height,left:0,right:0,top,bottom})
  const lines=async()=>(await items()).map(x=>x.text)
  const has=async t=>assert((await lines()).some(l=>l.includes(t)),t+' not found')
  const fits=async()=>{
    const text=await items()
    for(const [i,t] of text.entries()){
      assert(t.left>=0&&t.right<=width&&t.top>=top&&t.bottom<=height-bottom,JSON.stringify({width,t}))
      for(const o of text.slice(i+1))assert(o.left>=t.right||o.right<=t.left||o.bottom<=t.top||o.top>=t.bottom,JSON.stringify({width,t,o}))
    }
  }
  await shot('cards');await fits()
  let k=0
  for(const row of all){
    const {id,name,order,proposal,original}=row
    await press(order+' · '+id);await has(order+' · '+name);await fits()
    screen.cards++
    assert.equal((await lines()).includes('试玩建议版'),!!proposal)
    if(row===all[0])await shot('compare')
    if(row===all.at(-1))await shot('observe')
    await press('大图');await has(original.pixels+' 像素');await press('返回')
    for(const a of [original,proposal].filter(Boolean)){
      await has(String(a.V2))
      for(const rate of a.policy)await has((rate*100).toFixed(2)+'%')
      await press('试玩'+a.tag)
      await has(order+' · '+a.tag+' · '+name)
      if(a===proposal)screen.switches++
      screen.entered++
      if(k%screens.length===index){
        const level=a.level
        const {path,fingerprint}=readProof(a)
      const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height)
      const targets=g.queue.map(([s])=>({x:frame.x+s.x+s.w/2,y:frame.y+s.y+s.h/2}))
      await p.evaluate(({path,targets})=>{
        tap(targets[path[0]]);advance(20);hide();advance(600);show();advance(10);press('重玩')
        for(const col of path){tap(targets[col]);advance(105);advance(150);advance(5000)}
      },{path,targets})
      const lines=(await items()).map(v=>v.text)
      assert(lines.includes('捕捉成功！')&&lines.includes('100%')&&lines.some(t=>t.includes('飞行 180 ms')))
        report.replays.push({id,order,width,steps:path.length,fingerprint,variant:a.variant})
        await press('验收备注');await has(name);await has(a.tag)
        if(k<screens.length)await shot('note')
        await press('返回');await has('捕捉成功！')
        await press('重新挑战');await has('0%')
      }
      if(!k){
        await shot('game')
        await press('本局记录');await press('验收备注');await has(name)
        await press('返回');await press('继续挑战');await has('0%')
      }
      await press('对比');await has(name)
      if(row===all[0]){
        await press(a.tag+'备注');await press('点此填写备注')
        await p.evaluate(t=>{input({value:t});ok({value:t});finished({value:'过期回调'});advance(1)},a.tag+'键盘测试')
        await has(a.tag+'键盘测试');await press('需调整');await press('偏难');await press('保存备注');await has('已保存到本机')
        await press('返回')
      }
      k++
    }
    await press('选关')
  }
  const stored=await p.evaluate(()=>readStorage())
  const saved=[all[0].original,all[0].proposal].filter(Boolean)
  assert.equal(stored.length,saved.length)
  for(const [i,s] of saved.entries()){
    assert.equal(stored[i][0],'pocket-animal.stage31.manual.v1.'+s.id+'.'+s.fp)
    const draft=JSON.parse(stored[i][1])
    assert.equal(draft.memo,s.tag+'键盘测试');assert.equal(draft.verdict,2);assert.deepEqual(draft.tags,['偏难'])
  }
  await press(all.at(-1).name);await press('原版备注')
  await p.evaluate(()=>{wx.showKeyboard=undefined;wx.setStorageSync=()=>{throw Error('storage unavailable')}})
  await press('点此填写备注');await has('无法输入')
  await press('偏简单');await press('保存备注');await has('请截图留存')
  assert.deepEqual(errors,[])
  assert.deepEqual([screen.cards,screen.switches,screen.entered],[all.length,variants.length-all.length,variants.length])
  screen.notes='isolated key, IME input, stale callbacks, unavailable keyboard and storage tested'
  report.screens.push(screen)
  await p.close()
  console.log(width,'passed',report.replays.length)
 }
 assert.equal(new Set(report.replays.map(r=>r.fingerprint)).size,variants.length)
 writeFileSync(file(dir+'desktop-checks.json'),JSON.stringify(report,null,2)+'\n')
}finally{await driver.close()}
