// Chrome supplies an offline 2D canvas, a controlled clock and a synthetic touch host.
// This is not WeChat on a phone. Exercise the actual emitted game.js.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'
import {compile, readRows, dataFile} from './build.mjs'
import {importTypeScript} from '../../../scripts/v0300/difficulty-audit-save.mjs'
const {fitPage,PAGE_WIDTH}=await importTypeScript('wechat-minigame/src/layout.ts')
const {webBattleLayout}=await importTypeScript('wechat-minigame/src/web-layout.ts')
const file=f=>fileURLToPath(new URL(f,import.meta.url))
const read=f=>readFileSync(file(f),'utf8')
const smoke=process.argv.includes('--smoke')
const all=await readRows(smoke)
const code=smoke?await compile(all):read('dist/game.js')
if(!smoke)assert.equal(code,await compile(all),'dist differs from current catalog')
const dir=smoke?'smoke/':'checks/'
mkdirSync(file(dir),{recursive:true})
const driver=await chromium.launch({channel:'chrome',headless:true})
const report={scope:smoke?'5 preexisting Stage2 samples only':'50 Stage3 review levels',host:'Chrome '+driver.version()+', offline Canvas, scripted wx touch. No real device measurements.',gameSHA256:createHash('sha256').update(code).digest('hex'),screens:[],replays:[]}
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
    const storage=new Map(),hidden=[]
    window.hide=()=>hidden.forEach(f=>f())
    window.readStorage=()=>[...storage.entries()]
    function assertKey(k){if(!/^pocket-animal\.stage3\.manual\.v1\.[NS]\d{2}\.[a-f0-9]{64}$/.test(k))throw Error(k)}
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
  async function check(rows,kind){
    const text=await items(),jump=kind==='shortcuts'
    const nums=text.filter(x=>jump?/^\d+$/.test(x.text):/^\d+ · [NS]\d\d$/.test(x.text))
    assert.deepEqual(nums.map(x=>x.text),rows.map(a=>jump?String(a.order):a.order+' · '+a.id))
    const found=[]
    for(const [k,a] of rows.entries()){
      const number=nums[k],name=jump?number:text[text.indexOf(number)+1],badge=text[text.indexOf(name)+1]
      const b=a.badge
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
  const lines=async()=>(await items()).map(x=>x.text)
  const has=async t=>assert((await lines()).some(l=>l.includes(t)),t+' not found')
  await shot('cards')
  for(const [group,count] of [['新增',smoke?0:45],['样例',5],['史前',smoke?3:25],['昆虫',smoke?2:25],['全部',all.length]]){
    await press(group);await has('共 '+count+' 关')
  }
  await press('曲线');await has('难度曲线')
  await press('后一关');await has(all[1].name);await shot('curve')
  await press('前一关');await has(all[0].name);await press('查看关卡');await has(all[0].name)
  await press('›');await has(all[1].name);await press('‹');await has(all[0].name)
  await shot('inspect')
  await press('验收备注');await press('点此填写备注')
  await p.evaluate(()=>{input({value:'现场测'});ok({value:'离线键盘测试'});finished({value:'过期回调'});advance(1)})
  await has('离线键盘测试')
  await press('需调整');await press('偏难');await press('保存备注');await has('已保存到本机')
  const stored=await p.evaluate(()=>readStorage())
  assert.equal(stored.length,1)
  assert.equal(stored[0][0],'pocket-animal.stage3.manual.v1.'+all[0].id+'.'+all[0].fp)
  const draft=JSON.parse(stored[0][1])
  assert.equal(draft.memo,'离线键盘测试');assert.equal(draft.verdict,2);assert.deepEqual(draft.tags,['偏难'])
  await press('返回');await press('查看备注');await has('离线键盘测试')
  await press('返回');await press('选关')
  await press('直选')
  for(let i=0;i<all.length;i+=25){
    const part=all.slice(i,i+25)
    await press(part[0].order+'–'+part.at(-1).order)
    const badges=await check(part,'shortcuts')
    if(!i)await shot('grid')
    await p.evaluate(pt=>tap(pt),badges.at(-1))
    await has(part.at(-1).name)
    screen.entered++
    await press('选关');await press('直选')
  }
  await press('选关');await press('全部')
  let badges
  for(const [k,a] of all.entries()){
    if(k%8===0){
      if(k)await press('下一页')
      badges=await check(all.slice(k,k+8),'cards')
    }
    await p.evaluate(pt=>tap(pt),badges[k%8])
    await has(a.name);await has('V2  '+a.V2+' 分')
    await press('开始挑战')
    await has(a.order+' · '+a.badge.label+' · '+a.name)
    screen.entered++
    if(k%screens.length===index){
      const level=a.level
      const {path,fingerprint}=dataFile(a.id,'.proof')
      const g=webBattleLayout(PAGE_WIDTH*frame.scale,frame.h*frame.scale,5,0,level.board.width,level.board.height)
      const targets=g.queue.map(([s])=>({x:frame.x+s.x+s.w/2,y:frame.y+s.y+s.h/2}))
      await p.evaluate(({path,targets})=>{
        tap(targets[path[0]]);advance(20);hide();advance(600);show();advance(10);press('重玩')
        for(const col of path){tap(targets[col]);advance(105);advance(150);advance(5000)}
      },{path,targets})
      const lines=(await items()).map(v=>v.text)
      assert(lines.includes('捕捉成功！')&&lines.includes('100%')&&lines.some(t=>t.includes('飞行 180 ms')))
      report.replays.push({id:a.id,order:a.order,width,steps:path.length,fingerprint,label:badges[k%8].text})
      await press('验收备注');await has(a.name)
      if(k<screens.length)await shot('note')
      await press('返回');await has('捕捉成功！')
      await press('重新挑战');await has('0%')
    }
    if(!k){
      await shot('game')
      await press('本局记录');await press('验收备注');await has(a.name)
      await press('返回');await press('继续挑战');await has('0%')
    }
    await press('选关')
    await has(a.order+' · '+a.id)
  }
  assert.deepEqual(await p.evaluate(()=>readStorage()),stored)
  await press('样例');await press(all.find(e=>e.sample).name)
  await press((await lines()).includes('查看备注')?'查看备注':'验收备注')
  await p.evaluate(()=>{wx.showKeyboard=undefined;wx.setStorageSync=()=>{throw Error('storage unavailable')}})
  await press('点此填写备注');await has('无法输入')
  await press('偏简单');await press('保存备注');await has('请截图留存')
  assert.deepEqual(errors,[])
  assert.deepEqual([screen.cards,screen.shortcuts,screen.entered],[all.length,all.length,all.length+Math.ceil(all.length/25)])
  screen.notes='isolated key, IME input, stale callbacks, unavailable keyboard and storage tested'
  report.screens.push(screen)
  await p.close()
  console.log(width,'passed',report.replays.length)
 }
 assert.equal(new Set(report.replays.map(r=>r.id)).size,all.length)
 writeFileSync(file(dir+'desktop-checks.json'),JSON.stringify(report,null,2)+'\n')
}finally{await driver.close()}
