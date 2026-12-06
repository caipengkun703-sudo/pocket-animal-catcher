// Refine balanced, proven arrangements using search seeds only. Each column keeps its length.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { readOriginalSample } from './difficulty-search-baseline.mjs';
import { createHash } from 'node:crypto';
import {
  context,
  seededRandom,
  replayPath,
  pressureMetrics,
  createBudget,
  analyzeDecision,
  analyzeLevel,
} from '../../packages/analysis/index.mjs';
import { createProof, verifyProof } from '../../packages/operations/model.mjs';
import { simulatePolicies } from '../v0251/common.mjs';
import { placeWitnessedPairs } from './difficulty-search-plan.mjs';
import { validateDiagonalPresets } from '../../packages/visible-bonds/policy.mjs';

const order = Number(process.argv[2]),
  round = Number(process.argv[3] ?? 2),
  trials = Number(process.argv[4] ?? 220);
const [targetScore, lo, hi] = {
  101: [50, 0.15, 0.25],
  111: [55, 0.05, 0.15],
  121: [60, 0.01, 0.05],
  123: [65, 0.01, 0.05],
  125: [70, 0.01, 0.03],
}[order];
const id = 'animal-zoo-' + String(order - 100).padStart(3, '0'),
  folder = 'campaign/v0300/difficulty-v2';
const prefix = folder + '/search/' + id + '-',
  dst = folder + '/selected/' + id + '.json';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
function write(p, json) {
  writeFileSync(p + '.tmp', JSON.stringify(json) + '\n');
  renameSync(p + '.tmp', p);
}
const prior = readOriginalSample(id),
  base = prior.level;
const seed = 30071001 + order * 65537,
  random = seededRandom(seed + round * 173701),
  pick = (n) => Math.floor(random() * n);
const gap = (r) => Math.max(0, lo - r, r - hi);
const bandLoss = (score, r, run, pairs) =>
  Math.abs(targetScore - score) +
  175 * gap(r) +
  15 * Math.abs((hi + lo) / 2 - r) +
  (r === 0 ? 9 : 0) +
  Math.max(0, run - 4) * 1.7 +
  (pairs === 0 ? 3 : 0);
const sorted = (arr) => arr.sort((a, b) => a.loss - b.loss);
const initial = [];
for (let batch = 1; batch < round; batch++)
  if (existsSync(prefix + 'shortlist' + batch + '.json'))
    initial.push(...read(prefix + 'shortlist' + batch + '.json'));
const previous = read(dst),
  priorBest = read(prefix + 'selected.json');
const parents = sorted(
  [...initial, { queue: previous.level.queue, summary: priorBest }].map((x) => ({
    queue: x.queue,
    loss: bandLoss(x.summary.score, x.summary.releaseRate, x.summary.longestUnique, x.summary.pairs),
  })),
);
function crossing(q) {
  for (let col = 0; col < 3; col++) {
    const r = new Map(q[col + 1].map((b, i) => [b.id, i]));
    let last = -1;
    for (const b of q[col])
      if (r.has(b.bond)) {
        const pos = r.get(b.bond);
        if (pos <= last) return true;
        last = pos;
      }
  }
  return false;
}
function relocate(q, mode) {
  const open = q.flatMap((lane, c) =>
    lane.map((b, r) => ({ b, c, r })).filter((t) => t.b.bond === undefined),
  );
  const left = open[pick(open.length)];
  let valid = open.filter((t) => t.b.id !== left.b.id && (t.b.c !== left.b.c || t.b.n !== left.b.n));
  if (mode === 0) valid = valid.filter((t) => Math.abs(t.r - left.r) <= 2);
  if (mode === 1) valid = valid.filter((t) => t.b.c === left.b.c);
  if (!valid.length) return;
  const right = valid[pick(valid.length)];
  [q[left.c][left.r], q[right.c][right.r]] = [q[right.c][right.r], q[left.c][left.r]];
}
const shortlist = [],
  seen = new Set(),
  rows = [];
for (let i = 0; i < trials; i++) {
  let parent = parents[pick(Math.min(i % 3 ? 6 : parents.length, parents.length))].queue;
  if (shortlist.length && i % 3 !== 0) parent = shortlist[pick(Math.min(shortlist.length, 8))].level.queue;
  if (round >= 4 && i % 5 === 0) {
    const high = initial
      .filter((c) => c.summary.pairs >= 2 && c.summary.longestUnique <= 8 && c.summary.releaseWins > 0)
      .sort((a, b) => b.summary.score - a.summary.score);
    if (high.length) parent = high[pick(Math.min(9, high.length))].queue;
  }
  if (round >= 7 && i % 2 === 0) {
    const founders = initial
      .filter(
        (c) =>
          c.summary.pairs >= 2 &&
          c.summary.longestUnique <= 8 &&
          c.summary.releaseWins > 0 &&
          gap(c.summary.releaseRate) < 0.04,
      )
      .sort((a, b) => b.summary.score - a.summary.score);
    if (founders.length) parent = founders[pick(Math.min(4, founders.length))].queue;
  }
  const queue = parent.map((l) => l.map((b) => ({ ...b }))),
    level = { ...base, queue };
  const pairCount = () => queue.flat().filter((b) => b.bond !== undefined).length / 2;
  for (let s = 0, n = 1 + pick(round >= 7 ? 2 : round >= 5 ? 5 : 3); s < n; s++) relocate(queue, pick(4));
  if (round >= 3 && i % 4 === 0) {
    // Bring a delayed colour forward as a real blocker. Only select unbound balls.
    const deep = queue.flatMap((lane, c) =>
      lane.map((b, r) => ({ b, c, r })).filter((t) => !t.b.bond && t.r >= Math.floor(lane.length / 2)),
    );
    const front = queue.flatMap((lane, c) =>
      lane
        .slice(0, Math.max(2, Math.floor(lane.length * 0.4)))
        .map((b, r) => ({ b, c, r }))
        .filter((t) => !t.b.bond),
    );
    if (deep.length && front.length) {
      const target = front[pick(front.length)],
        bag = deep.filter((t) => t.b.c !== target.b.c && t.b.n >= 5);
      if (bag.length) {
        const src = bag[pick(bag.length)];
        [queue[src.c][src.r], queue[target.c][target.r]] = [target.b, src.b];
      }
    }
  }
  if ((pairCount() === 0 && i % 3 !== 0) || i % 8 === 0) {
    for (const b of queue.flat()) delete b.bond;
    const ctx = context(level),
      sol = ctx.rules.solveLevel(ctx.initial, { budget: 850, capacity: 5, total: ctx.total });
    if (
      !sol.verified ||
      !placeWitnessedPairs(level, random, 2 + Number(i % 4 === 0), replayPath(level, sol.path).frames)
    )
      continue;
  }
  if (crossing(queue) || validateDiagonalPresets(queue).length) continue;
  const key = createHash('sha256').update(JSON.stringify(queue)).digest('hex');
  if (seen.has(key)) continue;
  seen.add(key);
  const ctx = context(level),
    sol = ctx.rules.solveLevel(ctx.initial, { budget: 1350, capacity: 5, total: ctx.total });
  const row = { attempt: i, status: sol.status, visits: sol.visits };
  rows.push(row);
  if (!sol.verified) continue;
  const frames = replayPath(level, sol.path).frames,
    p = pressureMetrics(frames),
    pairs = pairCount();
  if (p.doubleSlotChoices !== pairs) {
    row.status = 'pair-not-used-on-proof';
    continue;
  }
  const win = simulatePolicies(level, seed, 32, ['release-slots'])[0];
  const count = 9,
    ds = [],
    budget = createBudget(4500);
  for (let k = 0; k < count; k++) {
    const step = Math.floor(((k + 0.38) * sol.path.length) / count);
    ds.push(analyzeDecision(ctx, frames[step].state, step, { branchBudget: 95 }, budget));
  }
  const known = ds.reduce((n, d) => n + d.legalCount - d.counts.unknown, 0),
    wrong = ds.reduce((n, d) => n + d.counts.failure + d.counts.unsolvable, 0);
  const estimate =
    30 * (0.5 * p.averageOccupancy + 0.3 * p.peakOccupancy + 0.2 * p.highPressureRatio) +
    (30 * wrong) / Math.max(1, known) +
    (20 * ds.filter((d) => d.uniqueCorrect).length) / count +
    10 * p.doubleSlotLoad +
    0.1 * sol.path.length;
  // Later rounds explore higher-pressure alternatives. With 32 walks, zero successes
  // cannot distinguish a genuinely impossible policy from the late chapter's 1–3% band.
  const screenRate = round >= 5 ? (win.wins + 0.5) / (win.runs + 1) : win.winRate;
  const loss = bandLoss(estimate, screenRate, 0, pairs);
  Object.assign(row, { wins: win.wins, runs: win.runs, estimate, pairs, high: p.highPressureSteps });
  shortlist.push({ loss, level, path: sol.path, pairs });
  sorted(shortlist);
  shortlist.length = Math.min(shortlist.length, 13);
}
const records = [];
for (const [index, c] of shortlist.entries()) {
  const a = await analyzeLevel(
    c.level,
    { branchBudget: 1000, totalBudget: 220000, runs: 10, seed },
    { path: c.path },
  );
  if (a.score.value === null) continue;
  const win = simulatePolicies(c.level, seed + 977, 300, ['release-slots'])[0];
  let run = 0,
    maximum = 0;
  for (const d of a.decisions) {
    run = d.uniqueCorrect ? run + 1 : 0;
    maximum = Math.max(maximum, run);
  }
  const loss = bandLoss(a.score.value, win.winRate, maximum, c.pairs);
  const summary = {
    batch: round,
    phase: c.pairs ? 'paired-refine' : 'queue-refine',
    attempt: index,
    seed,
    rankSeed: seed + 977,
    rankRuns: 300,
    score: a.score.value,
    targetScore,
    coverage: a.branches.coverage,
    releaseWins: win.wins,
    releaseRate: win.winRate,
    targetRate: [lo, hi],
    pairs: c.pairs,
    pairedSteps: a.pressure.doubleSlotChoices,
    highSteps: a.pressure.highPressureSteps,
    unique: a.branches.uniqueCorrectNodes,
    longestUnique: maximum,
    steps: c.path.length,
    loss,
  };
  records.push({ queue: c.level.queue, path: c.path, summary });
}
write(prefix + 'shortlist' + round + '.json', records);
write(prefix + 'batch' + round + '.json', {
  round,
  order,
  seed,
  trials,
  rows,
  evaluations: records.map((x) => x.summary),
});
records.sort((a, b) => a.summary.loss - b.summary.loss);
console.log(
  order,
  'refine',
  records
    .slice(0, 3)
    .map((r) => [r.summary.score, r.summary.releaseWins, r.summary.pairs, r.summary.longestUnique]),
);
if (
  records[0] &&
  records[0].summary.loss <
    bandLoss(priorBest.score, priorBest.releaseRate, priorBest.longestUnique, priorBest.pairs)
) {
  const { queue, path, summary } = records[0],
    level = { ...base, queue };
  const proof = await createProof(level, path),
    entry = { ...prior, level, version: prior.version + 1, proof };
  if (!(await verifyProof(entry))) throw Error('Invalid proof');
  write(dst, entry);
  write(prefix + 'selected.json', {
    ...summary,
    baseline: '6766243',
    baselineFingerprint: prior.proof.fingerprint,
    fingerprint: proof.fingerprint,
  });
}
