import assert from 'node:assert/strict';
import {canonical} from '../../packages/analysis/index.mjs';
import {levelPath, manifestPath, pointerPath} from '../../packages/offline-content/layout.mjs';
import {fullGalleryContentFiles} from '../cartoon-gallery/content.mjs';
import {playerContentFiles} from '../v0243/player-content.mjs';

export {entryDir,stem,releaseDigest,readAcceptedEntries,readVisibleEntries} from './release-entries.mjs';
import {readVisibleEntries,releaseDigest} from './release-entries.mjs';
export async function filesForBondEdition(entries,releaseId){
  const files=await fullGalleryContentFiles(playerContentFiles);
  const pointer=JSON.parse(files.get(pointerPath));
  const oldPath=manifestPath(pointer.releaseId);
  const {manifest}=JSON.parse(files.get(oldPath));
  for(const [i,row] of manifest.levels.entries()){
    const entry=entries[i];
    assert.equal(row.levelId,entry.levelId);
    assert.equal(row.animalId,entry.animalId);
    files.delete(levelPath(row.sha256));
    row.sha256=entry.proof.fingerprint;
    row.version=entry.version;
    files.set(levelPath(row.sha256),Buffer.from(canonical(entry.level)));
  }
  files.delete(oldPath);
  manifest.releaseId=releaseId;
  const next={releaseId:manifest.releaseId,sha256:releaseDigest(manifest)};
  files.set(manifestPath(next.releaseId),Buffer.from(canonical({...next,manifest})));
  files.set(pointerPath,Buffer.from(canonical(next)));
  return files;
}

export async function visiblePlayerFiles(){return filesForBondEdition(await readVisibleEntries(),26201);}
