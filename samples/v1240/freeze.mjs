// Only read prior releases. Verify everything in memory before creating a new baseline.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,readdirSync} from 'node:fs'
import {dirname,resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {inflateSync,crc32,gunzipSync} from 'node:zlib'
import {unzipSync,zipSync} from 'fflate'
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs'
import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs'
import {canActivateDiagonal} from '../../packages/visible-bonds/index.mjs'
import {canonical,context,fingerprint,replayPath} from '../../packages/analysis/index.mjs'
import {verifyProof} from '../../packages/operations/model.mjs'
import {pixelStats} from '../../packages/editor-model/index.js'
import {scoreV2} from '../../packages/difficulty-v2/score.mjs'
import {badgeForEntry} from '../../game/level-badges.mjs'
import {readOfficialEntries} from '../../scripts/v0300/stage2-content.mjs'
const here=dirname(fileURLToPath(import.meta.url)),repo=resolve(here,'../..')
const argv=process.argv.filter(a=>a!=='--check-only')
const input=resolve(argv[2]||'D:/AnimalCatcher')
const version='remaster-125-v2-final',previous='remaster-125-v2-candidate'
const folder=resolve(argv[3]||join(input,'v120-stage3-review',version))
const zipPath=resolve(argv[4]||join(input,version+'.zip'))
const sourceCommit='f2d8c8100a91e2bdae9256262581ec3a3311c74c'
const candidateCommit='08c3841448e92e8ab40024db852ab08faff0641a'
const selected=['R010','R016','R034','R040','R052','R060','R084','R093']
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',maxBuffer:16*1024*1024}).trim()
const bytes=s=>Buffer.from(s,'utf8'),hash=data=>createHash('sha256').update(data).digest('hex')
const sha=path=>hash(read(path)),digest=obj=>hash(canonical(obj))
const parse=raw=>JSON.parse(Buffer.from(raw).toString('utf8').replace(/^\uFEFF/,''))
const json=path=>parse(read(path)),encode=o=>bytes(JSON.stringify(o,null,2)+'\n')
const fromRepo=path=>resolve(repo,path)
function sums(raw){
 const m=new Map()
 for(const line of Buffer.from(raw).toString('utf8').trimEnd().split(/\r?\n/)){
  const [,sha,name]=/^([0-9a-f]{64})  (.+)$/.exec(line)
  assert(!m.has(name)&&!/[\\:]/.test(name)&&!name.includes('../')&&!name.startsWith('/'))
  m.set(name,sha)
 }
 return m
}
function archive(name,expected){
 const path=join(input,name)
 const actual=sha(path)
 assert.equal(actual,expected,name)
 assert.equal(read(path+'.sha256','utf8').trim().split(/\s+/)[0],expected,name)
 return actual
}
assert.equal(git('rev-parse',sourceCommit+'^{commit}'),sourceCommit)
assert.equal(git('diff','--name-only',sourceCommit,'--','.',':(exclude)samples/**'),'')
assert.equal(git('diff','--name-only',sourceCommit,'--',...['v120','v1210','v1220','v1230','v1230-labels'].map(k=>'samples/'+k)),'')
const phase='pocket-animal-catcher-v1.2.0-stage2.3-labels.zip'
const priorZips={
 [phase]: '57faf036ccd358dea3e0ebd14ac053d40b50cd3c5f4071debca06f085e8e0f78',
 'remaster-125-v2-candidate-labels.zip':'090bce69df77ddb52c49553824e3c88a96c31d19e16d371a7e75e301f7ecd6bf',
 'pocket-animal-catcher-v1.2.0-stage2.3-review.zip':'037c973a0d3616c234b83f44b542846010b7724917f7b69a59fdc67f23bb3c88',
 'pocket-animal-catcher-v1.2.0-stage2.2-remaster-125.zip':'977c3842668c4792f0ad17640af29fe47151e6881355a5ef313701d22dc5c56e',
 'pocket-animal-catcher-v1.2.0-stage2.1-remaster-samples.zip':'bcb076368a66add3f3a5bc63d79099e4064a5e3cc767863e70182b011cbae51e',
 'pocket-animal-catcher-v1.2.0-stage2-samples.zip':'956c5e092ea20f00652aa53404c4898b2aa7922061770ac22cb0c631aa47c15b',
 'pocket-animal-catcher-v1.1.0-release.zip':'4141ddbdde2f51833696c0c1d4bff396b99eb7722354060ac0f18390d409efaf'
}
for(const [name,expected] of Object.entries(priorZips))archive(name,expected)
const tag=git('rev-parse','v1.1.0^{commit}')
assert.equal(tag,'62bc7a249acd309f53a739cc5adc490fd402ef33')
const inputFiles=unzipSync(read(join(input,phase)))
const outer=sums(inputFiles['SHA256SUMS.txt']),within=name=>inputFiles[previous+'/'+name]
assert.equal(Object.keys(inputFiles).length,outer.size+1)
for(const [name,raw] of Object.entries(inputFiles)){
 if(name!=='SHA256SUMS.txt')assert.equal(hash(raw),outer.get(name),name)
 assert.equal(sha(join(input,'v120-stage2.3-labels',name)),hash(raw),name)
}
const csvBaseline=inputFiles['125关难度标签.csv']
assert.equal(hash(csvBaseline),sha(fromRepo('samples/v1230-labels/125关难度标签.csv')))
const badgeLines=Buffer.from(csvBaseline).toString('utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).slice(1).map(s=>s.split(','))
assert.equal(badgeLines.length,125)
const rawFiles=sums(within('SHA256SUMS.txt'))
assert.equal(rawFiles.size,882)
for(const [path,sha] of rawFiles)assert.equal(hash(within(path)),sha,path)
const source=parse(within('manifest.json')),sourceManifestSha256=hash(within('manifest.json'))
assert.equal(sourceManifestSha256,'e3319431705de6fc71ce913f1359f0684663447a5064c1e33530b2a5d25b4165')
assert.equal(source.sourceCommit,candidateCommit)
assert.equal(source.version,previous)
assert.deepEqual(source.selectedProposals,selected)
assert.equal(source.levels.length,125)
const prev=fromRepo('samples/v1230'),prior=json(join(prev,previous,'manifest.json'))
assert.equal(sha(join(prev,previous,'manifest.json')),source.previousManifestSha256)
const {engines,engineDigest,catalog,protectedRuntime}=json(join(prev,'audit/protection.json'))
assert.equal(digest(engines),engineDigest)
assert.equal(Object.keys(engines).length,20)
for(const [path,hex] of Object.entries(engines))assert.equal(sha(fromRepo(path)),hex,path)
const release=join(input,'v110-release'),runtime=json(join(release,'reports/release-sha256.json'))
assert.equal(digest(runtime),protectedRuntime.filesDigestCanonicalJSON)
assert.equal(Object.keys(runtime).length,320)
for(const [path,sha256] of Object.entries(runtime))assert.equal(sha(join(release,'wechat-upload',path)),sha256,path)
const official=await readOfficialEntries()
assert.equal(official.length,125)
const output={},artFiles={},records=[],levels=[],queues=[],policyChecks=[]
const countByLabel={轻松:0,普通:0,困难:0,挑战:0}
const policies=['random','release-slots','remove-pixels','lookahead']
function checkScores(row,stats) {
 const id=row.id,base=fromRepo(row.selectedProposal?'samples/v1230/proposals/analysis/new/'+id:row.stage21?'samples/v1210/analysis/new/'+stats.historicalSampleId:'samples/v1220/analysis/new/'+id)
 assert.equal(stats.score,row.V1)
 assert.equal(stats.scoring.value,row.V1)
 assert.deepEqual(stats.groups.map(g=>g.group),['A','B'])
 assert.notEqual(stats.groups[0].seed,stats.groups[1].seed)
 const wins=[0,0,0,0]
 for(const g of stats.groups){
  const path=base+'-'+g.group,info=json(path+'.json'),raw=read(path+'.json.gz'),logs=parse(gunzipSync(raw))
  assert.equal(hash(raw),g.traceSha256)
  assert.equal(info.traceSha256,g.traceSha256)
  assert.equal(logs.id,row.levelId)
  for(const doc of [info,logs]){
   assert.equal(doc.fingerprint,row.fingerprint)
   assert.equal(doc.group,g.group)
   assert.equal(doc.seed,g.seed)
  }
  assert.equal(info.scoreV2.value,g.scoreV2)
  assert.equal(scoreV2(info.evidence).value,g.scoreV2)
  assert.deepEqual(logs.strategies,policies)
  const countByStrategy=g.policies.map(({strategy,totals},i)=>{
   assert.equal(strategy,policies[i])
   const ts=logs.traces[i];assert.equal(ts.length,1000)
   const counters=Object.fromEntries(Object.keys(totals).map(k=>[k,0]))
   for(const t of ts){
    assert.equal(t.path.length,t.steps)
    assert.equal(t.remaining===0,t.failure==='none')
    counters.runs++;if(t.remaining===0)counters.wins++;else counters[t.failure]++
    for(const key of ['steps','pairs','activations','remaining','pressure'])if(key in counters)counters[key]+=t[key]
   }
   assert.deepEqual(counters,totals)
   assert.deepEqual(info.policies[i].totals,totals)
   wins[i]+=counters.wins
   return counters.wins
  })
  policyChecks.push({id,group:g.group,seed:g.seed,fingerprint:row.fingerprint,sha256:g.traceSha256,recomputedV2:g.scoreV2,wins:countByStrategy})
 }
 assert.deepEqual(wins.map(n=>n/20),row.win)
 assert.equal((stats.groups[0].scoreV2+stats.groups[1].scoreV2)/2,row.V2)
}

function checkPixels(raw,board,palette){
 const data=Buffer.from(raw)
 assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 assert.equal(data.subarray(24,29).toString('hex'),'0806000000')
 assert.equal(data.readUInt32BE(16),board.width)
 assert.equal(data.readUInt32BE(20),board.height)
 const chunks=[]
 for(let pos=8;pos<data.length;){
  const end=pos+8+data.readUInt32BE(pos)
  assert.equal(crc32(data.subarray(pos+4,end)),data.readUInt32BE(end))
  if(data.toString('ascii',pos+4,pos+8)==='IDAT')chunks.push(data.subarray(pos+8,end))
  pos=end+4
 }
 const pixels=inflateSync(Buffer.concat(chunks)),stride=4*board.width+1
 assert.equal(pixels.length,stride*board.height)
 for(let y=0;y<board.height;y++){
  assert.equal(pixels[y*stride],0)
  for(let x=0;x<board.width;x++){
   const index=board.cells[y*board.width+x]
   assert.equal(pixels.readUInt32BE(y*stride+1+4*x),index<0?0:parseInt(palette[index].slice(1)+'ff',16))
  }
 }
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
 assert.equal(row.frames,frames.length)
 assert.equal(row.activations,activated.size)
 assert.equal(row.doublePicks,chosen.size)
 assert.equal(chosen.size,activated.size)
 return {id:row.id,steps:p.steps,peak,frames:frames.length,frameSequenceSha256:hash(JSON.stringify(frames)),
   activations:activated.size,doublePicks:chosen.size,remaining:frames.at(-1).remainingPixels,result:frames.at(-1).status}
}
const categories={domestic:'家养动物',forest:'森林动物',grassland:'草原动物',ocean:'海洋动物',zoo:'动物园动物'}
for(const [i,row] of source.levels.entries()){
 const {id,animalId,name,levelId,displayOrder,internalOrder,art,selectedProposal,category}=row
 const before=prior.levels[i],stable=official[i],baseline=catalog[i]
 assert.equal(id,'R'+String(i+1).padStart(3,'0'));assert.equal(displayOrder,i+1)
 assert.equal(selectedProposal,selected.includes(id))
 for(const key of ['name','animalId','levelId','category','displayOrder','internalOrder','stage21','originalFingerprint','art','palette','boardSha256','matrixRowsSha256','paletteSha256'])assert.deepEqual(row[key],before[key],id+' '+key)
 assert.deepEqual([levelId,name,animalId,category,row.originalFingerprint],[baseline.id,baseline.name,baseline.animalId,baseline.category,baseline.fingerprint])
 assert.deepEqual([levelId,animalId,displayOrder,row.originalFingerprint],[stable.levelId,stable.animalId,stable.sortOrder,stable.proof.fingerprint])
 assert.equal(art.hd.sha256,baseline.art.collection.sourceSHA256)
 assert.equal(art.shadow.sha256,baseline.art.silhouette.sourceSHA256)
 const src=selectedProposal?join(prev,'proposals/data'):join(prev,previous)
 for(const [what,file] of [['levels',row.data],['proofs',row.proof],['stats',row.stats], ...Object.values(art).map(f=>['art',f])]){
  const raw=within(file.file)
  assert.equal(hash(raw),file.sha256)
  const path=what==='art'?join(prev,previous,file.file):join(src,selectedProposal?file.file.split('/').at(-1):file.file)
  assert.equal(sha(path),file.sha256)
  assert(!output[file.file])
  output[file.file]=raw
  artFiles[file.file]=file.sha256
 }
 const level=assertLevel(parse(output[row.data.file])),p=parse(output[row.proof.file]),s=parse(output[row.stats.file]),matrix=parse(output[art.matrix.file])
 const fp=await fingerprint(level)
 assert.equal(fp,row.fingerprint)
 assert.equal(p.fingerprint,fp);assert.equal(s.fingerprint,fp)
 assert.equal(level.id,levelId);assert.equal(level.order,internalOrder)
 assert.equal(s.animalId,animalId);assert.equal(s.levelId,levelId)
 assert.equal(before.fingerprint,row.preMergeFingerprint)
 if(selectedProposal){
  assert(!row.stage21)
  const l=json(join(prev,previous,row.data.file)),{column,from,to,front,back}=row.swap,col=l.queue[column-1]
  assert.equal(col[from-1].id,front.id);assert.equal(col[to-1].id,back.id)
  assert(!col[from-1].bond&&!col[to-1].bond)
  ;[col[from-1],col[to-1]]=[col[to-1],col[from-1]]
  assert.deepEqual(level,l)
 }else assert.equal(fp,row.preMergeFingerprint)
 assert.equal(matrix.name,name)
 assert.deepEqual(level.palette,matrix.palette);assert.deepEqual(level.palette,row.palette)
 assert.equal(new Set(level.palette).size,6)
 assert.equal(digest(level.board),row.boardSha256)
 assert.equal(hash(JSON.stringify(matrix.rows)),row.matrixRowsSha256)
 assert.equal(hash(JSON.stringify(level.palette)),row.paletteSha256)
 assert.equal(level.board.width,row.width);assert.equal(level.board.height,row.height)
 assert.equal(matrix.rows.length,row.height)
 assert(matrix.rows.every(r=>r.length===row.width&&/^[.0-5]+$/.test(r)))
 assert.deepEqual([...matrix.rows.join('')].map(v=>v==='.'?-1:Number(v)),level.board.cells)
 checkPixels(output[art.pixel.file],level.board,level.palette)
 const {colors,balanced,total,balls}=pixelStats(level),q=level.queue.flat()
 assert(balanced&&colors.every(v=>v>0));assert.equal(total,row.pixels);assert.equal(balls,row.balls)
 assert.deepEqual(colors,row.colors)
 assert.deepEqual(colors,level.palette.map((_,c)=>q.filter(b=>b.c===c).reduce((n,b)=>n+b.n,0)))
 assert.equal(new Set(q.map(b=>b.id)).size,balls)
 assert(q.every(b=>b.n>=1&&b.n<=12))
 assert.equal(level.queue.length,4);assert.equal(level.rules.slotCapacity,5)
 assert.equal(level.rules.queueColumns,4);assert.equal(level.rules.visibleRows,3)
 assertPublicationBonds(level)
 const paired=q.filter(b=>b.bond!=null)
 const bindings={policy:level.rules.bondPolicy??null,milestones:level.rules.bondMilestones,
  pairs:paired.filter(b=>b.id<b.bond).map(b=>[b.id,b.bond]).sort((x,y)=>x[0]-y[0])}
 assert.equal(paired.length,bindings.pairs.length*2)
 assert.equal(bindings.pairs.length,row.activations)
 assert.equal(bindings.milestones.length,0)
 const queueSha256=digest(level.queue),bindingsSha256=digest(bindings)
 queues.push({id,levelId,queueSha256,bindingsSha256,columnLengths:level.queue.map(col=>col.length),bindings})
 assert.equal(p.capacity,5);assert.equal(p.usesTools,false)
 assert.equal(p.ad,false);assert.equal(p.rescue,false)
 assert.equal(p.path.length,p.steps)
 assert(await verifyProof({level,proof:p}))
 records.push(replay(row,level,p))
 checkScores(row,s)
 const {rank,label,ink,fill,edge}=badgeForEntry(row)
 const tier=row.V2<=20?'轻松':row.V2<=30?'普通':row.V2<=40?'困难':'挑战'
 assert.equal(label,tier)
 assert.equal(rank,['轻松','普通','困难','挑战'].indexOf(tier)+1)
 const priorV2=json(join(prev,previous,before.stats.file)).groups.reduce((n,g)=>n+g.scoreV2,0)/2
 assert.deepEqual(badgeLines[i],[String(i+1),name,categories[category],levelId,String(priorV2),String(row.V2),label,selectedProposal?'是':'否',fp])
 countByLabel[label]++
 levels.push({...row,label,rank,badge:{ink,fill,edge},queueSha256,bindingsSha256})
 if((i+1)%25===0)console.log(i+1,'verified')
}
assert.equal(digest(artFiles),source.assetMapSha256)
assert.equal(Object.keys(artFiles).length,875)
assert.equal(policyChecks.length,250)
assert.deepEqual(Object.values(countByLabel),[20,31,49,25])
for(const key of ['id','levelId','animalId','displayOrder','fingerprint'])assert.equal(new Set(levels.map(r=>r[key])).size,125)
for(const cat of Object.keys(categories))assert.equal(levels.filter(r=>r.category===cat).length,25)
assert.equal(levels.filter(r=>r.stage21).length,10)
const sum=field=>records.reduce((n,r)=>n+r[field],0)
const summary={levels:records.length,steps:sum('steps'),frames:sum('frames'),peak:Math.max(...records.map(r=>r.peak)),activations:sum('activations'),doublePicks:sum('doublePicks'),remaining:sum('remaining'),archivedPolicyGames:policyChecks.length*4000,newPolicyGames:0}
console.log(summary)

assert.deepEqual(summary,{levels:125,steps:6236,frames:6361,peak:5,activations:166,doublePicks:166,remaining:0,archivedPolicyGames:1000000,newPolicyGames:0})
const manifest={version,status:'frozen',date:'2026-12-15',sourceCommit,sourcePackage:phase,sourcePackageSha256:priorZips[phase],
 sourceManifestSha256,artworkSourceCommit:source.artworkSourceCommit,acceptedArtworkDate:source.acceptedArtworkDate,
 selectedProposals:selected,artworkApproved:true,difficultyApproved:true,productionIntegrated:false,
 counts:source.counts,countByLabel,policies,winUnit:'percent',assetMapSha256:source.assetMapSha256,levels}
output['manifest.json']=encode(manifest)
for(const k of ['identity.csv','proofs.csv','art-sha256.csv','levels.csv','scores.csv'])output[k]=within(k)
output['125关难度标签.csv']=csvBaseline
output['queue-bindings.json']=encode(queues)
output['replay.json']=encode({summary,records})
output['historical-score-audit.json']=encode({policies,source:'Stage2.1 / Stage2.2 / Stage2.3',historicalGames:summary.archivedPolicyGames,newGames:0,groups:policyChecks})
output['protection.json']=encode({sourceCommit,stableTag:'v1.1.0',stableCommit:tag,priorZips,engineDigest,engines,releaseFiles:Object.keys(runtime).length,
 releaseSha256:protectedRuntime.filesDigestCanonicalJSON,sourceManifestSha256,sourcePackageEntries:outer.size,sourceDataEntries:rawFiles.size})
output['README.md']=bytes(`# 口袋动物捕捉 V1.2.0 Stage2.4 · 125 关正式重制数据基线

策划已确认全部美术、8 处队列换位、评分和四档标签。冻结范围为第 1 至 125 关。此包仅供数据归档与后续集成，未替换 V1.1.0 正式工程或存档，无微信上传操作。后续变更须经策划确认。

- 依据 ${phase}。实际基线提交 ${sourceCommit}，内层清单 SHA-256 为 ${sourceManifestSha256}。
- 已逐文件核对外层 ${outer.size} 项及内层 ${rawFiles.size} 项摘要。875 份原始数据文件按字节原样保留，每关包含六色透明像素图、矩阵、高清原画、剪影、配置、证明及统计。逐像素解码与矩阵相符，图鉴与剪影对照 V1.1.0 身份及原资源指纹。每分类 25 关。十个 Stage2.1 样例保持原样。
- 已验证 ${selected.join('、')} 采用策划确认的队列。逐关按已验收换位对原关卡复算，除对应单列两颗未绑定球互换外其余数据完全相同。其余 117 关无换位。
- 轻松 20 关、普通 31 关、困难 49 关、挑战 25 关。V2 分档上限依次为 20、30、40、无上限。
- 本轮独立调用原有协议、引擎与证明校验器，125 关均以五槽无道具、无救援、无广告通关。6,236 步、6,361 帧均与已验收证明逐帧一致。占槽峰值 5，166 对相邻列斜向绑定全部各激活并双选一次，余像素均为 0。模拟单空槽时双选被拒绝。
- 难度数据引用已验收配置的历史模拟，当前未重新跑策略局。125 关共 250 组历史轨迹，经逐组指纹核对、逐局胜负及汇总校验、重算 V2 后与已验收显示分数一致。合计 1,000,000 局，含 8 关换位版本的 64,000 局。这些数值不代表真人表现，不计入 Stage3 新增关卡本轮模拟。
- 与 V1.1.0 标签、320 个正式运行文件、20 个共享引擎文件与 7 个历史交付包的固有摘要核对一致。详见 protection.json。

## 索引

manifest.json 按 displayOrder 列出身份、等级、难度、资源路径和 SHA-256。internalOrder 为内部顺序，保留差异。win 为策略通关百分比，顺序见 policies。queue-bindings.json 列出逐列长度、绑定关系和规范 JSON 摘要，完整队列在 levels 内。replay.json 记录逐关回放，proofs 内有完整路径与状态。historical-score-audit.json 记录复核的原始轨迹指纹与胜局数。六份 CSV 可直接查阅。SHA256SUMS.txt 对除自身外的每个文件按原始字节计摘要，文件相对当前目录。
`)
const entries=Object.keys(output).sort()
output['SHA256SUMS.txt']=bytes(entries.map(path=>hash(output[path])+'  '+path).join('\n')+'\n')
const packed=zipSync(output,{level:5,mtime:new Date('2026-12-15T00:00:00Z')})
const unpacked=unzipSync(packed)
assert.deepEqual(Object.keys(unpacked).sort(),Object.keys(output).sort())
for(const path of Object.keys(output))assert.equal(hash(unpacked[path]),hash(output[path]))
const results={version,checksummed:entries.length,manifest:hash(output['manifest.json']),sha256sums:hash(output['SHA256SUMS.txt']),zipSha256:hash(packed),zipBytes:packed.byteLength,assetMapSha256:source.assetMapSha256,countByLabel,engineDigest}
console.log(results)
if(!process.argv.includes('--check-only')){
 assert(!existsSync(zipPath)&&!existsSync(zipPath+'.sha256'))
 assert(folder.endsWith(version)&&(!existsSync(folder)||readdirSync(folder).length===0))
 for(const [file,content] of Object.entries(output)){
  const path=join(folder,file)
  mkdirSync(dirname(path),{recursive:true})
  write(path,content,{flag:'wx'})
  assert.equal(sha(path),hash(content))
 }
 mkdirSync(dirname(zipPath),{recursive:true})
 write(zipPath,packed,{flag:'wx'})
 assert.equal(sha(zipPath),hash(packed))
 write(zipPath+'.sha256',hash(packed)+'  '+zipPath.split(/[\\/]/).pop()+'\n',{flag:'wx'})
}
