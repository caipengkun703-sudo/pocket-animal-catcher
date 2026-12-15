// Only Stage3.1-approved data, no production writes. Rebuild uses original archives.
import assert from 'node:assert/strict'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {unzipSync} from 'fflate'
import {build} from 'esbuild'
import {key,hash,digest,parse,encode,chosen,swaps,labels,names,reviewDigest,manifest,inspectQueue,swapped,validate} from './validation.mjs'

const here=dirname(fileURLToPath(import.meta.url)),repo=resolve(here,'../..')
const parent=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher'),dest=join(parent,key)
const upstream='v120-stage3.1-review',candidate='candidate-175/',rm='remaster-125-v2-final'
const base='1026b245d89ddd83ed69e39cc98b3f587cc8b190'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',cwd:repo,maxBuffer:4<<20}).trim()
assert.equal(git('rev-parse',base+'^{commit}'),base)
const safe=['packages','game','wechat-minigame','samples/v120','samples/v1240','samples/v1300','samples/v1310']
assert.equal(git('diff','--name-only',base,'--',...safe),'')
assert.equal(git('status','--porcelain','--',...safe),'')
const readJson=p=>parse(read(p))
const archives={}
function archive(file,sha){
 const path=join(parent,file),b=read(path)
 assert.equal(hash(b),sha,file)
 assert.equal(read(path+'.sha256','utf8').trim().split(/\s+/)[0],sha,file)
 archives[file]=sha
 return b
}
const review='pocket-animal-catcher-v1.2.0-stage3.1-review.zip'
const source=unzipSync(archive(review,reviewDigest))
const load=k=>parse(source[k]),doc=k=>load(candidate+k)
const listing=manifest(source['SHA256SUMS.txt'])
assert.equal(Object.keys(source).length,listing.size+1)
for(const [f,b] of Object.entries(source)){
 if(f!=='SHA256SUMS.txt')assert.equal(listing.get(f),hash(b),f)
 assert.equal(hash(read(join(parent,upstream,f))),hash(b),f)
}
const original=manifest(source[candidate+'SHA256SUMS.txt'])
for(const [f,sha] of original)assert.equal(sha,listing.get(candidate+f),f)
assert.equal(original.size,1594)
assert.equal(original.get('reports/candidate-175.json'),'7db93eb63909997d67f886cc423cc3abb3610b70c3acdecc1e1eb81b3518c679')
const prot=doc(rm+'/protection.json')
for(const [file,sha] of Object.entries(prot.priorZips))archive(file,sha)
archive('pocket-animal-catcher-v1.2.0-stage3-review.zip','10c35bf323532c47529e70dd157de4a99833274294b4d0769ab784034840a55e')
archive('pocket-animal-catcher-v1.2.0-stage3-pixels45.zip','b196a638928745df1a46fe516635cdc70280222c46fc9c859384c142615f745e')
const earlier=unzipSync(archive(rm+'.zip','ee4fefb2355614c4920b2be3d2dd51c37d89c28cbc3ec50869a5657f5f7fe7bc'))
assert.equal(Object.keys(earlier).length,888)
for(const [file,b] of Object.entries(earlier))assert.equal(hash(b),original.get(rm+'/'+file),file)
const runtime=readJson(join(parent,'v110-release/reports/release-sha256.json'))
assert.equal(git('rev-parse','v1.1.0^{commit}'),prot.stableCommit)
assert.equal(digest(runtime),prot.releaseSha256)
assert.equal(digest(prot.engines),prot.engineDigest)
for(const [file,sha] of Object.entries(runtime))assert.equal(hash(read(join(parent,'v110-release/wechat-upload',file))),sha,file)
for(const [file,sha] of Object.entries(prot.engines))assert.equal(hash(read(join(repo,file))),sha,file)
const protection={baselineCommit:base,stage31:review,stage31Sha256:reviewDigest,
  sourceFilesChecked:listing.size+1,candidateChecks:original.size,
  originalRemasterFiles:Object.keys(earlier).length,archives,core:prot.engines,engineDigest:prot.engineDigest,
  stableBuildCommit:prot.stableCommit,v110RuntimeFiles:Object.keys(runtime).length,v110RuntimeDigest:prot.releaseSha256}
assert.equal(protection.v110RuntimeFiles,320)
assert.equal(Object.keys(protection.core).length,20)
const orig=doc('reports/candidate-175.json')
const catalog=doc('stage3-50/catalog.json')
const recommendations=load('validation/comparison.json').levels
const newStats=load('validation/proposal-summary.json')
const next=structuredClone(orig),out=new Map()
const catalogDiff=[],sources=[]
function put(f,raw){
 assert(!out.has(f),f)
 out.set(f,raw)
}
const add=(f,obj)=>put(f,encode(obj))
const get=file=>{assert(out.has(file),file);return out.get(file)}
const csv=(file,rows)=>put(file,Buffer.from('\ufeff'+rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'))
for(const f of original.keys()){
 if(f.startsWith(rm+'/')||f.startsWith('stage3-50/art/')||f==='stage3-50/order.json'||f==='stage3-50/roster.json')
  put(f,source[candidate+f])
}
assert.deepEqual(Object.keys(orig.counts),Object.keys(names))
assert.deepEqual(orig.labels,labels)
const paths=[]
for(const [idx,r] of next.levels.entries()){
 const n=idx+1,id=r.id,adopt=chosen.includes(n)
 const before=orig.levels[idx],cmp=recommendations.find(q=>q.order===n)
 const maintain=n===132
 const meta=before.data
 const prior=doc(meta.file)
 assert.equal(hash(source[candidate+meta.file]),meta.sha256)
 if(adopt||maintain){
  assert.equal(id,cmp.id)
  assert.equal(cmp.original.fingerprint,before.fingerprint)
  assert.equal(cmp.original.V2,before.V2)
  assert.equal(cmp.original.fileSha256,meta.sha256)
 }
 if(idx>=125){
  for(const field of ['data','proof','stats']){
   const target=r[field].file
   const src=adopt?target.replace('stage3-50/','proposal/'):candidate+target
   const data=source[src]
   assert.equal(listing.get(src),hash(data))
   if(adopt)r[field].sha256=hash(data)
   else assert.equal(hash(data),before[field].sha256)
   put(target,data)
  }
  const prefix='stage3-50/analysis/'+(r.sample?'historical':'new')+'/'+id
  for(const part of ['-A.json','-A.json.gz','-B.json','-B.json.gz','-branches.json']){
   const target=prefix+part,src=adopt?target.replace('stage3-50/','proposal/'):candidate+target
   assert(source[src],src);put(target,source[src])
  }
  const path='stage3-50/paths/results/'+id+'.json'
  put(path,source[adopt?'paths/proposal/'+id+'.json':candidate+path])
  const branch=parse(get(path)).summary
  paths.push(branch)
  if(adopt){
   const summary=newStats.find(x=>x.id===id)
   assert.equal(summary.fingerprint,cmp.proposal.fingerprint)
   assert.equal(summary.sha256,r.data.sha256)
   assert.equal(summary.proofSha256,r.proof.sha256)
   assert.equal(summary.artSha256,r.art.matrix.sha256)
   assert.equal(summary.label,r.label)
   assert.deepEqual(cmp.changes,swaps[n])
   assert.deepEqual(swapped(prior,swaps[n]),parse(get(r.data.file)))
   assert.equal(branch.fingerprint,summary.fingerprint)
   assert.equal(branch.steps,summary.steps)
   assert.equal(branch.pairs,summary.pairs)
   const s=parse(get(r.stats.file))
   Object.assign(r,branch,{V1:summary.V1,V2:summary.V2,win:summary.win,groupV2:summary.scoreGroups,
    pressure:+(s.pressure.averageOccupancy*100).toFixed(2),simPressure:summary.simulationPressure,
    simDoubles:summary.actualSelectionsAvg,activations:summary.actualActivations,
    doublePicks:summary.actualSelections,source:'Stage3.1 已确认换位'})
   assert.equal(r.V2,cmp.proposal.V2)
   assert.equal(r.label,cmp.proposal.label)
  }
  for(const [k,v] of Object.entries(branch))assert.deepEqual(r[k],v,k)
  const c=catalog[idx-125]
  assert.equal(c.id,id)
  for(const k of Object.keys(c))c[k]=r[k]
  assert.equal(c.fingerprint,r.fingerprint)
 }else assert.deepEqual(before,r)
 const level=parse(get(r.data.file)),q=inspectQueue(level),priorQ=inspectQueue(prior)
 assert.deepEqual(q.bindings,priorQ.bindings)
 assert.deepEqual(prior.board,level.board)
 assert.deepEqual(prior.palette,level.palette)
 if(!adopt){
  assert.deepEqual(r,before)
  assert.equal(q.queueSha256,priorQ.queueSha256)
 }else assert.notEqual(q.queueSha256,priorQ.queueSha256)
 for(const [f,v] of Object.entries({queueSha256:q.queueSha256,bindingsSha256:q.bindingsSha256,
   boardSha256:digest(level.board),paletteSha256:digest(level.palette),matrixRowsSha256:hash(JSON.stringify(doc(r.art.matrix.file).rows))})){
  if(r[f]!==undefined)assert.equal(r[f],v)
  r[f]=v
 }
 r.stage31Adopted=adopt;r.stage31OriginalFingerprint=before.fingerprint
 r.categoryName=names[r.category]
 if(cmp)catalogDiff.push({order:n,id,name:r.name,levelId:r.levelId,animalId:r.animalId,selected:adopt?'proposal':'original',
   exchanges1Based:adopt?swaps[n]:[],priorV1:before.V1,finalV1:r.V1,priorV2:before.V2,finalV2:r.V2,label:r.label,
   originalFingerprint:before.fingerprint,finalFingerprint:r.fingerprint,
   unchangedBindings:q.bindingsSha256,originalQueue:priorQ.queueSha256,finalQueue:q.queueSha256,
   originalConfig:meta.sha256,finalConfig:r.data.sha256,originalProof:before.proof.sha256,finalProof:r.proof.sha256})
 sources.push({id,order:n,source:adopt?'proposal':'candidate-175',originalData:meta.sha256,data:r.data.sha256,proof:r.proof.sha256})
 assert.deepEqual(before.art,r.art)
}
assert.deepEqual(catalogDiff.map(v=>v.order),[132,...chosen])
assert.deepEqual(catalogDiff.map(v=>v.finalV2),[44,31,32.5,41,41,32,42])
assert.equal(sources.filter(x=>x.data!==x.originalData).length,6)
Object.assign(next,{version:'V1.2.0 Stage3.2',baseline:key,environment:'offline-frozen',sourceStage31:reviewDigest,
 stage31Adopted:chosen,stage31Kept:[132],production:false,
 categories:Object.entries(names).map(([code,name])=>({code,name,displayOrders:next.levels.filter(r=>r.category===code).map(r=>r.displayOrder)}))})
add('reports/final-175.json',next)
add('reports/config-changes.json',catalogDiff)
add('reports/protection.json',{...protection,sourceSelection:sources})
add('stage3-50/catalog.json',catalog)
add('stage3-50/paths/summary.json',paths)
console.log('Source protection and selection verified')
const audit=await validate(get)
console.log(audit.summary,audit.counts)

// Re-read original PNGs through the unmodified checker. For every final record,
// both the pixel image and the board/palette have already been checked for byte
// identity/equality above. Revalidate all references before writing the new set.
const art=parse(execFileSync('python',['-B',join(here,'../v1310/baseline/art_175.py'),join(parent,upstream,'candidate-175')],{encoding:'utf8',maxBuffer:8<<20}))
assert.equal(art.records.length,175)
const ids=next.levels.map(x=>[x.displayOrder,x.id,x.animalId,x.levelId,x.name,x.category])
for(const [i,row] of next.levels.entries()){
 const prev=orig.levels[i],check=art.records[i]
 assert.deepEqual(ids[i],[prev.displayOrder,prev.id,prev.animalId,prev.levelId,prev.name,prev.category])
 assert.equal(check.id,row.id);assert.equal(check.matrixRowsSha256,row.matrixRowsSha256)
 for(const ref of [...Object.values(row.art),...(check.preview?[check.preview]:[])]){
  assert.equal(hash(get(ref.file)),ref.sha256)
  assert.equal(original.get(ref.file),ref.sha256)
 }
}
const unchangedArt={...art.summary,stage31SourceCsvMatches:art.summary.csvMatches}
delete unchangedArt.csvMatches
const pairChanges=catalogDiff.reduce((n,r)=>n+r.exchanges1Based.length,0)
const oldDataCount=sources.filter(x=>x.source==='candidate-175').length
const labelsByCategory=Object.fromEntries(Object.keys(names).map(k=>[k,Object.fromEntries(Object.keys(labels).map(s=>[s,next.levels.filter(r=>r.category===k&&r.label===s).length]))]))
const sum=(list,field)=>list.reduce((t,v)=>t+v[field],0)
const summary={
 baseline:key,sourceCommit:base,sourceArchiveSha256:reviewDigest,production:false,
 accepted:chosen,keptOriginal:[132],exchanges:pairChanges,unchangedConfigs:oldDataCount,
 priorProposals:next.levels.filter(r=>r.selectedProposal).map(r=>r.id),samples:next.levels.filter(r=>r.sample).map(r=>r.id),
 finalIndexSha256:hash(get('reports/final-175.json')),identitySha256:digest(ids),referenceChecks:audit.counts,
 categories:next.counts,labels,labelsByCategory,proofReplay:audit.summary,art:unchangedArt,
 totalBalls:sum(next.levels,'balls'),totalColors:audit.checks.length*6,
 entries:next.levels.map(r=>({displayOrder:r.displayOrder,id:r.id,animalId:r.animalId,levelId:r.levelId,
  name:r.name,category:r.category,categoryName:r.categoryName,internalOrder:r.internalOrder,
  stage31Adopted:r.stage31Adopted,V1:r.V1,V2:r.V2,label:r.label,rank:r.rank,
  fingerprint:r.fingerprint,boardSha256:r.boardSha256,paletteSha256:r.paletteSha256,matrixRowsSha256:r.matrixRowsSha256,
  queueSha256:r.queueSha256,bindingsSha256:r.bindingsSha256,data:r.data,stats:r.stats,proof:r.proof,art:r.art}))
}
assert.equal(summary.totalBalls,audit.summary.steps+audit.summary.doublePicks)
assert.equal(pairChanges,7)
add('reports/freeze.json',summary)
add('reports/replay-175.json',{summary:audit.summary,subsets:audit.subsets,records:audit.records})
add('reports/protocol-175.json',audit.checks)
add('reports/queues-175.json',audit.queues)
add('reports/art-175.json',{summary:unchangedArt,records:art.records})
csv('reports/final-175.csv',[
 ['展示关号','源内序号','编号','物种','分类','动物ID','关卡ID','V1','V2','难度标签','证明步数','关卡文件','证明文件','原生像素画','像素矩阵','指纹'],
 ...next.levels.map(r=>[r.displayOrder,r.internalOrder,r.id,r.name,r.category,r.animalId,r.levelId,r.V1,r.V2,r.label,r.steps,r.data.file,r.proof.file,r.art.pixel.file,r.art.matrix.file,r.fingerprint])])
csv('reports/config-changes.csv',[
 ['关号','动物','决策','同列互换（从 1 起）','原 V1','最终 V1','原 V2','最终 V2','标签','原版 SHA256','最终 SHA256','最终通关证明 SHA256'],
 ...catalogDiff.map(r=>[r.order,r.name,r.selected==='original'?'保留原版':'采用建议',r.exchanges1Based.map(([c,a,b])=>'第'+c+'列 '+a+'↔'+b).join('、')||'无',r.priorV1,r.finalV1,r.priorV2,r.finalV2,r.label,r.originalConfig,r.finalConfig,r.finalProof])])
csv('reports/audit-175.csv',[
 ['关号','名称','动物ID','关卡ID','分类','关卡来源','V1','V2','难度','协议','宽','高','有效格','捕捉球','逐色格数','逐色球容量','逐色守恒','绑定激活','双选','五槽步数','帧数','峰值','最终状态','剩余','队列 SHA256','绑定 SHA256','像素矩阵文件 SHA256','关卡 SHA256','证明 SHA256'],
 ...next.levels.map((r,i)=>{
  const q=audit.checks[i],p=audit.records[i]
  return [r.displayOrder,r.name,r.animalId,r.levelId,r.categoryName,r.stage31Adopted?'Stage3.1 换位':'原候选',r.V1,r.V2,r.label,q.protocol,r.width,r.height,r.pixels,r.balls,
   q.colors.join(' / '),q.capacity.join(' / '),'通过',p.activations,p.doublePicks,p.steps,p.frames,p.peak,p.result,p.remaining,r.queueSha256,r.bindingsSha256,r.art.matrix.sha256,r.data.sha256,r.proof.sha256]
 })])
csv('reports/categories.csv',[['分类代码','分类名称','关数','轻松','普通','困难','挑战','展示关号（由小到大）'],
 ...next.categories.map(c=>[c.code,c.name,c.displayOrders.length,...Object.values(labelsByCategory[c.code]),c.displayOrders.join('、')])])
const verification=await build({entryPoints:[join(here,'verify.mjs')],format:'esm',platform:'node',target:'node22',bundle:true,write:false,charset:'utf8'})
put('verify-175.mjs',verification.outputFiles[0].contents)
const catRows=next.categories.map(c=>'| '+[c.name,...Object.values(labelsByCategory[c.code]),c.displayOrders.length].join(' | ')+' |').join('\n')
const changeRows=catalogDiff.map(r=>'| '+[r.order,r.name,r.selected==='original'?'保留原版':'采用建议',
 r.exchanges1Based.map(([c,a,b])=>'第'+c+'列 '+a+'↔'+b).join('、')||'无',r.priorV1+' → '+r.finalV1,r.priorV2+' → '+r.finalV2,r.label].join(' | ')+' |').join('\n')
const {steps,frames,activations,wins,peak,remaining}=summary.proofReplay
const text=`# 口袋动物捕捉 V1.2.0 Stage3.2 · 175 关正式数据冻结报告

2026 年 12 月 15 日　·　${key}　·　离线数据基线

**${wins}/175 关已通过五槽、无道具、无广告、无救援共享引擎回放。** 采用六份已验收换位配置，保留第 132 关原版。175 份像素矩阵、原画与剪影均未改动。此包用于内容冻结和查验，尚未接入生产工程，不能作为微信上传包使用。

## 一、配置选择

位置按开局队列，从左至右数列，自上而下数行，均从 1 开始。

| 关号 | 动物 | 决策 | 同列换位 | V1 | V2 | 标签 |
|---|---|---|---|---:|---:|---|
${changeRows}

对六份采用的配置逐项复核。把原配置中指定的未绑定球按上表交换，所得结构与策划选定的 Stage3.1 版本完全一致。共 ${pairChanges} 对换位，未更改球 ID、颜色、容量、数量、所在列、绑定对象、调色板或画布。六关同时切换为匹配的新证明、分析记录和路径统计。第 132 关未采用建议版，原版 V2 为 44。

- 其余 ${oldDataCount} 关配置与证明保留原始字节。其中 remaster-125-v2-final 的 888 个文件与原独立冻结包全部一致，保留此前八处已批准的优化。
- 126、127、130、151、170 关保留 S01、S03、S05、S02、S04 已验收样例的 ID 与内部编号。所有列表以 displayOrder 为展示关号，不用 internalOrder 重排。前 125 关的分类交错分布，按 category 取各类 25 关，不按连续区间推定分类。
- 七个决策的源配置、最终配置、队列和证明摘要详见 [变更对照](reports/config-changes.json)。

## 二、难度分布

| 分类 | 轻松 | 普通 | 困难 | 挑战 | 合计 |
|---|---:|---:|---:|---:|---:|
${catRows}
| **全关** | **25** | **41** | **69** | **40** | **175** |

沿用原 V2 函数和分档。轻松至 20 分，普通至 30 分，困难至 40 分，超过 40 分为挑战。新增 50 关分布仍为 5、10、20、15。原 125 关以冻结统计与两组评分核对，新增 50 关以同指纹的 100 组已存轨迹校验种子、计数、剩余像素、双选和压力，并按原函数复算 V2。历史 400,000 局仅用于核对，含已采用的 6 关 48,000 局。此次新执行策略模拟 0 局。此处没有使用玩家通关率。

## 三、本次重新执行的完整检查

| 检查 | 结果 |
|---|---|
| 协议及身份 | 175/175 通过。175 个展示号、动物 ID、关卡 ID 及关卡指纹分别唯一，名称、分类、ID 和顺序符合原候选。 |
| 容量与队列 | 175 关、${summary.totalColors.toLocaleString('en-US')} 个逐色等式全部成立。共 ${summary.totalBalls.toLocaleString('en-US')} 颗球，单球容量 1—12，四列三行可见，球号在本关内唯一。 |
| 绑定 | 所有 ${activations} 次首次激活均为首排与次排相邻列斜向，双向映射正确。所有双选均要求两个空槽，余一槽时用原引擎检查双选均被拦截。 |
| 证明 | 原共享引擎重放 ${steps.toLocaleString('en-US')} 步，${frames.toLocaleString('en-US')} 帧与所选证明逐帧一致。占用峰值 ${peak}，全部胜利，合计剩余 ${remaining} 像素。 |
| 像素画 | 175 张原生 PNG 的透明度、颜色和位置逐格核对，共 ${art.summary.totalPixels.toLocaleString('en-US')} 个有效格。矩阵与最终关卡始终相同，六色有效且连通，50 份放大预览保持最近邻显示。 |
| 原有高清图鉴 | 125 份旧图鉴和 5 份样例各与同尺寸剪影逐像素核对透明度，全部相同。其余 45 种仅保留已冻结像素资产，后续图鉴资源请独立验收。 |
| 工程保护 | 20 个核心文件与原摘要相符，V1.1.0 的 320 个运行文件与稳定版摘要相符。包括 Stage3.1 在内核对 ${Object.keys(archives).length} 份历史压缩包。 |

## 四、访问数据与复核

- [175 关索引](reports/final-175.json) 中 levels 是唯一最终列表，含原始与最终指纹。每条 data、stats、proof 和 art 的 file 从本目录开始解析，SHA-256 按原始字节计算。前 125 关独立子包的内部索引沿用自身目录作为根。
- [简表](reports/final-175.csv)　[全量逐关结果](reports/audit-175.csv)　[七类映射](reports/categories.csv)　[七项决策](reports/config-changes.csv)
- [结构化冻结清单](reports/freeze.json)　[完整文件摘要](SHA256SUMS.txt)　[队列与绑定](reports/queues-175.json)　[逐色与绑定激活](reports/protocol-175.json)
- [逐关回放和帧摘要](reports/replay-175.json)　[像素与原画校验](reports/art-175.json)　[历史包与稳定版保护](reports/protection.json)
- 在本目录用 Node.js 24 执行 \`node verify-175.mjs\`。验证程序已打包依赖，只读核对完整 SHA-256、原生协议、容量、绑定、已存分数、逐帧证明和六关换位逆推。SHA256SUMS.txt 不列自身，外层压缩包另有 .zip.sha256。
- 研发源提交 \`${base}\`。本轮输出目录完全独立。需要回退时直接取回历史 Stage3.1 包中的 candidate-175 原候选，无需更改玩家存档。

本次直接使用受保护共享引擎在本地运行自动化回放。Stage3.1 的真机验收来自策划确认，未另行开展 Stage3.2 客户端实测。未改动生产工程、玩家存档、体力、广告、排行榜、游戏规则及动画，未上传、提审或发布。
`
put('README.md',Buffer.from(text))
put('SHA256SUMS.txt',Buffer.from([...out.keys()].sort().map(file=>hash(get(file))+'  '+file).join('\n')+'\n'))
const check=process.argv.includes('--check')
if(!check)assert(!existsSync(dest),'Refusing to overwrite the frozen baseline')
for(const [file,b] of out){
 const name=join(dest,file)
 if(!check){mkdirSync(dirname(name),{recursive:true});write(name,b,{flag:'wx'})}
 assert.equal(hash(read(name)),hash(b),name)
}
const log=execFileSync(process.execPath,['verify-175.mjs'],{cwd:dest,encoding:'utf8'}).trim()
assert(log.includes('Five-slot wins 175'))
console.log(log)
const result={baseline:key,sourceCommit:base,accepted:chosen,retained:[132],files:out.size,listed:out.size-1,unchangedConfigs:oldDataCount,
  sha256sums:hash(get('SHA256SUMS.txt')),index:summary.finalIndexSha256,freeze:hash(get('reports/freeze.json')),
  summary:audit.summary,counts:audit.counts,art:unchangedArt,labels,categories:next.counts,archiveCount:Object.keys(archives).length,
  stableRuntimeFiles:protection.v110RuntimeFiles,coreFiles:Object.keys(protection.core).length,log}
const destAudit=join(here,'audit.json')
if(check)assert.deepEqual(readJson(destAudit),result)
else write(destAudit,encode(result),{flag:'wx'})
