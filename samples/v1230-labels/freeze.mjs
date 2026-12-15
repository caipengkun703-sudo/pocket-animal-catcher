// Build a separate, verified review copy with the eight planner-selected queues.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync,crc32,gunzipSync} from 'node:zlib';
import {readFileSync as read,writeFileSync as write, mkdirSync,existsSync,readdirSync,constants,copyFileSync} from 'node:fs';
import {canonical,fingerprint,context,replayPath} from '../../packages/analysis/index.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import {assertPublicationBonds,assertPresetQueue,adoptVisibleBonds} from '../../packages/visible-bonds/authoring.mjs';
import {canActivateDiagonal} from '../../packages/visible-bonds/index.mjs';
import {pixelStats,importAsDraft,playableLevel} from '../../packages/editor-model/index.js';
import {verifyProof} from '../../packages/operations/model.mjs';

const json=p=>JSON.parse(read(p,'utf8').replace(/^\uFEFF/,''));
const encode=o=>JSON.stringify(o,null,2)+'\n';
const hash=v=>createHash('sha256').update(v).digest('hex'),digest=p=>hash(read(p));
import {scoreV2} from '../../packages/difficulty-v2/score.mjs';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const version='remaster-125-v2-candidate';
const root=dirname(fileURLToPath(import.meta.url));
const audit=resolve(root,'audit')+'/';
const repo=resolve(root,'../..');
const previous=resolve(root,'../v1230')+'/';
const orig=previous+version+'/';
const dest=resolve(process.argv[2]||'D:/AnimalCatcher/v120-stage2.3-labels/'+version)+'/';
const sourceCommit='08c3841448e92e8ab40024db852ab08faff0641a';
assert(!existsSync(dest)||readdirSync(dest).length===0,'Use a separate empty destination');
assert(relative(previous,dest).startsWith('..')||!resolve(dest).startsWith(resolve(repo)),'Keep the approved source immutable');
const source=json(orig+'manifest.json'),changes=json(previous+'proposals/REPORT.json').records;
const selected=source.levels,history=json(previous+'review/dashboard.json'),byId=new Map(changes.map(r=>[r.id,r]));
const {frozen,engineDigest,engines}=json(previous+'audit/protection.json');
const queueIds=[10,16,34,40,52,60,84,93].map(n=>'R'+String(n).padStart(3,'0'));
assert.deepEqual([...byId.keys()],queueIds);
assert.equal(source.version,version);
assert.equal(source.counts.levels,125);
assert.equal(changes.length,8);
for(const [file,h] of Object.entries(engines))assert.equal(digest(resolve(repo,file)),h,file);
assert.equal(hash(canonical(engines)),engineDigest);
const sums=read(orig+'SHA256SUMS.txt','utf8').trim().split(/\r?\n/);
assert.equal(sums.length,881);
for(const row of sums){const [h,f]=row.split('  ');assert.equal(digest(orig+f),h,f)}
const verifiedGroups=[],sourceHashes={};
const files={},levels=[],replays=[];
const policies=['random','release-slots','remove-pixels','lookahead'];
// Stage2.3 used the same per-run seeds for the original and alternative queues.
function verifyGroup(id,fp,levelId,g) {
 const base=previous+'proposals/analysis/new/'+id+'-'+g.group;
 const info=json(base+'.json'),packed=read(base+'.json.gz'),log=JSON.parse(gunzipSync(packed));
 assert.equal(hash(packed),g.traceSha256);assert.equal(info.traceSha256,g.traceSha256);
 assert.equal(info.id,id);assert.equal(log.id,levelId);
 for(const j of [info,log]){
   assert.equal(j.group,g.group);assert.equal(j.seed,g.seed);assert.equal(j.fingerprint,fp);
 }
 assert.equal(info.scoreV2.value,g.scoreV2);assert.equal(scoreV2(info.evidence).value,g.scoreV2);
 assert.deepEqual(log.strategies,policies);assert.equal(log.traces.length,4);
 const checks=log.traces.map((rows,i)=>{
   assert.equal(rows.length,1000);
   const p=g.policies[i];assert.equal(p.strategy,policies[i]);
   const count={runs:0,wins:0,steps:0,remaining:0,pressure:0,pairs:0,activations:0,full:0,pairNeedsTwoSlots:0,noLegalMove:0};
   for(const t of rows) {
     assert.equal(t.path.length,t.steps);assert.equal(t.remaining===0,t.failure==='none');
     assert(t.activations>=t.pairs&&t.pressure<=5*t.steps);
     count.runs++;if(!t.remaining)count.wins++;else count[t.failure]++;
     for(const k of ['steps','remaining','pressure','pairs','activations'])count[k]+=t[k];
   }
   assert.deepEqual(count,p.totals);assert.deepEqual(count,info.policies[i].totals);
   return {strategy:p.strategy,totals:count,winRate:count.wins/count.runs};
 });
 verifiedGroups.push({id,group:g.group,seed:g.seed,traceSha256:g.traceSha256,fingerprint:fp,V2:g.scoreV2,policies:checks});
}
function measured(s,report,rev) {
 const {id,levelId,fingerprint:fp,groups}=s;
 assert.deepEqual(groups.map(g=>g.group),['A','B']);
 assert.notEqual(groups[0].seed,groups[1].seed);
 if(rev)for(const g of groups)verifyGroup(id,fp,levelId,g);
 const V2=(groups[0].scoreV2+groups[1].scoreV2)/2;
 assert.equal(report.V2,V2);assert.equal(report.V1,s.score);
 const wins=policies.map((k,i)=>{
  const p=s.policies[i],totals=p.totals;
  assert.equal(p.strategy,k);assert.equal(totals.runs,2000);
  for(const field of Object.keys(totals))assert.equal(totals[field],groups[0].policies[i].totals[field]+groups[1].policies[i].totals[field]);
  return totals.wins/20;
 });
 assert.deepEqual(wins,report.win);
 return {V1:s.score,V2,win:wins};
}
const csvCell=v=>'"'+String(v).replaceAll('"','""')+'"';
const csv=rows=>'\ufeff'+rows.map(values=>values.map(csvCell).join(',')).join('\r\n')+'\r\n';
const emit=(file,text)=>{write(dest+file,text);files[file]=digest(dest+file)};
const oldDraftOrders=selected.map(r=>r.internalOrder);
const tags={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
for(const part of ['art','levels','proofs','stats'])mkdirSync(dest+part,{recursive:true});

function identical(file,original,replacement) {
 const src=replacement||orig+file;
 const dst=dest+file;
 assert.equal(original.file,file);
 assert.equal(digest(orig+file),original.sha256);
 sourceHashes[file]=original.sha256;
 copyFileSync(src,dst,constants.COPYFILE_EXCL);
 files[file]=digest(dst);assert.equal(files[file],digest(src),file);
 return {file,sha256:files[file]};
}
// Source format: Stage2.1 native RGBA PNG, non-interlaced with filter 0.
function verifyRaster(path,level) {
 const png=read(path),{width,height,cells}=level.board;
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),width);
 assert.equal(png.readUInt32BE(20),height);
 assert.equal(png.subarray(24,29).toString('hex'),'0806000000');
 let offset=8,segments=[];
 while(offset<png.length){
   const end=offset+8+png.readUInt32BE(offset);
   assert.equal(crc32(png.subarray(offset+4,end)),png.readUInt32BE(end));
   if(png.toString('ascii',offset+4,offset+8)==='IDAT')segments.push(png.subarray(offset+8,end));
   offset=end+4;
 }
 const data=inflateSync(Buffer.concat(segments)),stride=4*width+1;
 assert.equal(data.length,stride*height);
 for(let y=0;y<height;y++){
   assert.equal(data[y*stride],0);
   for(let x=0;x<width;x++){
    const v=cells[y*width+x];
    assert.equal(data.readUInt32BE(y*stride+x*4+1),v<0?0:parseInt(level.palette[v].slice(1)+'ff',16));
   }
 }
}

function bondAudit(level,frames){
 const ctx=context(level),seen=new Set(),activations=[],selected=[];
 for(const {step,state,selected:balls,column} of frames){
   const pos=new Map(state.q.flatMap((q,column)=>q.map((ball,row)=>[ball.id,{column,row,ball}])));
   for(const [id,a] of pos){
     const mate=a.ball.bond;
     if(!mate||mate<id||seen.has(id))continue;
     const b=pos.get(mate);assert.equal(b.ball.bond,id);
     assert(canActivateDiagonal(a,b));assert.equal(Math.abs(a.column-b.column),1);
     assert.deepEqual([a.row,b.row].sort(),[0,1]);
     seen.add(id);activations.push({step,ids:[id,mate],positions:[[a.column,a.row],[b.column,b.row]]});
   }
   if(balls.length===2){
     const old=frames[step-1].state;
     const freeBefore=5-old.ss.length;assert(freeBefore>=2);
     const columns=ctx.rules.topPairColumns(old,column,5);
     assert.equal(columns.length,2);
     for(const c of columns)assert.equal(ctx.rules.topPairColumns({...old,ss:Array.from({length:4},()=>({c:0,n:1}))},c,5),null);
     selected.push({step,columns,ids:balls.map(b=>b.id),freeBefore});
   }
 }
 assert.equal(selected.length,activations.length);
 return {activations,selected};
}

for(const row of selected){
 const {id,name,animalId,levelId,displayOrder,category,internalOrder,levelVersion,originalFingerprint,stage21}=row;
 const item=history[displayOrder-1],change=byId.get(id);
 assert.equal(id,item.id);assert.equal(row.fingerprint,item.fingerprint);
 assert.equal(Boolean(change),item.suggested);assert.equal(row.stage21,item.prior);
 const alt=ext=>change&&previous+'proposals/data/'+id+ext;
 const data=identical(row.data.file,row.data,alt('.json'));
 const proof=identical(row.proof.file,row.proof,alt('.proof.json'));
 const stats=identical(row.stats.file,row.stats,alt('.stats.json'));
 const art=Object.fromEntries(Object.entries(row.art).map(([k,v])=>[k,identical(v.file,v)]));
 assert.deepEqual(art,row.art);
 const level=assertLevel(json(dest+data.file)),p=json(dest+proof.file),s=json(dest+stats.file),m=json(dest+art.matrix.file);
 const fp=await fingerprint(level);
 const expected=change?item.option:item;
 if(change){
   assert(!stage21);assert.equal(change.old.fingerprint,item.fingerprint);
   assert.equal(change.new.fingerprint,fp);assert.notEqual(fp,row.fingerprint);
   assert.deepEqual(change.new.seeds,change.old.seeds);
   assert.deepEqual(change.new.seeds,s.groups.map(g=>g.seed));
   const base=json(orig+data.file),{column,from,to,front,back}=change.change;
   const col=base.queue[column-1];
   const u=from-1,v=to-1;
   assert.equal(col[u].id,front.id);assert.equal(col[v].id,back.id);assert(!col[u].bond&&!col[v].bond);
   [col[u],col[v]]=[col[v],col[u]];
   assert.deepEqual(level,base,id+' changes beyond two approved positions');
 }
 assert.equal(fp,expected.fingerprint);
 assert.equal(level.id,levelId);assert.equal(level.order,internalOrder);
 assert.equal(s.fingerprint,fp);assert.equal(s.levelId,levelId);assert.equal(s.animalId,animalId);
 const scores=measured(s,expected,!!change);
 assert.equal(m.name,name);assert.deepEqual(m.palette,level.palette);
 const {width,height,cells}=level.board;
 assert.equal(m.rows.length,height);assert(m.rows.every(r=>r.length===width));
 assert.deepEqual([...m.rows.join('')].map(v=>v==='.'?-1:Number(v)),cells);
 verifyRaster(dest+art.pixel.file,level);
 const {colors,total,balanced,balls}=pixelStats(level);
 assert.equal(total,s.pixels);assert.equal(balls,s.balls);assert(balanced);
 assert.equal(new Set(level.palette).size,6);assert(colors.every(n=>n>0));
 assert.equal(level.queue.length,4);assert.equal(level.rules.slotCapacity,5);
 const queue=level.queue.flat();
 assert.equal(queue.length,balls);assert.equal(new Set(queue.map(b=>b.id)).size,balls);
 assert(queue.every(b=>b.n>=1&&b.n<=12));
 assert.deepEqual(colors,level.palette.map((_,i)=>queue.reduce((sum,b)=>sum+(b.c===i?b.n:0),0)));
 assertPublicationBonds(level);
 if(stage21){
   const locked=frozen.find(r=>r.id===id);
   assert.equal(locked.fingerprint,fp);
   assert.equal(locked.levelSha256,data.sha256);assert.equal(locked.proofSha256,proof.sha256);
   assert.equal(locked.files[art.pixel.file],art.pixel.sha256);
   assert.equal(locked.files[art.matrix.file],art.matrix.sha256);
 }
 assert.equal(p.fingerprint,fp);assert.equal(p.capacity,5);assert.equal(p.usesTools,false);
 assert.equal(p.ad,false);assert.equal(p.rescue,false);
 assert.equal(p.path.length,p.steps);
 assert(await verifyProof({level,proof:p}));
 const {frames}=replayPath(level,p.path),end=frames.at(-1);
 assert.equal(frames.length,p.steps+1);assert.equal(end.status,'win');assert.equal(end.remainingPixels,0);
 const peak=Math.max(...frames.map(f=>f.pressure.allocationOccupancy));
 assert.equal(p.peak,peak);assert(peak<=5);
 assert.deepEqual(JSON.parse(JSON.stringify(frames)),p.frames,id+' frame mismatch');
 const actual=bondAudit(level,frames);
 assert.deepEqual(actual,p.bonds,id+' bond mismatch');
 const draft=importAsDraft(level,oldDraftOrders,{id:'draft-review-'+id});
 assertPresetQueue(draft.level.queue);
 draft.level=adoptVisibleBonds(draft.level);
 const imported=playableLevel(draft);
 assert(!oldDraftOrders.includes(imported.order));oldDraftOrders.push(imported.order);
 assert.equal(draft.source.id,levelId);assert.equal(draft.source.order,internalOrder);
 for(const k of ['name','board','palette','queue','rules','generation'])assert.deepEqual(imported[k],adoptVisibleBonds(level)[k]);
 assert.deepEqual(replayPath(imported,p.path).frames,frames,id+' draft replay');
 const mapping={id,displayOrder,internalOrder,levelId,levelVersion,animalId,name,category,stage21,originalFingerprint,fingerprint:fp,
  preMergeFingerprint:row.fingerprint,selectedProposal:!!change,swap:change?.change??null,...scores};
 const checks={steps:p.steps,peak,frames:frames.length,activations:actual.activations.length,doublePicks:actual.selected.length,outcome:end.status,left:end.remainingPixels};
 levels.push({...mapping,data,stats,proof,art,artSourceKey:m.id,width,height,pixels:total,colors,balls,palette:level.palette,
   boardSha256:hash(canonical(level.board)),matrixRowsSha256:hash(JSON.stringify(m.rows)),paletteSha256:hash(JSON.stringify(level.palette)),...checks});
 replays.push({...mapping,levelSha256:data.sha256,proofSha256:proof.sha256,...checks,checkedFrames:true,editorModelVerified:true,bonds:actual,path:p.path,
   framesSha256:hash(JSON.stringify(frames)),checkedPixelRaster:true,capacities:colors,fiveSlotsNoTools:true});
}
assert.equal(levels.length,125);
assert.equal(levels.filter(r=>r.stage21).length,10);
for(const k of ['id','animalId','levelId','fingerprint','displayOrder'])assert.equal(new Set(levels.map(r=>r[k])).size,125);
const order=levels.map(r=>r.displayOrder);assert(order.every((i,k)=>i===k+1));

assert.equal(hash(canonical(sourceHashes)),source.assetMapSha256);
assert.deepEqual(levels.filter(r=>r.selectedProposal).map(r=>r.id),queueIds);
assert.deepEqual(levels.filter(r=>r.stage21).map(r=>r.id),selected.filter(r=>r.stage21).map(r=>r.id));
assert.equal(verifiedGroups.length,16);
const records=verifiedGroups.flatMap(g=>g.policies).reduce((sum,r)=>sum+r.totals.runs,0);
assert.equal(records,64000);
assert.equal(Object.keys(files).length,875);
assert.equal(Object.keys(files).filter(k=>sourceHashes[k]!==files[k]).length,24);
for(const [i,row] of levels.entries()) {
 for(const k of ['boardSha256','matrixRowsSha256','paletteSha256','width','height','pixels','balls','steps','activations','doublePicks'])assert.equal(row[k],selected[i][k]);
}
const checksums=hash(canonical(files));
const manifest={version,status:'review-only',sourceCommit,artworkSourceCommit:source.sourceCommit,acceptedArtworkDate:source.acceptedArtworkDate,
 previousManifestSha256:digest(orig+'manifest.json'),selectedProposals:queueIds,approvedForCandidate:true,productionBaseline:false,
 counts:{levels:levels.length,artwork:levels.length,stage21Locked:10,retained:117,adopted:8,copiedFiles:Object.keys(files).length},
 assetMapSha256:checksums,levels};
emit('manifest.json',encode(manifest));
emit('levels.csv',csv([['编号','展示关号','名称','分类','内部order','关卡ID','版本','动物ID','冻结样例','宽','高','有效像素','球数','关卡指纹','关卡文件SHA256','关卡文件','统计文件','逐色容量'],...levels.map(r=>[r.id,r.displayOrder,r.name,tags[r.category],r.internalOrder,r.levelId,r.levelVersion,r.animalId,r.stage21?'是':'否',r.width,r.height,r.pixels,r.balls,r.fingerprint,r.data.sha256,r.data.file,r.stats.file,r.colors.join(' / ')])]));
emit('identity.csv',csv([['展示关号','编号','名称','分类','分类ID','动物ID','关卡ID','内部order','第一代关卡指纹','重制关卡指纹','原画内部号','原画文件','剪影文件','高清图鉴文件','第一代备份内路径'],...levels.map(r=>[r.displayOrder,r.id,r.name,tags[r.category],r.category,r.animalId,r.levelId,r.internalOrder,r.originalFingerprint,r.fingerprint,r.artSourceKey,r.art.pixel.file,r.art.shadow.file,r.art.hd.file,'entries/'+r.id.slice(1)+'.json'])]));
emit('art-sha256.csv',csv([['编号','名称','动物ID','原生PNG','PNG SHA256','含调色板矩阵JSON','矩阵文件SHA256','纯rows SHA256','原生board SHA256','六色调色板 SHA256','六色','宽','高','有效像素','高清图鉴SHA256','剪影SHA256'],...levels.map(r=>[r.id,r.name,r.animalId,r.art.pixel.file,r.art.pixel.sha256,r.art.matrix.file,r.art.matrix.sha256,r.matrixRowsSha256,r.boardSha256,r.paletteSha256,r.palette.join(' '),r.width,r.height,r.pixels,r.art.hd.sha256,r.art.shadow.sha256])]));
emit('proofs.csv',csv([['编号','名称','关卡ID','关卡指纹','通关证明文件','证明SHA256','步数','最大占槽','绑定激活','双球操作','含开局稳定帧','剩余像素','结果','编辑器模型回读'],...levels.map(r=>[r.id,r.name,r.levelId,r.fingerprint,r.proof.file,r.proof.sha256,r.steps,r.peak,r.activations,r.doublePicks,r.frames,r.left,r.outcome,'一致'])]));
const total=k=>replays.reduce((n,row)=>n+row[k],0);

assert.equal(files['art-sha256.csv'],digest(orig+'art-sha256.csv'));
emit('scores.csv',csv([['编号','展示关','动物','关卡ID','已选换位','关卡指纹','V1','V2均值','随机%','释放优先%','消除优先%','三步前瞻%','合并前指纹','统计文件SHA256'],...levels.map(r=>[r.id,r.displayOrder,r.name,r.levelId,r.selectedProposal?'是':'否',r.fingerprint,r.V1,r.V2,...r.win,r.preMergeFingerprint,r.stats.sha256])]));
const result={stage:'V1.2.0 Stage2.3 · 难度标签候选合并',sourceCommit,engineDigest,engineFiles:Object.keys(engines).length,version,
 levels:levels.length,wins:replays.filter(r=>r.outcome==='win').length,steps:total('steps'),frames:total('frames'),activations:total('activations'),
 doublePicks:total('doublePicks'),maxDemand:Math.max(...levels.map(r=>r.peak)),finalPixels:total('left'),editorImports:replays.length,
 manifestSha256:files['manifest.json'],assetMapSha256:checksums,locked:levels.filter(r=>r.stage21).map(r=>r.id),selectedProposals:queueIds,
 historicalProposalTrials:records,newSimulations:0,artFiles:levels.length*4};
emit('README.md',[
 '# 口袋动物捕捉 · 125 关重制候选数据',
 '',
 '沿用 remaster-125-v2-candidate。策划确认将 Stage2.3 的八个换位建议用于重制候选，其他 117 关保持原配置。候选包不自动替换正式游戏，不包含后续新增关卡。',
 '',
 'levels 为 125 份关卡。art 为原生图、矩阵、高清图鉴与剪影。proofs 为逐步五槽通关证明。stats 为对应配置的历史原始测算，未经改写。文件使用展示关号，身份对应以 levelId、animalId 及本版指纹为准。',
 '',
 'manifest.json 逐项列出文件摘要和原版、合并前、合并后三代指纹。levels.csv 为关卡清单，identity.csv 为第一代与重制版身份映射，proofs.csv 为本次回放结果，art-sha256.csv 与前一版逐字节一致。scores.csv 按分组胜场重新合计，R083、R113 个别历史派生字段存在偏差，胜率请以 scores.csv 为准。V2 指两组原评分均值。',
 '',
 '8 关均只交换同列内的两颗非绑定球。复查 Stage2.3 的 16 份历史日志和 64,000 局结果，未新跑策略模拟。全部 125 关已在本次重新重放。文件包含通关答案和分析记录，不能直接作为玩家运行包。',
 '',
 'SHA256SUMS.txt 包含除清单自身外全部文件。按原始字节核验。矩阵 rows 和调色板哈希以紧凑 JSON 的 UTF-8 字节计算，关卡指纹使用现有 fingerprint，板面哈希使用项目 canonical 序列化。',''
].join('\n'));
const listing=Object.keys(files).sort().map(k=>files[k]+'  '+k).join('\n')+'\n';
write(dest+'SHA256SUMS.txt',listing);
for(const [file,h] of Object.entries(files))assert.equal(digest(dest+file),h);
mkdirSync(audit,{recursive:true});
write(audit+'replay.json',encode({...result,records:replays}));
write(audit+'adopted-logs.json',encode({historicalProposalTrials:records,newSimulations:0,groups:verifiedGroups}));
write(audit+'README.md',[
 '# 重制候选合并验证',
 '',
 '策划已确认八项同列换位用于重制候选。数据标识继续为 remaster-125-v2-candidate。旧 Stage2.3 未覆盖，未建正式基线。脚本接受新的空目标目录作为参数。',
 '',
 '## 原样保留',
 '',
 '对照 Stage2.3 提交 '+sourceCommit+' 的候选包，先核对全部 '+sums.length+' 条原始文件摘要。875 份素材、关卡、统计与证明中，仅更换 8 关各自的关卡、证明与统计，共 24 份。逐个核对 125 关的矩阵、原生 PNG 全部 RGBA 像素、六色调色板、高清图鉴及剪影。美术索引与旧版字节一致，10 个 Stage2.1 锁定样例的关卡与证明同旧档一致。复核 '+result.engineFiles+' 份共享引擎文件，摘要 '+engineDigest+'。',
 '',
 '## 合并与回放',
 '',
 '125 关全部执行协议、四列、六色容量、绑定首次激活与双槽校验。五槽无道具证明重放 '+result.wins+'/125 通过，合计 '+result.steps+' 步，逐帧核对 '+result.frames+' 帧。实际绑定激活 '+result.activations+' 次，实际双选 '+result.doublePicks+' 次，最高占用 '+result.maxDemand+' 槽，剩余 '+result.finalPixels+' 像素。编辑器草稿回读及回放 '+result.editorImports+' 关。详见 [逐关结果](replay.json)。',
 '',
 '| 关号 | 动物 | 同列换位顺序 | V2 合并前 | V2 本候选 | 证明步数 |',
 '|---|---|---|---:|---:|---:|',
 ...levels.filter(r=>r.selectedProposal).map(r=>'| '+r.id+' | '+r.name+' | 第 '+r.swap.column+' 列第 '+r.swap.from+' ↔ '+r.swap.to+' 颗 | '+byId.get(r.id).old.V2+' | '+r.V2+' | '+r.steps+' |'),
 '',
 '每关从前一候选复现上述两球交换，逐字段与选用文件比较，验证没有其他改动。按最终关卡指纹匹配原有策略结果。8 关各 4 策略、2 组不同种子、每策略每组 1,000 局，复读 16 份历史压缩日志，核对 SHA-256、分组、种子、四策略逐局统计、V2 证据复算。合计复用 Stage2.3 的 64,000 局，本次新增策略模拟 0 局。策略结果不代表真人通关率。详见 [历史核验](adopted-logs.json)。',
 '',
 '本版 manifest.json SHA-256 为 '+result.manifestSha256+'。仅用于重制候选，不发布。',''
].join('\n'));
console.log(result);
