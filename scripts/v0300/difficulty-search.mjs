import assert from 'node:assert/strict';
import { pressureDeal, placeWitnessedPairs } from './difficulty-search-plan.mjs';
import { readOriginalSample } from './difficulty-search-baseline.mjs';
import { mkdirSync, writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import {
  context,
  replayPath,
  pressureMetrics,
  analyzeDecision,
  createBudget,
  seededRandom,
  analyzeLevel,
} from '../../packages/analysis/index.mjs';
import { validateDiagonalPresets } from '../../packages/visible-bonds/policy.mjs';
import { createProof, verifyProof } from '../../packages/operations/model.mjs';
import { simulatePolicies } from '../v0251/common.mjs';

const order = Number(process.argv[2]),
  batch = Number(process.argv[3] ?? 0);
const plans = {
  101: [50, 0.15, 0.25],
  111: [55, 0.05, 0.15],
  121: [60, 0.01, 0.05],
  123: [65, 0.01, 0.05],
  125: [70, 0.01, 0.03],
};
const [goal, low, high] = plans[order];
const animalId = 'animal-zoo-' + String(order - 100).padStart(3, '0');
const root = 'campaign/v0300/difficulty-v2',
  baseline = '6766243';
const prior = readOriginalSample(animalId);
const base = prior.level,
  seed = (30071001 + order * 65537) >>> 0;
const rng = seededRandom(seed + batch * 173701),
  pick = (n) => Math.floor(rng() * n);
const destination = root + '/selected/' + animalId + '.json',
  metrics = root + '/search/' + animalId + '-selected.json';
for (const folder of ['selected', 'search']) mkdirSync(root + '/' + folder, { recursive: true });
function write(path, record) {
  const temp = path + '.tmp';
  writeFileSync(temp, JSON.stringify(record) + '\n');
  renameSync(temp, path);
}
const clone = (q) => q.map((l) => l.map((b) => ({ ...b })));
const distance = (rate) => Math.max(low - rate, 0, rate - high);
function scoreLoss(score, rate, pressure, uniqueRun, paired) {
  // Hard gates are applied before ranking. The optimization scale never changes the game rating.
  return (
    Math.abs(goal - score) +
    (batch ? 200 : 35) * distance(rate) +
    10 * Math.abs(rate - (low + high) / 2) +
    (batch && rate === 0 ? 7 : 0) +
    2 * Math.max(0, uniqueRun - 4) +
    8 * Math.max(0, 0.12 - pressure) +
    (paired === 1 ? 2 : 0)
  );
}
function shuffle(queue, amplitude) {
  for (let n = 0; n < amplitude; n++) {
    const a = pick(4),
      b = pick(4),
      i = pick(queue[a].length);
    const j =
      rng() < 0.5 ? Math.max(0, Math.min(queue[b].length - 1, i + pick(11) - 5)) : pick(queue[b].length);
    [queue[a][i], queue[b][j]] = [queue[b][j], queue[a][i]];
  }
}
function addPairs(queue, count) {
  const options = [];
  for (let col = 0; col < 3; col++)
    for (let row = 0; row < queue[col].length; row++)
      for (const delta of [-1, 1]) {
        const other = row + delta;
        if (other >= 0 && other < queue[col + 1].length)
          options.push([queue[col][row], queue[col + 1][other], row]);
      }
  for (let i = 0; i < count; i++) {
    const lo = i === 0 ? 0 : Math.floor((queue[0].length * (i - 0.5)) / count);
    const hi = i === 0 ? 1 : Math.ceil((queue[0].length * (i + 0.6)) / count);
    const available = options.filter(
      ([a, b, row]) => a.bond === undefined && b.bond === undefined && row >= lo && row <= hi,
    );
    if (!available.length) return false;
    const [a, b] = available[pick(available.length)];
    a.bond = b.id;
    b.bond = a.id;
  }
  return !validateDiagonalPresets(queue).length;
}
function longestUnique(decisions) {
  let run = 0,
    max = 0;
  for (const d of decisions) {
    run = d.uniqueCorrect ? run + 1 : 0;
    max = Math.max(run, max);
  }
  return max;
}
const rows = [],
  evaluations = [],
  phases = {},
  shortlist = [];
let globalBest = batch && existsSync(metrics) ? JSON.parse(readFileSync(metrics, 'utf8')) : null;
let previous = globalBest ? JSON.parse(readFileSync(destination, 'utf8')) : null;
if (globalBest)
  globalBest.loss = scoreLoss(
    globalBest.score,
    globalBest.releaseRate,
    globalBest.highSteps / globalBest.steps,
    globalBest.longestUnique,
    globalBest.pairs,
  );
const phaseWinners = [];
for (const phase of ['queue', 'paired']) {
  const pool = [],
    start = rows.length;
  const trials = batch ? 100 : phase === 'queue' ? 42 : 64;
  for (let i = 0; i < trials; i++) {
    let parent = base.queue;
    if (batch && i % 3 === 0 && previous) parent = previous.level.queue;
    else if (pool.length && i % 3 !== 0) parent = pool[pick(Math.min(5, pool.length))].level.queue;
    else if (phase === 'paired' && phaseWinners[0]) parent = phaseWinners[0].level.queue;
    let queue = clone(parent);
    for (const ball of queue.flat()) delete ball.bond;
    const amplitude = parent === base.queue ? 2 + pick(20) : 1 + pick(8);
    shuffle(queue, amplitude);
    if (batch && i % 3 === 0) {
      queue = pressureDeal(base, rng) ?? queue;
    }
    if (phase === 'paired') {
      if (batch) {
        const draft = { ...base, queue },
          ctx = context(draft);
        const unbound = ctx.rules.solveLevel(ctx.initial, { budget: 650, total: ctx.total, capacity: 5 });
        if (!unbound.verified) continue;
        if (!placeWitnessedPairs(draft, rng, i % 3 ? 2 : 3, replayPath(draft, unbound.path).frames)) continue;
      } else if (!addPairs(queue, i % 3 ? 2 : 3)) continue;
    }
    const level = { ...base, queue };
    const ctx = context(level);
    const sol = ctx.rules.solveLevel(ctx.initial, {
      budget: batch ? 1300 : 700,
      total: ctx.total,
      capacity: 5,
    });
    const row = { phase, attempt: i, status: sol.status, visits: sol.visits };
    rows.push(row);
    if (!sol.verified) continue;
    const frames = replayPath(level, sol.path).frames,
      p = pressureMetrics(frames);
    const pairs = queue.flat().filter((b) => b.bond !== undefined).length / 2;
    if (pairs && p.doubleSlotChoices !== pairs) {
      row.status = 'pair-not-used-on-proof';
      continue;
    }
    const win = simulatePolicies(level, seed, 24, ['release-slots'])[0];
    const sample = [],
      budget = createBudget(3500);
    for (let k = 0; k < 8; k++) {
      const step = Math.floor(((k + 0.5) * sol.path.length) / 8);
      sample.push(analyzeDecision(ctx, frames[step].state, step, { branchBudget: 100 }, budget));
    }
    const known = sample.reduce((a, d) => a + d.legalCount - d.counts.unknown, 0);
    const wrong = sample.reduce((a, d) => a + d.counts.failure + d.counts.unsolvable, 0);
    const proxy =
      30 * (0.5 * p.averageOccupancy + 0.3 * p.peakOccupancy + 0.2 * p.highPressureRatio) +
      (30 * wrong) / Math.max(known, 1) +
      (20 * sample.filter((d) => d.uniqueCorrect).length) / sample.length +
      10 * p.doubleSlotLoad +
      0.1 * sol.path.length;
    const loss = scoreLoss(proxy, win.winRate, p.highPressureRatio, 0, pairs);
    Object.assign(row, {
      wins: win.wins,
      runs: win.runs,
      screenEst: Math.round(proxy * 10) / 10,
      highSteps: p.highPressureSteps,
      pairs,
    });
    pool.push({ level, sol, row, loss });
    pool.sort((a, b) => a.loss - b.loss);
    pool.length = Math.min(pool.length, 9);
  }
  let phaseBest = null;
  for (const c of pool.slice(0, 5)) {
    const a = await analyzeLevel(
      c.level,
      { branchBudget: 650, totalBudget: 140000, runs: 10, seed },
      { path: c.sol.path },
    );
    const win = simulatePolicies(c.level, seed + 977, 150, ['release-slots'])[0];
    const range = longestUnique(a.decisions),
      score = a.score.value;
    if (score === null) continue;
    const loss = scoreLoss(score, win.winRate, a.pressure.highPressureRatio, range, c.row.pairs);
    const summary = {
      batch,
      phase,
      attempt: c.row.attempt,
      seed,
      rankSeed: seed + 977,
      rankRuns: win.runs,
      score,
      targetScore: goal,
      coverage: a.branches.coverage,
      releaseWins: win.wins,
      releaseRate: win.winRate,
      targetRate: [low, high],
      pairs: c.row.pairs,
      pairedSteps: a.pressure.doubleSlotChoices,
      highSteps: a.pressure.highPressureSteps,
      unique: a.branches.uniqueCorrectNodes,
      longestUnique: range,
      steps: c.sol.path.length,
      loss,
    };
    evaluations.push(summary);
    shortlist.push({ queue: c.level.queue, path: c.sol.path, summary });
    if (!phaseBest || loss < phaseBest.summary.loss) phaseBest = { level: c.level, summary };
    if (!globalBest || loss < globalBest.loss) {
      const proof = await createProof(c.level, c.sol.path);
      const entry = { ...prior, level: c.level, version: prior.version + 1, proof };
      assert(await verifyProof(entry));
      globalBest = {
        ...summary,
        fingerprint: proof.fingerprint,
        baseline,
        baselineFingerprint: prior.proof.fingerprint,
      };
      previous = entry;
      write(destination, entry);
      write(metrics, globalBest);
    }
  }
  if (phaseBest) phaseWinners.push(phaseBest);
  write(root + '/search/' + animalId + '-shortlist' + batch + '.json', shortlist);
  phases[phase] = {
    tested: rows.length - start,
    verified: rows.slice(start).filter((r) => r.status === 'solved').length,
    selected: phaseBest?.summary ?? null,
  };
  write(root + '/search/' + animalId + '-batch' + batch + '.json', {
    baseline,
    order,
    batch,
    seed,
    phases,
    rows,
    evaluations,
  });
  console.log(order, phase, JSON.stringify(phases[phase]), 'best', JSON.stringify(globalBest));
  if (
    phase === 'queue' &&
    globalBest?.phase === 'queue' &&
    globalBest.score === goal &&
    !distance(globalBest.releaseRate)
  )
    break;
}
