import assert from 'node:assert/strict'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {animals,groups} from './catalog.mjs'
import {launch} from './driver.mjs'
import {progress,homeSweep} from './states.mjs'
import {devices,memory} from './devices.mjs'

const out=resolve(process.argv[2] || 'D:/AnimalCatcher/v120-stage5.2-review')
const runtime=join(out,'wechat-review')
const reports=join(out,'reports')
mkdirSync(reports,{recursive:true})
mkdirSync(join(out,'screens'),{recursive:true})
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const gameHash=()=>sha(readFileSync(join(runtime,'game.js')))
const report={gameSha256:gameHash(),network:'offline',states:[],settlements:[],devices:[]}

// Check the exact bytes behind the aliases recorded by the canvas observer.
const allArt=[...animals.flatMap(a=>[a.art.collection,a.art.silhouette]),...groups.map(g=>g.island)]
assert.equal(new Set(allArt.map(item=>item.path)).size,427)
const packs=new Map()
for(const {path,sha256} of allArt) {
  const pack=path.split('/')[0], file=path+'.bin'
  if(!packs.has(pack)) {
    const script=readFileSync(join(out,'web',pack+'.js'),'utf8').trim()
    assert(script.startsWith('Object.assign(window.stage52Textures,') && script.endsWith(')'))
    packs.set(pack,JSON.parse(script.slice(script.indexOf(',')+1,-1)))
  }
  assert.equal(sha(Buffer.from(packs.get(pack)[file],'base64')),sha256,file)
  assert.equal(sha(readFileSync(join(runtime,file))),sha256,file)
}
packs.clear()
report.verifiedTextures=allArt.length
const rows=[]
const d=await launch(out,report)
try{
  await progress(d,report,rows)
  assert.equal(rows.length,420)
  assert.equal(new Set(rows.map(row=>row.path)).size,420)
  await homeSweep(d,report)
  await memory(d,report)
  await devices(d,report)
}catch(error){
  console.error(error)
  console.error('Frame',await d.frame().catch(()=>null))
  throw error
}finally{
  await d.close()
}
assert.deepEqual(report.errors,[])
assert.equal(gameHash(),report.gameSha256,'Program changed during test')
assert.equal(report.screens.length,new Set(report.screens).size)
report.passed=true
writeFileSync(join(reports,'browser.json'),JSON.stringify(report,null,2)+'\n')
const columns=Object.keys(rows[0])
rows.sort((a,b)=>a.order-b.order || a.kind.localeCompare(b.kind))
const csv=[columns,...rows.map(row=>columns.map(k=>row[k]))].map(arr=>arr.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
writeFileSync(join(reports,'browser-art.csv'),'\ufeff'+csv+'\r\n')
const {switches,medianMs,p95Ms,maxMs,marks}=report.switching
const mib=bytes=>(bytes/1048576).toFixed(2)
const lines=[
  '# Stage '+(readFileSync(join(runtime,'game.js'),'utf8').includes('pocket.animals.53.r1:')?'5.3':'5.2')+' 离线浏览器验收',
  '',
  'Chrome '+report.browser+' 使用全新离线环境执行交付版 game.js。'+report.screens.length+' 张截图均取自实际画面。测试过程未访问正式存档，未发起网络请求，未收到脚本错误或素材加载失败。',
  '',
  '程序 SHA-256 为 '+report.gameSha256+'。',
  '',
  '## 七档进度',
  '',
  '| 首页 | 家养 | 森林 | 草原 | 海洋 | 动物园 | 史前 | 昆虫 |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...report.states.map(({n,album})=>'| ['+n+' / 210](../screens/home-'+String(n).padStart(3,'0')+'.png) | '+Object.values(album).join(' | ')+' |'),
  '',
  '逐档打开关卡选择和我的动物，逐个分类滚动至末行。七档的关卡数、收藏数和存档一一对应。每档检查 210 个关卡位置、名称、难度、通关状态和 210 张卡片的图鉴编号、名称及绘制资源。首次进入关卡和点击定位按钮都能找到当前目标。',
  '',
  '空图鉴和满图鉴各点开 210 次详情。全部 420 组卡片和放大图的实际绘制路径与索引一致，动物名称、分类、介绍和解锁条件或对应关卡通过核对。返回后原卡片和图片坐标保持不变。另核对首页全部 210 只动物和七座浮岛，检查循环回到赤狐。',
  '',
  '[关卡选择](../screens/levels-125-prehistoric.png) · [混合图鉴](../screens/album-175-domestic-end.png) · [剪影详情](../screens/detail-000-126.png) · [收集详情](../screens/detail-210-126.png) · [三角龙](../screens/island-126.png) · [牦牛](../screens/island-176.png) · [水黾](../screens/island-210.png)',
  '',
  '## 进度来源与通关',
  '',
  '- 新玩家跳过试玩后，从正式第一关进入。[首次通关](../screens/settle-first.png) 和 [重复通关](../screens/settle-replay.png) 各 53 步，重玩保留首次收集时间，总数仍是 1。',
  '- 旧档 125 使用程序自带的旧版模拟存档。迁移后旧版与新版的 125 条关卡和收藏记录一致。关闭页面后重新打开，旧版记录未变，可正常[进入第 126 关](../screens/play-126.png)。',
  '- 100、175、209 使用验收入口直达下一关，再重新打开页面读取最近试玩。第 210 关按冻结证明完成 70 步，[末关结算](../screens/settle-210.png) 显示全部收集，提供重新挑战和返回首页，无下一关。再次打开后保持 210 / 210。',
  '- 关卡证明通过指针事件逐步选球并检查每步存档修订号。通关复演和首页全量轮转采用加速时钟，其他浏览、滚动、布局和性能测试使用正常时钟。验收脚本不写入玩家存档。',
  '',
  '## 屏幕与滚动',
  '',
  '标准视口为 390 × 844。另模拟两组安全区，检查返回、页签、定位、末行点击和详情关闭。',
  '',
  '- [窄屏 320 × 568](../screens/narrow-album.png) 顶部留 52，底部留 12。分别在选关页和图鉴页横滑分类栏，双向切换。横滑不改变卡片纵向位置。',
  '- [大屏 430 × 932](../screens/large-detail.png) 顶部留 95，底部留 34，左右各留 6。七个分类同屏显示。',
  '',
  '## 连续切换与内存',
  '',
  '在满图鉴预热一轮后，按相同顺序连续切换 '+switches+' 次。浏览器从按下分类按钮到观察到本屏所有卡片图片绘制完成，中位数 '+medianMs+' 毫秒，P95 为 '+p95Ms+' 毫秒，最大 '+maxMs+' 毫秒。包括本地读取、解码、绘图和测试观察开销。',
  '',
  '| 采样点 | JS 堆 MiB | 存活图片对象数 | 图片按 RGBA 估算 MiB |',
  '| --- | --- | --- | --- |',
  ...marks.map((v,i)=>'| '+['预热结束','第 5 轮','第 10 轮','模拟内存告警并重绘后'][i]+' | '+mib(v.jsHeapBytes)+' | '+v.liveImageObjects+' | '+mib(v.rgbaBytes)+' |'),
  '',
  '在计时区间外触发浏览器垃圾回收，用弱引用统计仍存活的图片对象。堆内存包含离线网页适配器及资源字符串。RGBA 按宽 × 高 × 4 估算，不代表进程、显存或微信真机占用。模拟告警后重新加载，当前页图鉴位置和内容通过检查。',
  '',
  '本报告只覆盖桌面浏览器离线模拟，不涵盖微信真机、线上下载耗时、真实账号或好友榜。',
  '',
  '[420 项实际绘制明细](browser-art.csv) · [运行记录和计时样本](browser.json) · [截图目录](../screens/)',
  ''
]
writeFileSync(join(reports,'browser.md'),lines.join('\n'))
console.log('PASS',report.gameSha256,report.screens.length,'screens',rows.length,'detail checks')
