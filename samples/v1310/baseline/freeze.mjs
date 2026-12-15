// Only read prior releases. Verify everything in memory before creating a new baseline.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,readdirSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {unzipSync} from 'fflate'
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../../packages/visible-bonds/authoring.mjs'
import {canActivateDiagonal} from '../../../packages/visible-bonds/index.mjs'
import {canonical,context,fingerprint,replayPath} from '../../../packages/analysis/index.mjs'
import {verifyProof} from '../../../packages/operations/model.mjs'
import {pixelStats} from '../../../packages/editor-model/index.js'
import {scoreV2} from '../../../packages/difficulty-v2/score.mjs'
import {badgeForEntry,badgeForScore} from '../../../game/level-badges.mjs'

const here=dirname(fileURLToPath(import.meta.url)),repo=resolve(here,'../../..')
const root=resolve(process.env.ANIMAL_CATCHER_OUTPUT||'D:/AnimalCatcher')
const source=join(root,'v120-stage3-review'),dest=join(root,'v120-stage3.1-review','candidate-175')
const base='2e7c381129027a15d4d68bcc65a5859e9612cb31'
const review='pocket-animal-catcher-v1.2.0-stage3-review.zip'
const frozen='remaster-125-v2-final'
const shaReview='10c35bf323532c47529e70dd157de4a99833274294b4d0769ab784034840a55e'
const shaRemaster='ee4fefb2355614c4920b2be3d2dd51c37d89c28cbc3ec50869a5657f5f7fe7bc'
const shaPixels='b196a638928745df1a46fe516635cdc70280222c46fc9c859384c142615f745e'
const checkOnly=process.argv.includes('--check-only')
const auditOnly=process.argv.includes('--audit-only')
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',maxBuffer:16*1024*1024}).trim()
const bytes=s=>Buffer.from(s,'utf8'),hash=data=>createHash('sha256').update(data).digest('hex')
const sha=path=>hash(read(path)),digest=obj=>hash(canonical(obj))
const parse=raw=>JSON.parse(Buffer.from(raw).toString('utf8').replace(/^\uFEFF/,''))
const json=path=>parse(read(path)),encode=o=>bytes(JSON.stringify(o,null,2)+'\n')
function verifyPath(path){
 assert(!/[\\:]/.test(path)&&!path.includes('../')&&!path.startsWith('/')&&path.split('/').every(v=>v&&v!=='.'&&v!=='..'))
 return path
}
function sums(raw){
 const m=new Map()
 for(const line of Buffer.from(raw).toString('utf8').trimEnd().split(/\r?\n/)){
  const [,sha,name]=/^([0-9a-f]{64})  (.+)$/.exec(line)
  assert(!m.has(name));m.set(verifyPath(name),sha)
 }
 return m
}
const archiveHashes={}
function archive(name,expected){
 const path=join(root,name)
 const data=read(path),actual=hash(data)
 assert.equal(actual,expected,name)
 assert.equal(read(path+'.sha256','utf8').trim().split(/\s+/)[0],expected,name)
 archiveHashes[name]=actual
 return data
}
function files(dir,root=''){
 return readdirSync(dir,{withFileTypes:true}).flatMap(row=>{
  assert(!row.isSymbolicLink())
  const name=root+row.name
  return row.isDirectory()?files(join(dir,row.name),name+'/'):[name]
 }).sort()
}
const outside=['--','.',':(exclude)samples/v1310/**']
assert.equal(git('rev-parse',base+'^{commit}'),base)
assert.equal(git('diff','--name-only',base,...outside),'')
assert.equal(git('status','--porcelain',...outside),'')
const zip=archive(review,shaReview),src=unzipSync(zip)
const doc=f=>parse(src[f]),listed=sums(src['SHA256SUMS.txt'])
assert.equal(listed.size,1675)
assert.deepEqual(Object.keys(src).sort(),files(source))
assert.equal(Object.keys(src).length,listed.size+1)
for(const [name,raw] of Object.entries(src)){
 verifyPath(name)
 if(name!=='SHA256SUMS.txt')assert.equal(hash(raw),listed.get(name),name)
 assert.equal(sha(join(source,name)),hash(raw),name)
}
const rm=unzipSync(archive(frozen+'.zip',shaRemaster))
const rawBase=sums(rm['SHA256SUMS.txt'])
assert.equal(rawBase.size,887)
assert.equal(Object.keys(rm).length,888)
for(const [file,raw] of Object.entries(rm)){
 if(file!=='SHA256SUMS.txt')assert.equal(rawBase.get(file),hash(raw))
 assert.equal(listed.get(frozen+'/'+file),hash(raw))
}
const px=unzipSync(archive('pocket-animal-catcher-v1.2.0-stage3-pixels45.zip',shaPixels))
assert.equal(Object.keys(px).length,139)
for(const [file,raw] of Object.entries(px))assert.equal(listed.get(file),hash(raw))
const protection=doc(frozen+'/protection.json')
for(const [name,expected] of Object.entries(protection.priorZips))archive(name,expected)
assert.equal(git('rev-parse','v1.1.0^{commit}'),protection.stableCommit)
assert.equal(digest(protection.engines),protection.engineDigest)
assert.equal(Object.keys(protection.engines).length,20)
for(const [file,expected] of Object.entries(protection.engines))assert.equal(sha(join(repo,file)),expected,file)
const release=join(root,'v110-release'),runtime=json(join(release,'reports/release-sha256.json'))
assert.equal(digest(runtime),protection.releaseSha256)
assert.equal(Object.keys(runtime).length,320)
for(const [file,expected] of Object.entries(runtime))assert.equal(sha(join(release,'wechat-upload',file)),expected,file)
const rep='reports/candidate-175',candidate=doc(rep+'.json'),items=candidate.levels
assert.equal(items.length,175)
assert.equal(candidate.production,false)
assert.equal(candidate.source,listed.get(frozen+'/manifest.json'))
const m=doc(frozen+'/manifest.json')
for(let i=0;i<125;i++){
 const row=m.levels[i]
 for(const d of [row.data,row.proof,row.stats,...Object.values(row.art)])d.file=frozen+'/'+d.file
 assert.deepEqual({...row,source:frozen},items[i])
}
const expectedProposals=['R010','R016','R034','R040','R052','R060','R084','R093']
assert.deepEqual(items.filter(x=>x.selectedProposal).map(x=>x.id),expectedProposals)
const featured=doc('stage3-50/order.json')
assert.equal(featured.length,50)
for(const [i,r] of featured.entries())for(const [k,v] of Object.entries(r))assert.equal(items[125+i][k],v)
for(const key of ['id','levelId','animalId','displayOrder','name','fingerprint'])assert.equal(new Set(items.map(r=>r[key])).size,175)
for(const [key,n] of Object.entries(candidate.counts))assert.equal(items.filter(r=>r.category===key).length,n)
for(const [key,n] of Object.entries(candidate.labels))assert.equal(items.filter(r=>r.label===key).length,n)
assert.deepEqual(Object.values(candidate.counts),[25,25,25,25,25,25,25])
const counts={archivedGamesVerified:0,archivedTraceGroups:0,newStrategyGames:0,sourceReferences:0}
const records=[]
const policy=['random','release-slots','remove-pixels','lookahead']
function scores(row,stats){
 assert.equal(stats.fingerprint,row.fingerprint)
 assert.equal(stats.scoring.value,row.V1)
 assert.equal(stats.groups.length,2)
 assert.deepEqual(stats.groups.map(g=>g.group),['A','B'])
 assert.notEqual(stats.groups[0].seed,stats.groups[1].seed)
 assert.equal((stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2,row.V2)
 const wins=[0,0,0,0]
 for(const g of stats.groups){
  const study=row.displayOrder>125
  let log
  if(study){
   const type=row.sample?'historical':'new'
   const stem='stage3-50/analysis/'+type+'/'+row.id+'-'+g.group
   const info=doc(stem+'.json')
   const gz=src[stem+'.json.gz']
   assert.equal(hash(gz),g.traceSha256)
   assert.equal(info.fingerprint,row.fingerprint)
   assert.equal(info.traceSha256,hash(gz))
   assert.equal(info.seed,g.seed)
   assert.equal(info.trialLog,row.id+'-'+g.group+'.json.gz')
   assert.equal(scoreV2(info.evidence).value,g.scoreV2)
   log=parse(gunzipSync(gz))
   assert.equal(log.fingerprint,row.fingerprint)
   assert.equal(log.id,row.levelId)
   assert.equal(log.seed,g.seed)
   assert.equal(log.group,g.group)
   assert.deepEqual(log.strategies,policy)
   counts.archivedTraceGroups++
  }
  for(const [j,p] of g.policies.entries()){
   assert.equal(p.strategy,policy[j]);assert.equal(p.runs,1000)
   wins[j]+=p.wins
   if(!study)continue
   const ts=log.traces[j]
   assert.equal(ts.length,1000)
   assert.equal(ts.filter(t=>!t.remaining).length,p.wins)
   for(const k of ['steps','pressure','remaining','pairs'])assert.equal(ts.reduce((n,t)=>n+t[k],0),p.totals[k])
   assert(ts.every(t=>t.path.length===t.steps&&(!t.remaining)===(t.failure==='none')))
   counts.archivedGamesVerified+=ts.length
  }
 }
 assert.deepEqual(wins.map(v=>v/20),row.win)
 const {label,rank}=badgeForScore(row.V2)
 if(row.displayOrder<=125)assert.deepEqual(badgeForEntry(row),badgeForScore(row.V2))
 else assert.equal(badgeForEntry(row),null)
 assert.equal(label,row.label);assert.equal(rank,row.rank)
}
function replay(row,level,p){
 const {frames}=replayPath(level,p.path)
 assert.equal(frames.length,p.steps+1)
 assert.equal(frames.at(-1).status,'win')
 assert.equal(frames.at(-1).remainingPixels,0)
 assert.deepEqual(JSON.parse(JSON.stringify(frames)),p.frames)
 const peak=Math.max(...frames.map(f=>f.pressure.allocationOccupancy))
 assert.equal(peak,p.peak);assert(peak<=5)
 const activated=new Set(),chosen=new Set(),trace={activations:[],selected:[]}
 const {rules}=context(level)
 for(const f of frames){
  const pos=new Map(f.state.q.flatMap((col,x)=>col.map((b,y)=>[b.id,{column:x,row:y,b}])))
  for(const [id,a] of pos){
   const mate=a.b.bond
   if(mate==null||mate<id||activated.has(id))continue
   const b=pos.get(mate);assert.equal(b.b.bond,id)
   assert(canActivateDiagonal(a,b))
   assert.equal(Math.abs(a.column-b.column),1)
   assert.deepEqual([a.row,b.row].sort(),[0,1])
   activated.add(id)
   trace.activations.push({step:f.step,ids:[id,mate],positions:[[a.column,a.row],[b.column,b.row]]})
  }
  if(f.selected.length===2){
   const pre=frames[f.step-1].state,freeBefore=5-pre.ss.length
   assert(freeBefore>=2)
   const columns=rules.topPairColumns(pre,f.column,5)
   assert.equal(columns.length,2)
   const ids=f.selected.map(b=>b.id)
   const first=Math.min(...ids)
   assert(activated.has(first)&&!chosen.has(first));chosen.add(first)
   for(const col of columns)assert.equal(rules.topPairColumns({...pre,ss:Array.from({length:4},()=>({c:0,n:1}))},col,5),null)
   trace.selected.push({step:f.step,columns,ids,freeBefore})
  }
 }
 assert.deepEqual(trace,p.bonds)
 assert.equal(row.steps,p.steps)
 if(row.frames!=null)assert.equal(row.frames,frames.length)
 assert.equal(row.activations,activated.size)
 assert.equal(row.doublePicks,chosen.size)
 assert.equal(chosen.size,activated.size)
 return {id:row.id,order:row.displayOrder,name:row.name,fingerprint:row.fingerprint,steps:p.steps,peak,frames:frames.length,frameSequenceSha256:hash(JSON.stringify(frames)),
   activations:activated.size,doublePicks:chosen.size,remaining:frames.at(-1).remainingPixels,result:frames.at(-1).status}
}

for(const [idx,row] of items.entries()){
 const n=idx+1
 assert.equal(row.displayOrder,n)
 for(const f of [row.data,row.proof,row.stats,...Object.values(row.art)]){
  assert.equal(listed.get(f.file),f.sha256,f.file)
  if(n>125){
   const local=join(repo,'samples',row.sample?'v120':'v1300',f.file.substring('stage3-50/'.length))
   assert.equal(sha(local),f.sha256,local)
  }
  counts.sourceReferences++
 }
 const level=assertLevel(doc(row.data.file)),p=doc(row.proof.file)
 assert.equal(level.id,row.levelId)
 assert.equal(level.order,row.internalOrder)
 assert.equal(await fingerprint(level),row.fingerprint)
 assert.equal(p.fingerprint,row.fingerprint)
 assert.equal(p.capacity,5)
 for(const key of ['usesTools','ad','rescue'])assert.equal(p[key],false)
 assert.equal(p.path.length,row.steps)
 assert.equal(level.rules.slotCapacity,5)
 assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3)
 assertPublicationBonds(level)
 const queue=level.queue.flat(),{colors,balanced,total,balls}=pixelStats(level)
 assert.equal(level.queue.length,4)
 assert.equal(new Set(queue.map(b=>b.id)).size,row.balls)
 assert.equal(row.balls,balls)
 assert(queue.every(b=>b.n>=1&&b.n<=12))
 assert.equal(total,row.pixels)
 assert(balanced&&colors.every(q=>q>0))
 assert.deepEqual(colors,row.colors)
 assert.deepEqual(colors,level.palette.map((_,c)=>queue.filter(b=>b.c===c).reduce((n,b)=>n+b.n,0)))
 const pairs=queue.filter(b=>b.bond!=null).length/2
 assert.equal(pairs,row.activations)
 assert.equal(level.rules.bondMilestones.length,0)
 assert(await verifyProof({level,proof:p}))
 scores(row,doc(row.stats.file))
 records.push(replay(row,level,p))
 if(n%25===0)console.log(n,'verified')
}
const sum=(list,k)=>list.reduce((n,r)=>n+r[k],0)
function stats(records){
 return {levels:records.length,steps:sum(records,'steps'),frames:sum(records,'frames'),peak:Math.max(...records.map(r=>r.peak)),activations:sum(records,'activations'),doublePicks:sum(records,'doublePicks'),remaining:sum(records,'remaining'),wins:records.filter(r=>r.result==='win').length}
}
const summary=stats(records)
console.log(summary,counts)
assert.equal(counts.archivedTraceGroups,100)
assert.equal(counts.archivedGamesVerified,400000)
assert.equal(summary.steps,9583)
assert.equal(summary.doublePicks,261)
assert.equal(counts.sourceReferences,1135)

const art=parse(execFileSync('python',['-B',join(here,'art_175.py'),source],{encoding:'utf8',maxBuffer:8*1024*1024}))
const fileMap=new Map()
let preserved=0
for(const name of Object.keys(src).sort()){
 const expansion=name.startsWith('stage3-50/')&&!name.startsWith('stage3-50/design/')&&!name.endsWith('.md')
 if(name.startsWith(frozen+'/')||name===rep+'.json'||name===rep+'.csv'||name==='verify-175.mjs'||expansion){
  fileMap.set(name,src[name]);preserved++
 }
}
for(const row of items)for(const d of [row.data,row.stats,row.proof,...Object.values(row.art)])assert.equal(hash(fileMap.get(d.file)),d.sha256)
const assetDossier={countsByGroup:{remaster125:stats(records.slice(0,125)),samples5:stats(records.filter(r=>r.id[0]==='S')),new45:stats(records.filter(r=>r.id[0]==='N'))},
 summary,records}
const coreReport={sourceCommit:base,trackedChangesOutsideStage31:0,
 stage3Delivery:review,stage3ArchiveSha256:shaReview,stage3ArchiveBytes:zip.byteLength,archivedFiles:Object.keys(src).length,
 checkedSums:listed.size,matchingUnpackedFiles:Object.keys(src).length,sourceDeliverySumsSha256:hash(src['SHA256SUMS.txt']),
 archiveHashes,unchangedRemasterFiles:Object.keys(rm).length,verifiedPixelArchiveEntries:Object.keys(px).length,
 externalCodeFingerprints:{files:protection.engines,canonicalSha256:protection.engineDigest},
 v110:{commit:protection.stableCommit,verifiedFiles:protection.releaseFiles,canonicalSha256:protection.releaseSha256}}
const details={
 title:'口袋动物捕捉 V1.2.0 Stage3.1 · 原始候选只读快照',
 originalVersion:candidate.version,baselineCommit:base,sourceArchiveSha256:shaReview,originalCandidateUnchanged:true,integrated:false,proposalsMerged:0,
 unchangedFiles:preserved,counts:candidate.counts,labels:candidate.labels,adoptedBeforeStage31:expectedProposals,
 referenceChecks:counts,proofReplay:summary,art:art.summary,coreFiles:Object.keys(protection.engines).length,stableRuntimeFiles:protection.releaseFiles,
 indexes:[rep+'.json',rep+'.csv',frozen+'/manifest.json',frozen+'/SHA256SUMS.txt','verify-175.mjs'].map(file=>({file,sha256:listed.get(file)})),
 entries:items.map(r=>({displayOrder:r.displayOrder,id:r.id,animalId:r.animalId,levelId:r.levelId,name:r.name,fingerprint:r.fingerprint,
  v1:r.V1,v2:r.V2,label:r.label,data:r.data,proof:r.proof,stats:r.stats,art:r.art}))}
for(const [name,report] of Object.entries({'freeze':details,'art-175':art,'replay-175':assetDossier,'protection':coreReport}))fileMap.set('reports/'+name+'.json',encode(report))
const readme=`# 口袋动物捕捉 · Stage3.1 原始 175 关候选

本目录保留 Stage3 原始候选。当前只用于核对，不含 Stage3.1 建议、试玩入口或生产接入。前 125 关仍为已验收的 remaster-125-v2-final，5 个已验收新增样例和 45 个新增关卡沿用原包。第 139、143 关保留策划指定的「厚头龙」「肿头龙」展示名。名称查重不推断两者的物种分类。

## 文件用法

- reports/candidate-175.json 与 reports/candidate-175.csv 均为 Stage3 原文件。以 displayOrder 排序，数据、证明、统计和图像路径从本目录根开始解析。5 个新增样例保留内部序号 1–5。原 125 关子目录内的清单仍以其自身目录为根。
- reports/freeze.json 为本次核对索引，含每关完整指纹与文件摘要。SHA256SUMS.txt 列出本候选目录除自身外所有文件。使用 Node.js 24 运行 node verify-175.mjs 可离线逐文件校验及重放 175 关，无需安装依赖。
- reports/replay-175.json 按关记录本轮实际重放。reports/art-175.json 收录原图、矩阵、高清图和剪影校验。reports/protection.json 记录外部 Git 提交、V1.1.0 运行文件、源码及历史归档摘要，仅用于溯源，离线回放不需要访问原工作区。

## 本次核对

源包 ${review}，SHA-256 为 ${shaReview}。原包 1,676 个文件与交付目录完全一致，1,675 条摘要全部通过。原 125 关冻结子目录 888 个文件与原独立冻结 ZIP 逐字节相同。本目录按原路径保留 ${preserved.toLocaleString('en-US')} 个源文件。

1. 两份候选总表的 175 行逐项一致。1,135 条配置、证明、统计与图像路径及 SHA-256 全部可解析。原始展示顺序、七类各 25 关、四档标签均与原包一致。已验收的八处换位在原基线中保留，本次合并调整 0 处。
2. 本轮直接调用受保护协议、证明校验器和原引擎，175/175 关逐帧回放一致。五槽、无道具、无广告、无救援共 9,583 步、9,758 帧。峰值 5 槽，261 对绑定均在可见相邻列的第一、二排斜对角激活并合法双选，单空槽时双选被拦截。全部终局剩余 0 像素。
3. 解码 175 张原生 PNG，逐格与矩阵、六色调色板及关卡配置一致，共 ${art.summary.totalPixels.toLocaleString('en-US')} 个有效像素。原 125 关和 5 原样例共 130 份 512×512 原画与对应剪影 alpha 逐格相同。另 45 关按 Stage3 保留原生像素图、矩阵及 12 倍预览，不附虚构的图鉴原画。50 张放大预览逐格等同最近邻显示。
4. 复核全部历史统计、标签及归档条件。新增 50 关原始 A/B 轨迹共 400,000 局，按原日志检查关卡指纹、步数、胜局数、剩余像素和压力，并用原评分函数复算 V2。此次未重新执行策略模拟，原 125 关用冻结统计交叉核对，未将历史模拟当作本次对局或真人表现。
5. 20 个核心文件和 V1.1.0 的 320 个运行文件均符合受保护摘要。未更改引擎、生产工程、稳定包或原候选，不涉及真机、微信上传、提审及发布。
`
fileMap.set('README.md',bytes(readme))
const indexes=[...fileMap.keys()].sort().map(file=>hash(fileMap.get(file))+'  '+verifyPath(file))
fileMap.set('SHA256SUMS.txt',bytes(indexes.join('\n')+'\n'))
const result={sourceCommit:base,stage3ZipSha256:shaReview,preserved,files:fileMap.size,checkedSums:indexes.length,bytes:[...fileMap.values()].reduce((n,v)=>n+v.byteLength,0),
  sumsSha256:hash(fileMap.get('SHA256SUMS.txt')),freezeSha256:hash(fileMap.get('reports/freeze.json')),
  originalCandidateSha256:listed.get(rep+'.json'),proofReplay:summary,assetAudit:art.summary,counts}
console.log(result)
if(!auditOnly){
 if(!checkOnly){
  assert(!existsSync(dest)||readdirSync(dest).length===0,'Refuse to overwrite a snapshot')
  for(const [name,data] of fileMap){
   const path=join(dest,verifyPath(name))
   mkdirSync(dirname(path),{recursive:true})
   write(path,data,{flag:'wx'})
  }
 }
 assert.deepEqual(files(dest),[...fileMap.keys()].sort())
 for(const [file,raw] of fileMap)assert.equal(sha(join(dest,file)),hash(raw),file)
 const command=execFileSync(process.execPath,['verify-175.mjs'],{cwd:dest,encoding:'utf8'}).trim()
 assert.match(command,/Five-slot wins 175 steps 9583 paired picks 261/)
 console.log(command)
 const report=encode({...result,offlineVerification:command})
 if(checkOnly)assert.equal(hash(report),sha(join(here,'audit.json')))
 else write(join(here,'audit.json'),report,{flag:'wx'})
}
