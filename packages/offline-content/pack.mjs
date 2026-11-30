import {canonical} from '../analysis/index.mjs';
import {ticket, checkManifest, checkBoard, checkPng} from '../../game/content-reader.mjs';
import {pointerPath, manifestPath, levelPath, assetPath} from './layout.mjs';

const encoder = new TextEncoder();
// Canonical serialization also makes admin and local-build output byte-for-byte comparable.
const encodeJson = value => encoder.encode(canonical(value));

export async function contentFiles(pointer, source, onProgress = () => {}) {
  const pin = ticket(pointer);
  const snapshot = await source.manifest(pin);
  if (snapshot.releaseId !== pin.releaseId || snapshot.sha256 !== pin.sha256) throw Error('选择的发布版本与清单不符');
  const manifest = snapshot.manifest;
  await checkManifest(manifest, pin);
  const files = new Map([
    [pointerPath, encodeJson(pin)],
    [manifestPath(pin.releaseId), encodeJson({...pin, manifest})]
  ]);
  const jobs = [
    ...manifest.levels.map(row => async () => {
      const response = await source.board(pin, row);
      if (response.version !== row.version || response.levelId !== row.levelId || response.sha256 !== row.sha256)
        throw Error('关卡版本不符：' + row.levelId);
      await checkBoard(response.level, row);
      files.set(levelPath(row.sha256), encodeJson(response.level));
    }),
    ...manifest.assets.map(row => async () => {
      const bytes = await source.image(pin, row);
      await checkPng(bytes, row);
      files.set(assetPath(row.sha256), new Uint8Array(bytes));
    })
  ];
  let cursor = 0, done = 0, stop = false;
  onProgress(done, jobs.length);
  async function copy() {
    while (!stop && cursor < jobs.length) {
      const job = jobs[cursor++];
      try {
        await job();
        if (!stop) onProgress(++done, jobs.length);
      } catch (error) {
        stop = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(8, jobs.length)}, copy));
  return new Map([...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}
