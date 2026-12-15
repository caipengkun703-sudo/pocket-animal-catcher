// Prepare an immutable review copy of the Stage2.2 remasters, no proposed queues.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync,crc32} from 'node:zlib';
import {readFileSync as read,writeFileSync as write, mkdirSync,existsSync,constants,copyFileSync} from 'node:fs';
import {canonical,fingerprint,context,replayPath} from '../../../packages/analysis/index.mjs';
import {assertLevel} from '../../../packages/visible-bonds/protocol.mjs';
import {assertPublicationBonds,assertPresetQueue,adoptVisibleBonds} from '../../../packages/visible-bonds/authoring.mjs';
import {canActivateDiagonal} from '../../../packages/visible-bonds/index.mjs';
import {pixelStats,importAsDraft,playableLevel} from '../../../packages/editor-model/index.js';
import {verifyProof} from '../../../packages/operations/model.mjs';

const json=p=>JSON.parse(read(p,'utf8').replace(/^\uFEFF/,''));
const encode=o=>JSON.stringify(o,null,2)+'\n';
const hash=v=>createHash('sha256').update(v).digest('hex'),digest=p=>hash(read(p));
const review='samples/v1230/',at='samples/v1220/',audit=review+'audit/',version='remaster-125-v2-candidate',dest=review+version+'/';
const {stage22,selected,catalog,frozen,engineDigest}=json(audit+'protection.json');
const accepted=json(at+'analysis/REPORT.json').records;
const history=json(at+'audit/identity.json');
const files={},levels=[],replays=[];
const csvCell=v=>'"'+String(v).replaceAll('"','""')+'"';
const csv=rows=>'\ufeff'+rows.map(values=>values.map(csvCell).join(',')).join('\r\n')+'\r\n';
const emit=(file,text)=>{write(dest+file,text);files[file]=digest(dest+file)};
const oldDraftOrders=selected.map(r=>r.internalOrder);
const tags={domestic:'家养',forest:'森林',grassland:'草原',ocean:'海洋',zoo:'动物园'};
for(const part of ['art','levels','proofs','stats'])mkdirSync(dest+part,{recursive:true});

function identical(file,source) {
 const dst=dest+file;
 if(!existsSync(dst))copyFileSync(at+source,dst,constants.COPYFILE_EXCL);
 files[file]=digest(dst);
 assert.equal(files[file],digest(at+source),file+' changed');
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

for (const row of selected){
 const {sample:id,name,animalId,levelId,order:displayOrder,category,internalOrder,version:levelVersion,originalFingerprint,frozen:stage21}=row;
 const idx=displayOrder-1,prior=catalog[idx],prev=history[idx].new,statsRef=accepted[idx].new;
 assert.equal(prior.id,levelId);assert.equal(prior.animalId,animalId);
 assert.equal(accepted[idx].id,id);
 const data=identical('levels/'+id+'.json','data/new/'+id+'.json');
 const proof=identical('proofs/'+id+'.proof.json','data/new/'+id+'.proof.json');
 const stats=identical('stats/'+id+'.stats.json','data/new/'+id+'.stats.json');
 const art=Object.fromEntries(Object.entries({pixel:'.png',matrix:'.json',hd:'-hd.png',shadow:'-shadow.png'}).map(([key,ext])=>{
   const path='art/'+id+ext;
   return [key,identical(path,path)];
 }));
 assert.equal(data.sha256,prev.levelSHA256);assert.equal(proof.sha256,prev.proofSHA256);
 assert.equal(art.hd.sha256,prior.art.collection.sourceSHA256);assert.equal(art.shadow.sha256,prior.art.silhouette.sourceSHA256);
 const level=assertLevel(json(dest+data.file)),p=json(dest+proof.file),s=json(dest+stats.file),m=json(dest+art.matrix.file);
 const fp=await fingerprint(level);
 assert.equal(fp,statsRef.fingerprint);assert.equal(fp,prev.fingerprint);
 assert.equal(level.id,levelId);assert.equal(level.order,internalOrder);
 assert.equal(level.name,json(at+'data/old/'+id+'.json').name);
 assert.equal(s.fingerprint,fp);assert.equal(s.levelId,levelId);assert.equal(s.animalId,animalId);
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
 const mapping={id,displayOrder,internalOrder,levelId,levelVersion,animalId,name,category,stage21,originalFingerprint,fingerprint:fp};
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
const checksums=hash(canonical(files));
emit('manifest.json',encode({version,status:'review-only',sourceCommit:stage22.commit,acceptedArtworkDate:'2026-12-15',difficultyApproved:false,counts:{levels:levels.length,artwork:levels.length,stage21Locked:10,copiedFiles:Object.keys(files).length},assetMapSha256:checksums,levels}));
emit('levels.csv',csv([['编号','展示关号','名称','分类','内部order','关卡ID','版本','动物ID','冻结样例','宽','高','有效像素','球数','关卡指纹','关卡文件SHA256','关卡文件','统计文件','逐色容量'],...levels.map(r=>[r.id,r.displayOrder,r.name,tags[r.category],r.internalOrder,r.levelId,r.levelVersion,r.animalId,r.stage21?'是':'否',r.width,r.height,r.pixels,r.balls,r.fingerprint,r.data.sha256,r.data.file,r.stats.file,r.colors.join(' / ')])]));
emit('identity.csv',csv([['展示关号','编号','名称','分类','分类ID','动物ID','关卡ID','内部order','第一代关卡指纹','重制关卡指纹','原画内部号','原画文件','剪影文件','高清图鉴文件','第一代备份内路径'],...levels.map(r=>[r.displayOrder,r.id,r.name,tags[r.category],r.category,r.animalId,r.levelId,r.internalOrder,r.originalFingerprint,r.fingerprint,r.artSourceKey,r.art.pixel.file,r.art.shadow.file,r.art.hd.file,'entries/'+r.id.slice(1)+'.json'])]));
emit('art-sha256.csv',csv([['编号','名称','动物ID','原生PNG','PNG SHA256','含调色板矩阵JSON','矩阵文件SHA256','纯rows SHA256','原生board SHA256','六色调色板 SHA256','六色','宽','高','有效像素','高清图鉴SHA256','剪影SHA256'],...levels.map(r=>[r.id,r.name,r.animalId,r.art.pixel.file,r.art.pixel.sha256,r.art.matrix.file,r.art.matrix.sha256,r.matrixRowsSha256,r.boardSha256,r.paletteSha256,r.palette.join(' '),r.width,r.height,r.pixels,r.art.hd.sha256,r.art.shadow.sha256])]));
emit('proofs.csv',csv([['编号','名称','关卡ID','关卡指纹','通关证明文件','证明SHA256','步数','最大占槽','绑定激活','双球操作','含开局稳定帧','剩余像素','结果','编辑器模型回读'],...levels.map(r=>[r.id,r.name,r.levelId,r.fingerprint,r.proof.file,r.proof.sha256,r.steps,r.peak,r.activations,r.doublePicks,r.frames,r.left,r.outcome,'一致'])]));
const total=k=>replays.reduce((n,row)=>n+row[k],0);
const result={stage:'V1.2.0 Stage2.3',sourceCommit:stage22.commit,engineDigest,version,levels:replays.length,steps:total('steps'),frames:total('frames'),activations:total('activations'),doublePicks:total('doublePicks'),maxDemand:Math.max(...levels.map(r=>r.peak)),finalPixels:total('left'),editorImports:replays.length,wins:replays.filter(r=>r.outcome==='win').length,originalSteps:history.reduce((n,r)=>n+r.old.steps,0),manifestSha256:files['manifest.json'],assetMapSha256:checksums};
console.log(result);
write(audit+'replay.json',encode({...result,records:replays}));
files['README.md']=digest(dest+'README.md');
write(dest+'SHA256SUMS.txt',Object.keys(files).sort().map(k=>files[k]+'  '+k).join('\n')+'\n');
