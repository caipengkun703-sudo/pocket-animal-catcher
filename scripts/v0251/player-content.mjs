import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canonical} from '../../packages/analysis/index.mjs';
import {levelPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';
import {verifyProof} from '../../packages/operations/model.mjs';
import {createHash} from 'node:crypto';
import {playerContentFiles} from '../v0243/player-content.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=value=>Buffer.from(canonical(value));
export async function stageContentFiles(){
  const files=await playerContentFiles(),old=JSON.parse(files.get(pointerPath));
  const oldManifest=manifestPath(old.releaseId),{manifest}=JSON.parse(files.get(oldManifest));
  const folder=new URL('../../campaign/v0251/stage1/',import.meta.url);
  const selection=JSON.parse(await readFile(new URL('selection.json',folder)));
  assert.deepEqual(selection.selected.map(e=>e.n),Array.from({length:10},(_,i)=>i+1));
  for(const choice of selection.selected){
    const entry=JSON.parse(await readFile(new URL('levels/'+String(choice.n).padStart(3,'0')+'.json',folder)));
    const row=manifest.levels[choice.n-1],board=encode(entry.level);
    assert.equal(entry.levelId,row.levelId);assert.equal(entry.animalId,row.animalId);
    assert.equal(row.version+1,entry.version);assert.equal(row.sha256,entry.previousFingerprint);
    assert.equal(hash(board),choice.fingerprint);await verifyProof(entry);
    const oldLevel=JSON.parse(new TextDecoder().decode(files.get(levelPath(row.sha256))));
    const {queue:previous,...oldFields}=oldLevel,{queue,...fields}=entry.level;assert.deepEqual(fields,oldFields);
    const byId=q=>q.flat().sort((a,b)=>a.id-b.id);assert.deepEqual(byId(queue),byId(previous));
    files.delete(levelPath(row.sha256));row.sha256=choice.fingerprint;row.version=entry.version;
    files.set(levelPath(row.sha256),board);
  }
  files.delete(oldManifest);manifest.releaseId=2;
  const next={releaseId:2,sha256:hash(encode(manifest))};
  files.set(manifestPath(2),encode({...next,manifest}));files.set(pointerPath,encode(next));
  return files;
}
