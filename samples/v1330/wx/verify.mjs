// Chrome supplies an offline 2D canvas, a controlled clock and a synthetic touch host.
// This is not WeChat on a phone. Exercise the actual emitted game.js.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {chromium} from 'playwright-core'
import {fileURLToPath} from 'node:url'
import {mkdirSync} from 'node:fs'
import {compile, readRows, dataFile, archive} from './build.mjs'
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
const report={scope:smoke?'Stage3.3 partial sample run':'35 Stage3.3 trial levels with 175 read-only curve entries',host:'Chrome '+driver.version()+', offline Canvas, scripted wx touch. No real device measurements.',gameSHA256:createHash('sha256').update(code).digest('hex'),screens:[],replays:[]}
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
    function assertKey(k){if(!/^pocket-animal\.stage33\.manual\.v1\.T\d{2}\.[a-f0-9]{64}$/.test(k))throw Error(k)}
    window.clipboard=[]
    window.wx={setClipboardData:({data,success})=>{clipboard.push(data);success()},createCanvas:()=>canvas,createOffscreenCanvas:()=>document.createElement('canvas'),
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
  const type=async value=>p.evaluate(value=>{input({value});ok({value});finished({value:'过期回调'});advance(1)},value)
  const categories={domestic:'家养动物',forest:'森林动物',grassland:'草原动物',ocean:'海洋动物',zoo:'动物园',prehistoric:'史前动物',insect:'昆虫王国'}
  const checkText=async()=>{
    const text=await items()
    for(const o of text)assert(o.top>=top-1&&o.bottom<=height-bottom+1&&o.left>=-2&&o.right<=width+2,JSON.stringify({width,o}))
    return text
  }
  const checkBadge=async(a)=>{
    const text=await checkText()
    const badge=text.find(t=>t.text===a.badge.label&&t.ink===a.badge.ink)
    assert(badge)
    for(const other of text)if(other!==badge)assert(other.left>badge.right||other.right<badge.left||other.bottom<badge.top||other.top>badge.bottom,JSON.stringify({width,other,badge}))
  }
  await shot('cards')
  await press('导出备注');await has('保存备注后');await press('选关')
  await press('难度曲线');await has((175+all.length)+' 关')
  await press('前一关');await has('光明女神蝶');await has('仅供对照')
  await press('后一关');await has(all[0].name);await shot('curve')
  await press('看分类');await has('家养动物');await shot('category')
  await press('看全程');await press('查看关卡');await has(all[0].name)
  await press('›');await has(all[1].name);await press('‹');await has(all[0].name)
  await shot('inspect')
  await press('验收备注');await press('点此填写备注')
  await type('离线键盘测试')
  await has('离线键盘测试')
  await press('需调整');await press('偏难');await press('保存备注');await has('已保存到本机')
  const first=await p.evaluate(()=>readStorage())
  assert.equal(first.length,1)
  assert.equal(first[0][0],'pocket-animal.stage33.manual.v1.'+all[0].id+'.'+all[0].fp)
  const draft=JSON.parse(first[0][1])
  assert.equal(draft.memo,'离线键盘测试');assert.equal(draft.verdict,2);assert.deepEqual(draft.tags,['偏难'])
  await press('返回');await press('查看备注');await has('离线键盘测试')
  await press('返回');await press('›');await press('验收备注');await press('点此填写备注')
  await type('圈'.repeat(93)+'🦁'.repeat(4))
  await press('通过');await press('保存备注');await press('返回');await press('选关')
  const stored=await p.evaluate(()=>readStorage())
  assert.equal(stored.length,2)
  await press('导出备注');await press('复制全部记录');await has('已复制到剪贴板')
  await shot('export')
  const payload=await p.evaluate(()=>clipboard[0]),parsed=JSON.parse(payload)
  assert.equal(parsed.notes.length,2)
  assert.equal(parsed.notes[0].memo,draft.memo)
  assert.equal(parsed.notes[1].memo,'圈'.repeat(93)+'🦁'.repeat(3))
  for(let j=0;j<Math.ceil(Array.from(payload).length/480);j++){
    if(j)await press('下一段')
    await press('复制第 '+(j+1)+' 段')
  }
  assert.equal(await p.evaluate(()=>clipboard.slice(1).join('')),payload)
  await p.evaluate(()=>{wx.setClipboardData=({fail})=>fail()});await press('复制全部记录');await has('复制失败，可分段')
  await press('选关')
  const locate=async(q,a)=>{
    await press('查找关卡')
    await type(q);await has(a.name)
    await press(a.name);await has(a.name);await has(a.label??a.badge.label)
    if(a.level)await press('选关')
    else{await has('仅供对照');await press('返回新增')}
    screen.shortcuts++
  }
  await press('查找关卡');await type('动物不存在');await has('没有匹配');await press('清空')
  if(all.length>6){await press('下一页');await has(all[6].name);await press('上一页')}
  await press('选关')
  await locate('第 1 关',archive[0]);await locate('光明女神蝶',archive[174])
  await locate(String(all.at(-1).order),all.at(-1));await locate(all.at(-1).name,all.at(-1))
  if(index===0){
    const curve=archive.concat(all)
    await press('难度曲线')
    for(let i=curve.length-1;i>=0;i--){
      const a=curve[i]
      await has(a.order+' · '+a.name+'　'+(a.label??a.badge.label)+'  V2 '+a.V2)
      await press('前一关')
    }
    await press('选关')
    screen.curveChecked=curve.length
  }
  for(const [k,a] of all.entries()){
    await press(categories[a.category]);await has(a.name)
    const cards=await checkText(),expected=all.filter(s=>s.category===a.category)
    assert.deepEqual(cards.filter(e=>/^第 \d+ 关/.test(e.text)).map(e=>e.text),expected.map(s=>'第 '+s.order+' 关  ·  '+s.pixels+' 格'))
    const entry=cards.find(x=>x.text===a.name)
    const badge=cards[cards.indexOf(entry)+2]
    assert.equal(badge.text,a.badge.label)
    assert.equal(badge.ink,a.badge.ink)
    screen.cards++
    await p.evaluate(pt=>tap(pt),badge)
    await has(a.name);await has('V2  '+a.V2+' 分');await checkBadge(a)
    if(a.order===192||a.order===200||a.order===193)await shot('level-'+a.order)
    await press('通关证明')
    const digits=[]
    for(let j=0;j<Math.ceil(a.sequence.length/70);j++){
      if(j)await press('下一页')
      const text=await checkText()
      const block=text.slice(text.findIndex(t=>t.text.includes('第 1 至 4 列'))+1)
      digits.push(...block.filter(t=>/^[1-4]$/.test(t.text)&&t.ink==='#234a54'&&t.x>47).map(t=>t.text))
      if(j===0&&k===0)await shot('proof')
    }
    assert.equal(digits.join(''),a.sequence)
    await press('返回')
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
      report.replays.push({id:a.id,order:a.order,width,steps:path.length,fingerprint,label:badge.text})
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
    await has(a.name)
  }
  assert.deepEqual(await p.evaluate(()=>readStorage()),stored)
  await press(all.at(-1).name)
  await press((await lines()).includes('查看备注')?'查看备注':'验收备注')
  await p.evaluate(()=>{wx.showKeyboard=undefined;wx.setStorageSync=()=>{throw Error('storage unavailable')}})
  await press('点此填写备注');await has('无法输入')
  await press('偏简单');await press('保存备注');await has('请截图留存')
  await press('返回');await press('选关');await press('查找关卡');await has('键盘不可用')
  assert.deepEqual(errors,[])
  assert.deepEqual([screen.cards,screen.shortcuts,screen.entered],[all.length,4,all.length])
  screen.notes='isolated key, IME input, stale callbacks, full and segmented export, unavailable clipboard, keyboard and storage'
  report.screens.push(screen)
  await p.close()
  console.log(width,'passed',report.replays.length)
 }
 assert.equal(new Set(report.replays.map(r=>r.id)).size,all.length)
 writeFileSync(file(dir+'desktop-checks.json'),JSON.stringify(report,null,2)+'\n')
}finally{await driver.close()}
