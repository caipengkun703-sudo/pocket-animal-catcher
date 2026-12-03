import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVisibleEntries,stem,releaseDigest} from '../visible-bonds/release-entries.mjs';
export {readVisibleEntries,stem,releaseDigest};
const root=new URL('../../',import.meta.url);
const json=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
export const entryDir='campaign/v0262.1-diagonal/entries/';
export async function readDiagonalEntries(){
  const entries=await readVisibleEntries();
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
