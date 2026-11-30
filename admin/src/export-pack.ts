import {zipSync, type Zippable} from 'fflate';
import {contentFiles} from '../../packages/offline-content/pack.mjs';
import {request} from './api';
import type {Release} from './content';

export async function downloadResourcePack(
  release: Release, signal: AbortSignal, progress: (done: number, total: number) => void
) {
  const root = 'public/releases/' + release.releaseId;
  const options = () => ({signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), cache: 'no-store' as const});
  const files = await contentFiles(release, {
    manifest: () => request(root, options()),
    board: (_,row) => request(root + '/levels/' + encodeURIComponent(row.levelId) + '/' + row.version, options()),
    image: async (_,row) => {
      const res = await fetch('/api/' + root + '/assets/' + row.sha256, options());
      if (!res.ok) throw Error('无法下载素材 ' + row.sha256 + '（HTTP ' + res.status + '）');
      return res.arrayBuffer();
    }
  }, progress);
  signal.throwIfAborted();
  const entries: Zippable = Object.create(null);
  for (const [path, bytes] of files) {
    entries[path] = [bytes, {level:path.endsWith('.png') ? 0 : 6}];
  }
  const zipped = zipSync(entries, {mtime:new Date(1980,0,1)});
  const objectUrl = URL.createObjectURL(new Blob([new Uint8Array(zipped).buffer],{type:'application/zip'}));
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = 'animal-catcher-content-R' + release.releaseId + '.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
  return files.size;
}
