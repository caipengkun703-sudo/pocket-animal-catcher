import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { context } from '../../packages/analysis/index.mjs';
import { readArchivedPackage, verifyProof } from '../../packages/operations/model.mjs';
import { read, num, root } from '../expert/art.mjs';
import { evaluate } from './evaluate.mjs';
import { dest, original, review, applyFirstLevelCertificate } from './review.mjs';

async function check(number) {
  const stem = num(number);
  const level = read(dest + 'levels/' + stem + '.json');
  const stored = read(dest + 'reports/' + stem + '.json');
  const base = original(number);
  assert.deepEqual(level.board, base.board);
  assert.deepEqual(level.palette, base.palette);
  const balls = entry => entry.queue.flat().sort((a, b) => a.id - b.id);
  assert.deepEqual(balls(level), balls(base));

  const proof = read(dest + 'proofs/' + stem + '.json');
  const ctx = context(level);
  const solved = ctx.rules.solveLevel(ctx.initial, { capacity: 5, total: ctx.total, budget: 5000 });
  assert.equal(solved.verified, true);
  assert.deepEqual(proof.path, solved.path);
  await verifyProof({ level, proof });

  // Re-analyze the actual level. The report under test supplies no classifications,
  // stored score, or simulation result to the independent execution.
  const checked = await review(level, solved.path, number);
  if (number === 1) {
    applyFirstLevelCertificate(checked, level, read('docs/difficulty-v2/coverage-witness.json'));
  }
  // JSON omits optional undefined reasons on immediate-loss actions.
  assert.deepEqual(JSON.parse(JSON.stringify(checked)), stored.review);
  assert.deepEqual(evaluate(level, checked), stored.result);
  return number;
}

if (!isMainThread) {
  parentPort.postMessage(await check(workerData));
} else {
  const audit = read('docs/difficulty-v2/baseline.json');
  for (const file of audit.files) {
    const bytes = readFileSync(new URL(file.file, root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.file);
  }
  const pack = await readArchivedPackage(read('public/expert100-v2/release.json'));
  assert.equal(pack.entries.length, 100);
  for (const entry of pack.entries) {
    assert.deepEqual(entry.level, read(dest + 'levels/' + num(entry.sortOrder) + '.json'));
    assert.deepEqual(entry.proof, read(dest + 'proofs/' + num(entry.sortOrder) + '.json'));
  }

  const numbers = process.argv[2]?.split(',').map(Number) ?? Array.from({ length: 100 }, (_, i) => i + 1);
  if (new Set(numbers).size !== numbers.length || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 100)) {
    throw Error('Specify distinct level numbers in 1..100');
  }
  let index = 0;
  const completed = new Set();
  await Promise.all(Array.from({ length: Math.min(5, numbers.length) }, async () => {
    while (index < numbers.length) {
      const n = numbers[index++];
      await new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: n });
        worker.on('message', verified => completed.add(verified));
        worker.on('error', reject);
        worker.on('exit', code => code ? reject(Error('Worker failed for level ' + n)) : resolve());
      });
    }
  }));
  assert.deepEqual(completed, new Set(numbers));
  console.log(JSON.stringify({ baselineHashes: audit.files.length, publishedLevels: pack.entries.length,
    recomputedLevels: completed.size, recomputedBranchAnalyses: completed.size,
    reproducedStrategyTrials: completed.size * 4000, proofsAndParallelReplays: completed.size }));
}
