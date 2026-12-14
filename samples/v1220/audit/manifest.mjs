// Check local copies only. If a level was edited since the last UI import,
// re-run editor.mjs <block> and identity.mjs before issuing a new manifest.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const at=f=>new URL(f,import.meta.url),read=f=>JSON.parse(readFileSync(at(f),'utf8'));
const hash=f=>createHash('sha256').update(readFileSync(at(f))).digest('hex');
const protection=read('protection.json'),identity=read('identity.json'),api=read('editor-api.json');
assert.equal(identity.length,125);assert.equal(api.length,125);
const rows=[['正式展示关','验收号','动物','分类','内部order','animalId','levelId','冻结来源','原版像素','重制像素','重制画布','原球数','重制球数','原步数','重制步数','重制最大入槽','原版关卡指纹','重制版关卡指纹','重制关卡JSON','重制证明文件','原生PNG','重制JSON SHA256','重制证明 SHA256','重制PNG SHA256']];
const hashes={},browsers=new Set();
for(let b=1;b<=5;b++){
 const report=read('editor-'+b+'.json');
 assert.deepEqual(report.errors,[]);assert.equal(report.passed,true);assert.equal(report.files.length,25);
 browsers.add(report.browser);
 for(const [j,detail] of report.files.entries()){
   const i=(b-1)*25+j,id='R'+String(i+1).padStart(3,'0'),f=identity[i],draft=api[i],frozen=protection.frozen.find(f=>f.id===id);
   assert.equal(f.order,i+1);assert.equal(f.sample,id);assert.equal(detail.id,id);assert.equal(draft.id,id);
   assert(draft.fullReplayMatches&&detail.traceEquivalent&&detail.queueMatch&&detail.boardMatch&&detail.rulesMatchAfterDraftImport);
   assert.equal(detail.rgbaDifferences,0);assert.equal(detail.steps,f.new.steps);
   assert.equal(f.new.levelSHA256,draft.importSha256);
   for(const suffix of ['.json','-hd.png','-shadow.png','.png','-old.png','-old.json']){
     const file='art/'+id+suffix;
     hashes[file]=hash('../'+file);
   }
   for(const version of ['old','new']){
     const json='data/'+version+'/'+id+'.json',proof='data/'+version+'/'+id+'.proof.json';
     hashes[json]=hash('../'+json);hashes[proof]=hash('../'+proof);
     assert.equal(hashes[json],f[version].levelSHA256,id);assert.equal(hashes[proof],f[version].proofSHA256,id);
   }
   const png='art/'+id+'.png',json='data/new/'+id+'.json',proof='data/new/'+id+'.proof.json';
   assert.equal(hashes[png],detail.pngSha256,id+' PNG changed since browser test');
   assert.equal(hashes[json],detail.levelSha256,id+' queue changed since browser test');
   assert.equal(hashes[proof],detail.proofSha256,id+' proof changed since browser test');
   assert.equal(hashes['art/'+id+'-hd.png'],f.collection);
   assert.equal(hashes['art/'+id+'-shadow.png'],f.silhouette);
   rows.push([f.order,id,f.name,f.category,f.internalOrder,f.animalId,f.levelId,frozen?.oldId??'',f.old.total,f.new.total,f.new.width+'×'+f.new.height,f.old.balls,f.new.balls,f.old.steps,f.new.steps,f.new.peak,f.old.fingerprint,f.new.fingerprint,json,proof,png,hashes[json],hashes[proof],hashes[png]]);
 }
}
assert.equal(rows.length,126);assert.equal(Object.keys(hashes).length,1250);
hashes['backup/official-125.zip']=hash('../backup/official-125.zip');
assert.equal(hashes['backup/official-125.zip'],protection.backup.sha256);
writeFileSync(at('identity.csv'),'\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n');
writeFileSync(at('art-and-levels.sha256'),Object.keys(hashes).sort().map(k=>hashes[k]+'  '+k).join('\n')+'\n');
console.log({browser:[...browsers],identities:identity.length,editorJsonAndNativePng:rows.length-1,manifestFiles:Object.keys(hashes).length});

