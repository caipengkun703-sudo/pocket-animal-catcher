// From repository root: node scripts/v1211/screens.mjs old|new <wechat-release> <reports/screens> [old-source]
// Unmodified release game.js, isolated offline browser. No real storage, network, or WeChat services.
import assert from 'node:assert/strict'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {digest, openHost} from '../../wechat-minigame/tests/operations-host.mjs'

const [revision, input, destination, oldSource] = process.argv.slice(2)
assert(['old', 'new'].includes(revision) && input && destination, 'Specify old|new, wechat-release and evidence directory')
const current = revision === 'new'
const directory = resolve(input), output = resolve(destination)
assert(!output.toLowerCase().startsWith(directory.toLowerCase()))
await mkdir(output, {recursive:true})
const source = current ? resolve('campaign/v121-chick') : resolve(oldSource ?? join(directory, '../source'))
const json = async name => JSON.parse(await readFile(join(source, name), 'utf8'))
const trial = await json(current ? 'trial/level.json' : 'wechat-minigame/content/Tutorial-00.json')
const first = await json(current ? 'R001/level.json' : 'campaign/v120-stage51/levels/R001.json')
const guide = current ? (await json('trial/proof.json')).path : [0,1,2,3,0,2,1,0,3,2,1]
const firstRoute = current ? (await json('R001/proof.json')).path : null
const practiceKey = 'pocket.animals.launch.trial:animal-catcher.wechat.capture-practice.v1'
const views = [[390,844,47,34,83],[320,568,20,0,56],[375,667,20,0,56],[430,932,59,34,95]]
const report = {revision, environment:'Chrome Canvas • game.js • isolated local trial API host • offline • no WeChat client, native overlays or real device',
  errors:[], touches:[], screens:[], cases:[]}

// Observe actual draw calls at the host boundary. Do not rewrite game state or patch the bundle.
function setup() {
  wx.getDeviceInfo = () => ({platform:'ios'})
  wx.getAccountInfoSync = () => ({miniProgram:{envVersion:'trial'}})
  wx.getNetworkType = o => o.success({networkType:'none'})
  const create = wx.createCanvas
  wx.createCanvas = () => {
    const canvas = create(), c = canvas.getContext('2d'), draw = c.drawImage.bind(c)
    c.drawImage = function (image, ...p) {
      if (image instanceof OffscreenCanvas) {
        const m = c.getTransform()
        if (p.length === 4 && !c.imageSmoothingEnabled && image.width > 200 && image.height > 200) {
          window.boardShot = {x:m.a*p[0]+m.e, y:m.d*p[1]+m.f, w:m.a*p[2], h:m.d*p[3],
            nativeWidth:image.width, nativeHeight:image.height, smoothing:c.imageSmoothingEnabled}
          window.queueShots = []
        }
        if (p.length === 8 && image.width === p[2]*6 && image.height === p[3]*4 && window.queueShots)
          window.queueShots.push({x:m.e/devicePixelRatio, y:m.f/devicePixelRatio})
      }
      return draw(image, ...p)
    }
    return canvas
  }
}

// Sample the screen itself, including transparent cells over the cream board and bottom edges of light pixels.
function sample({board, palette}) {
  const canvas = document.querySelector('canvas'), c = canvas.getContext('2d')
  const {x,y,w,h} = window.boardShot, pixels = c.getImageData(x,y,w,h).data
  const read = (x,y) => {
    const i = (Math.floor(y)*w+Math.floor(x))*4
    return '#'+[0,1,2].map(k=>pixels[i+k].toString(16).padStart(2,'0')).join('').toUpperCase()
  }
  const colors = palette.map(v=>v.toUpperCase()), counts = colors.map(()=>0), mismatches = []
  let cream = 0, edgedWhite = 0
  for (const [i,color] of board.cells.entries()) {
    const col = i%board.width, row = Math.floor(i/board.width)
    const cx = (col+.5)*w/board.width, cy = (row+.5)*h/board.height, center = read(cx,cy)
    if (center === '#FFF5E1') {cream++;continue}
    if (center !== colors[color]) {mismatches.push({col,row,color,center});continue}
    counts[color]++
    if (['#FFF9ED','#FFF2F0'].includes(center) && [1,2].some(k => read(cx,Math.round((row+1)*h/board.height)-k) !== center)) edgedWhite++
  }
  return {rect:window.boardShot, balls:window.queueShots, counts, cream, edgedWhite, mismatches}
}

const browser = await chromium.launch({channel:'chrome', args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']})
report.chrome = browser.version()
async function check([width,height,top,bottom,capsuleBottom]) {
  const display = {top,bottom,capsuleBottom,dpr:2}
  const h = await openHost(browser,{directory,output,report,size:{width,height},display,beforeGame:setup,practiceStatus:null})
  const {page} = h, entry = {width,height,display}
  async function take(kind) {
    const file = revision+'-'+kind+'-'+width+'.png'
    const bytes = Buffer.from(await page.evaluate(()=>document.querySelector('canvas').toDataURL('image/png').split(',')[1]),'base64')
    await writeFile(join(output,file),bytes)
    report.screens.push({file, sha256:digest(bytes)})
  }
  async function boardCheck(kind,level,title) {
    const heading = await h.label(title)
    await page.waitForTimeout(810)
    await h.label('0%')
    const screen = await page.evaluate(sample,level)
    assert.deepEqual(screen.mismatches,[])
    const {rect:b, balls, counts, cream, edgedWhite} = screen
    assert.equal(b.smoothing,false)
    assert.equal(b.w,b.nativeWidth)
    assert.equal(b.h,b.nativeHeight)
    const d = display.dpr, {cells,width:cols,height:rows} = level.board
    const pitch = [b.w/cols/d,b.h/rows/d]
    assert(Math.abs(pitch[0]-pitch[1])<.1)
    assert(Math.abs((2*b.x+b.w)/2/d-width/2)<=.5 && b.x>=0 && (b.x+b.w)/d<=width)
    assert(heading.y>capsuleBottom && heading.y+16<b.y/d && (b.y+b.h)/d<balls[0].y)
    assert(Math.abs(heading.x-width/2)<.5)
    assert.equal(cream,cells.filter(v=>v<0).length)
    assert.deepEqual(counts,level.palette.map((_,i)=>cells.filter(v=>v===i).length))
    if(current){ assert(counts.every(n=>n>0)); assert.equal(edgedWhite,counts[3]) }
    assert.equal(balls.length,level.queue.reduce((sum,col)=>sum+Math.min(col.length,3),0))
    assert(balls.every(b=>b.x>0 && b.x<width && b.y>capsuleBottom && b.y<height-bottom))
    const labels = await h.labels()
    assert(labels.every(l=>l.x>=0 && l.x<=width && l.y>capsuleBottom && l.y<height-bottom))
    await take(kind)
    entry[kind] = {title, cols,rows, counts,cream,edgedWhite,boardDevicePx:b,cellCssPx:pitch,visibleBalls:balls.length,labels}
  }
  async function pick(col) {
    const ball = await page.evaluate(col=>{
      const top = window.queueShots[0].y
      return window.queueShots.filter(b=>Math.abs(b.y-top)<1).find(b=>Math.floor(b.x/innerWidth*4)===col)
    },col)
    assert(ball,'visible queue head '+col)
    const x = Math.round(ball.x), y = Math.round(ball.y)
    await page.touchscreen.tap(x,y)
    report.touches.push({width,col,x,y})
    await page.waitForTimeout(790)
  }
  try {
    await h.label('开始捕捉')
    await h.label('赤狐')
    await h.label('已捕捉 0 / 210')
    await page.waitForFunction(()=>testProbe.localReads.some(path=>path.endsWith('/R002-hd.webp.bin')))
    await page.waitForTimeout(680)
    if (width===390) await take('home')
    await h.tap('玩法')
    await h.label('玩法说明')
    const close = await h.label('关闭')
    assert(Math.abs(close.x-width/2)<1)
    await page.waitForTimeout(420)
    const rules = (await h.labels()).map(l=>l.t)
    assert(!rules.includes('重新体验捕捉'))
    entry.rules = rules.filter(t=>t.endsWith('。'))
    assert.equal(new Set(entry.rules).size,6)
    if (width===390) await take('rules')
    await h.tap('关闭')
    await page.waitForTimeout(360)
    await h.tap('开始捕捉')
    await h.label('点一下黄球，捕捉同色像素。')
    await boardCheck('trial',trial,'捕捉体验 · 小鸡')
    await pick(0)
    await h.label('看每一列的底部，同色像素会先飞走。')
    await page.waitForFunction(()=>!testProbe.labels.some(l=>/^\d+$/.test(l.t)))
    await page.waitForTimeout(330)
    const after = await page.evaluate(sample,trial)
    assert.deepEqual(after.mismatches,[])
    const changes = entry.trial.counts.map((n,i)=>n-after.counts[i])
    const ball = trial.queue[0][0], removed = changes[ball.c]
    assert(changes.every((n,i)=>i===ball.c ? n>0 : n===0))
    entry.firstTap = {color:trial.palette[ball.c],capacity:ball.n,removed,remaining:ball.n-removed,labels:await h.labels()}
    if (current) {
      assert.equal(removed,11)
      assert.equal(removed,ball.n)
      assert(!entry.firstTap.labels.some(l=>/^\d+$/.test(l.t)))
    }
    if (width===390) {
      await take('yellow')
      for (const col of guide.slice(1)) await pick(col)
      await h.label('捕捉成功！')
      await h.label('开始正式挑战')
      await take('success')
      await h.tap('开始正式挑战')
    } else await h.tap('跳过试玩')
    await boardCheck('first',first,'第 1 关 · 小鸡')
    entry.practiceFlag = await page.evaluate(k=>localStorage.getItem(k),practiceKey)
    assert.equal(entry.practiceFlag,width===390?'completed':'skipped')
    if (width===390) entry.guide = guide
    await page.reload()
    await h.tap('继续上次挑战')
    await h.label('第 1 关 · 小鸡')
    await page.waitForTimeout(760)
    assert.deepEqual((await page.evaluate(sample,first)).counts,entry.first.counts)
    entry.reopen = '第 1 关 · 小鸡'
    if(current && width===390) {
      for(const col of firstRoute) await pick(col)
      await h.label('已加入动物图鉴')
      await h.label('已捕捉 1 / 210')
      await h.label('下一关')
      await page.waitForTimeout(850)
      await take('first-win')
      entry.firstWin = {columns:firstRoute,labels:await h.labels()}
      await h.tap('下一关')
      await h.label('第 2 关 · 赤狐')
      entry.next = '第 2 关 · 赤狐'
    }
    entry.imageErrors = await page.evaluate(()=>testProbe.imageErrors)
    assert.deepEqual(entry.imageErrors,[])
    report.cases.push(entry)
    console.log(revision,width,entry.firstTap.removed,entry.practiceFlag,entry.first.cellCssPx)
  } catch (err) {
    console.error({width, labels:await h.labels(),errors:report.errors,entry:entry.firstTap})
    throw err
  } finally { await h.close() }
}
try {
  for (const result of await Promise.allSettled(views.map(check))) if(result.status==='rejected') throw result.reason
  assert.deepEqual(report.errors,[])
  report.passed = true
  await writeFile(join(output,revision+'-screens.json'),JSON.stringify(report,null,2)+'\n')
} finally { await browser.close() }
