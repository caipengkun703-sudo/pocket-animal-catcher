import {createHash} from 'node:crypto';
import {baselineContentFiles} from '../v0242/baseline-content.mjs';
import {canonical} from '../../packages/analysis/index.mjs';
import {assetPath,manifestPath,pointerPath} from '../../packages/offline-content/layout.mjs';

export async function playerContentFiles() {
  const files = await baselineContentFiles();
  const pointer = JSON.parse(new TextDecoder().decode(files.get(pointerPath)));
  const path = manifestPath(pointer.releaseId);
  const {manifest} = JSON.parse(new TextDecoder().decode(files.get(path)));
  manifest.assetProfile = 'player-gallery-v1';
  const referenced = new Set();
  for (const animal of manifest.animals) {
    const {collection, silhouette} = animal.assets;
    animal.assets = {collection, silhouette};
    referenced.add(collection);
    referenced.add(silhouette);
  }
  for (const {sha256} of manifest.assets) if (!referenced.has(sha256)) files.delete(assetPath(sha256));
  manifest.assets = manifest.assets.filter(row => referenced.has(row.sha256));
  pointer.sha256 = createHash('sha256').update(canonical(manifest)).digest('hex');
  files.set(path, Buffer.from(canonical({...pointer,manifest})));
  files.set(pointerPath, Buffer.from(canonical(pointer)));
  return files;
}
