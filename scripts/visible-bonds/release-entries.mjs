import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {canonical} from '../../packages/analysis/index.mjs';
const root=new URL('../../',import.meta.url);
const json=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
export const entryDir='campaign/v0262.1-visible/entries/';
export const stem=n=>String(n).padStart(3,'0');
export const releaseDigest=value=>createHash('sha256').update(canonical(value)).digest('hex');
export async function readAcceptedEntries(){
  const release=await json('public/expert100-v2/release.json');
  const entries=release.payload.entries.filter(e=>e.enabled&&!e.archived).sort((a,b)=>a.sortOrder-b.sortOrder);
  assert.equal(entries.length,100);
  const {selected}=await json('campaign/v0251/stage1/selection.json');
  for(let i=0;i<3;i++){
    const approved=await json('campaign/v0251/stage1/levels/'+stem(i+1)+'.json');
    assert.equal(approved.previousFingerprint,entries[i].proof.fingerprint);
    assert.equal(approved.proof.fingerprint,selected[i].fingerprint);
    assert.equal(approved.animalId,entries[i].animalId);
    assert.equal(approved.levelId,entries[i].levelId);
    entries[i]={...entries[i],...approved,analysisSummary:null};
  }
  return entries;
}
export async function readVisibleEntries(){
  const entries=await readAcceptedEntries();
  for(let i=3;i<entries.length;i++){
    const entry=await json(entryDir+stem(i+1)+'.json');
    assert.equal(entry.levelId,entries[i].levelId);
    assert.equal(entry.animalId,entries[i].animalId);
    assert.equal(entry.previousFingerprint,entries[i].proof.fingerprint);
    assert.equal(entry.proof.fingerprint,releaseDigest(entry.level));
    entries[i]=entry;
  }
  return entries;
}
