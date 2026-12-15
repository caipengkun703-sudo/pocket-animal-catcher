// Audit a real packed catalog, never generate an alternate runtime to verify it.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {basename,join} from 'node:path'
import {openStage} from '../../../wechat-minigame/packed-level.mjs'
import {prepareOfficialContent} from '../../../wechat-minigame/build.mjs'
import {prepareStage51Content,readLegacyIndex,readFrozenIndex,indexHash,legacyHash} from './index.mjs'
import {replayAll} from './replay.mjs'

const [packedPath,dir]=process.argv.slice(2)
assert(packedPath&&dir,'Usage: node scripts/v1510/content/audit.mjs <packed-runtime.json> <report-directory>')
const input=readFileSync(packedPath)
const runtimeHash=createHash('sha256').update(input).digest('hex')
const legacy=readLegacyIndex()
const frozen=readFrozenIndex()
const {entries}=await prepareStage51Content(await prepareOfficialContent())
const actual=JSON.parse(input).map(openStage)
assert.equal(actual.length,210)
for(const [i,entry] of actual.entries()){
  assert.deepEqual(entry,entries[i],entry.levelId+' is different after loading')
}
const {rows,summary}=await replayAll(actual)
const labels={'轻松':0,'普通':0,'困难':0,'挑战':0}
const categories={}
const classNos={}
for(const row of rows){
  labels[row.label]++
  categories[row.categoryId]=(categories[row.categoryId]??0)+1
  ;(classNos[row.categoryId]??=[]).push(row.categoryOrder)
}
assert.deepEqual(labels,{'轻松':32,'普通':48,'困难':83,'挑战':47})
assert.deepEqual(categories,{domestic:30,forest:30,grassland:30,ocean:30,zoo:30,prehistoric:30,insect:30})
for(const numbers of Object.values(classNos))assert.deepEqual(numbers,Array.from({length:30},(_,i)=>i+1))
const differences=actual.filter(x=>x.level.order!==x.sortOrder).map(x=>x.sortOrder)
const oldNumbers=legacy.filter(x=>x.sortOrder!==x.displayNumber).length
const mapped=actual.map((x,i)=>{
  const before=legacy[i]
  const current=frozen.levels[i]
  return {
    oldOrder:before?.sortOrder??'',oldAlbum:before?.displayNumber??'',order:x.sortOrder,levelId:x.levelId,
    animalId:x.animalId,name:x.name,category:x.category,categoryId:x.categoryId,categoryOrder:x.categoryOrder,
    album:x.displayNumber,internalOrder:x.level.order,oldVersion:before?.version??'',frozenVersion:current.levelVersion??'',
    runtimeVersion:x.version,oldFingerprint:before?.fingerprint??'',frozenFingerprint:current.fingerprint,
    runtimeFingerprint:rows[i].fingerprint,V2:x.V2,label:x.label
  }
})
const csv=(names,cols,items)=>{
  const line=xs=>xs.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')
  return '\uFEFF'+[line(names),...items.map(r=>line(cols.map(k=>r[k])))].join('\r\n')+'\r\n'
}
mkdirSync(dir,{recursive:true})
const save=(name,data)=>writeFileSync(join(dir,'content-'+name),data)
save('mapping.csv',csv(['原关号','旧图鉴号','正式全局关号','levelId','animalId','名称','分类','分类键','分类序号','展示图鉴号','冻结内部 order','旧运行版本','冻结索引版本','新运行版本','原关卡指纹','冻结关卡指纹','实际运行指纹','V2','档位'],Object.keys(mapped[0]),mapped))
save('replay.csv',csv(['全局关号','名称','levelId','animalId','运行版本','有效像素','球数','五槽操作数','含初态总帧','峰值槽位','绑定激活','双球选择','多球吸附回合','剩余像素','结果','运行指纹','源文件 SHA256','证明 SHA256'],['order','name','levelId','animalId','version','pixels','balls','steps','frames','peak','activations','doublePicks','parallelTurns','remaining','verdict','fingerprint','sourceSha256','proofSha256'],rows))
const when=new Date().toISOString()
save('replay.json',JSON.stringify({
  executedAt:when,environment:{node:process.version,os:process.platform,arch:process.arch},
  source:frozen.baseline,indexHash,legacyHash,runtimeFile:basename(packedPath),runtimeHash,
  packedBytes:input.length,summary,labels,categories,rows
},null,2)+'\n')
const transitions=[125,126,175,176,209,210].map(n=>{
  const r=rows[n-1]
  return '| '+[r.order,r.name,r.animalId,r.steps,r.peak,r.remaining,r.verdict].join(' | ')+' |'
}).join('\n')
save('replay.md',`# 210 关内容接入与五槽复演

本轮在 Node ${process.version}（${process.platform} ${process.arch}）中执行完成。记录时间为 ${when}。输入为微信 Stage5.1 构建产出的 ${basename(packedPath)}，文件 ${input.length.toLocaleString('en-US')} 字节，SHA-256 为 ${runtimeHash}。

**${summary.wins} / 210 关实测通关，最高占用 ${summary.peak} 个槽位，总剩余像素 ${summary.remaining}。** 仅正常选取列首，未启用道具、广告或救援。全程使用临时内存，不读取真实存档。此报告验证共享引擎及客户端会话的稳定状态，不包含动画帧率、微信原生接口、开发者工具编译或手机实测。

## 数据保护

- 关卡来源为 ${frozen.baseline}，索引 SHA-256 为 ${indexHash}。工程内各关保留原始 JSON 字节，证明采用 gzip 无损封装并按原始解压字节校验。构建不生成新球、不调换顺序，玩家运行目录不含解答。
- 从实际打包文件以 openStage 解码，逐关逐字段对照原始配置。210 份运行关卡的规范化 SHA-256 全部匹配冻结指纹。棋盘、队列和绑定也分别核对冻结摘要。颜色各自的像素数量与同色球容量匹配，关卡 ID 与动物 ID 各自唯一。
- 家养、森林、草原、海洋、动物园、史前、昆虫七类各 30 关。各类内部顺序均为 1–30。V2 和标签直接取自冻结目录，按既有分档函数复核。轻松 ${labels.轻松}、普通 ${labels.普通}、困难 ${labels.困难}、挑战 ${labels.挑战} 关。
- [原 125 关至 210 关映射表](content-mapping.csv) 保留旧关号、图鉴编号、稳定 ID、类内序号、版本、旧指纹与新指纹。旧图鉴编号有 ${oldNumbers} 项不同于全局关号。新增 85 行没有旧关号，编号不参与存档判断。
- 全局顺序只采用冻结 displayOrder。第 ${differences.join('、')} 关的内部 order 与展示顺序不同，原值不改写。旧 125 关保持身份不变，因重制内容变更仅对运行外层版本加 1。新增 85 项原始索引的空版本保留，首次运行版本为 1。不会回写历史通关版本。旧运行元数据摘要为 ${legacyHash}。

## 复演方法与结果

1. 经正式协议、发布绑定约束及运营证明校验器逐关检查 210 份证明。用现有分析器 replayPath 执行每条五槽路径，逐帧比对冻结状态、选球、占用及结果。首次绑定时检查相邻列首、次排斜连，双选前检查两槽余量。
2. 将项目实际微信 GameSession 编译到本地 Node 进程，依次从第 1 关正常选到第 210 关。以共享选择与吸附逻辑确认每步棋盘、队列、球及剩余容量、胜负状态和证明一致。逐格核对像素归属颜色、有效位置及不重复捕捉。该路径独立于正式存档迁移专项验证。
3. 共执行 ${summary.steps} 次选取，核对 ${summary.frames} 个稳定状态（含每关初态），${summary.pixels} 个像素、${summary.balls} 颗球，实际激活绑定 ${summary.activations} 组、双选 ${summary.doublePicks} 次。单次操作中有多颗不同球吸附的回合为 ${summary.parallelTurns} 次。峰值按选择前已占槽数加上本次实际入槽数统计。未接触真实用户数据。

| 全局关号 | 动物 | animalId | 步数 | 槽位峰值 | 剩余像素 | 实测 |
|---:|---|---|---:|---:|---:|---|
${transitions}

[逐关复演表](content-replay.csv) · [逐关校验值与统计](content-replay.json)
`)
console.log(JSON.stringify({runtimeHash,summary,categories,labels}))
