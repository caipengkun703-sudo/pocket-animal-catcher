// Calibrate candidate levels with seeds separate from both final 1000-run groups.
// Once the cohort is frozen, the independent reports can only describe its result.
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { readOriginalSample } from './difficulty-search-baseline.mjs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { analyzeLevel } from '../../packages/analysis/index.mjs';
import { createProof, verifyProof } from '../../packages/operations/model.mjs';
import { simulatePolicies } from '../v0251/common.mjs';
const orders = [101, 111, 121, 123, 125],
  idFor = (n) => 'animal-zoo-' + String(n - 100).padStart(3, '0');
const root = 'campaign/v0300/difficulty-v2',
  requested = process.argv[2];
const input = (p) => JSON.parse(readFileSync(p, 'utf8')),
  write = (p, x) => {
    writeFileSync(p + '.tmp', JSON.stringify(x) + '\n');
    renameSync(p + '.tmp', p);
  };
const prior = readOriginalSample;
const gap = (rate, [low, high]) => Math.max(low - rate, rate - high, 0);
function metric(r) {
  const [low, high] = r.targetRate;
  return (
    Math.abs(r.targetScore - r.score) +
    (gap(r.releaseRate, r.targetRate) > 0 ? 3 : 0) +
    260 * gap(r.releaseRate, r.targetRate) +
    15 * Math.abs(r.releaseRate - (low + high) / 2) +
    Math.max(0, r.longestUnique - 4) ** 2 * 0.2 +
    Math.max(0, 0.15 - r.highSteps / r.steps) * 8 +
    (r.pairs < 2 ? 4 : 0) +
    (r.releaseWins === 0 ? 12 : 0)
  );
}
function crossed(q) {
  for (let col = 0; col < 3; col++) {
    const other = new Map(q[col + 1].map((b, i) => [b.id, i]));
    let pos = -1;
    for (const b of q[col])
      if (other.has(b.bond)) {
        if (other.get(b.bond) <= pos) return true;
        pos = other.get(b.bond);
      }
  }
  return false;
}
if (requested !== 'freeze' && requested !== 'plan') {
  const order = Number(requested),
    id = idFor(order),
    base = prior(id).level,
    prefix = root + '/search/' + id + '-',
    seen = new Set(),
    candidates = [];
  for (let batch = 1; batch < 100; batch++) {
    if (!existsSync(prefix + 'shortlist' + batch + '.json')) continue;
    for (const c of input(prefix + 'shortlist' + batch + '.json')) {
      const key = createHash('sha256').update(JSON.stringify(c.queue)).digest('hex');
      if (seen.has(key) || crossed(c.queue) || c.summary.longestUnique > 9) continue;
      seen.add(key);
      candidates.push({ ...c, key });
    }
  }
  candidates.sort((a, b) => metric(a.summary) - metric(b.summary));
  const options = candidates.slice(0, 12);
  for (const c of candidates) {
    // Retain high-scoring alternatives for the monotonic cohort search.
    if (options.length >= 18) break;
    if (
      !options.includes(c) &&
      !options.some((o) => o.summary.score === c.summary.score && o.summary.pairs === c.summary.pairs)
    )
      options.push(c);
  }
  const previous = existsSync(prefix + 'calibrated.json') ? input(prefix + 'calibrated.json') : [],
    cache = new Map(previous.map((x) => [x.key, x]));
  const calibrated = [];
  for (const c of candidates.filter(
    (c) =>
      c.summary.batch >= 60 ||
      (c.summary.pairs >= 2 &&
        gap(c.summary.releaseRate, c.summary.targetRate) <= 0.008 &&
        c.summary.longestUnique <= 9),
  ))
    if (!options.includes(c)) options.push(c);
  for (const c of options) {
    if (cache.has(c.key)) {
      calibrated.push(cache.get(c.key));
      continue;
    }
    const level = { ...base, queue: c.queue },
      seed = c.summary.seed + 9238;
    const analysis = await analyzeLevel(
      level,
      { branchBudget: 2500, totalBudget: 550000, runs: 10, seed: 3001 },
      { path: c.path },
    );
    if (analysis.score.value === null) continue;
    const rate = simulatePolicies(level, seed, 500, ['release-slots'])[0];
    let n = 0,
      max = 0;
    for (const d of analysis.decisions) {
      n = d.uniqueCorrect ? n + 1 : 0;
      max = Math.max(max, n);
    }
    const summary = {
      ...c.summary,
      score: analysis.score.value,
      coverage: analysis.branches.coverage,
      longestUnique: max,
      unique: analysis.branches.uniqueCorrectNodes,
      releaseRate: rate.winRate,
      releaseWins: rate.wins,
      rankSeed: seed,
      rankRuns: rate.runs,
    };
    calibrated.push({ ...c, summary });
    write(prefix + 'calibrated.json', [...cache.values(), ...calibrated.filter((x) => !cache.has(x.key))]);
  }
  write(prefix + 'calibrated.json', [...cache.values(), ...calibrated.filter((x) => !cache.has(x.key))]);
  console.log(
    order,
    calibrated.map(({ summary: r }) => [r.score, r.releaseWins, r.longestUnique, r.pairs]).slice(0, 5),
  );
} else {
  const pools = orders.map((n) => input(root + '/search/' + idFor(n) + '-calibrated.json'));
  let beam = [{ chain: [], penalty: 0 }];
  for (const pool of pools) {
    const next = [];
    for (const c of pool) {
      if (c.summary.pairs < 2 || c.summary.longestUnique > 9) continue;
      let best = null;
      for (const p of beam) {
        const prev = p.chain.at(-1)?.summary;
        if (prev && (c.summary.score <= prev.score || c.summary.releaseRate > prev.releaseRate)) continue;
        const jump = prev ? c.summary.score - prev.score : 0;
        const penalty = p.penalty + metric(c.summary) + (prev ? 0.6 * Math.max(0, 3 - jump) : 0);
        if (!best || penalty < best.penalty) best = { chain: [...p.chain, c], penalty };
      }
      if (best) next.push(best);
    }
    beam = next;
  }
  if (!beam.length)
    throw Error('No strictly increasing playable five-level cohort; continue the training search.');
  const selected = beam.sort((a, b) => a.penalty - b.penalty)[0],
    record = [];
  if (requested === 'plan') {
    console.table(
      selected.chain.map((c, i) => ({
        id: idFor(orders[i]),
        score: c.summary.score,
        rate: c.summary.releaseRate,
        pairs: c.summary.pairs,
        uniqueRun: c.summary.longestUnique,
      })),
    );
    process.exit(0);
  }
  for (const [i, c] of selected.chain.entries()) {
    const id = idFor(orders[i]),
      old = prior(id),
      level = { ...old.level, queue: c.queue };
    const proof = await createProof(level, c.path),
      entry = { ...old, level, proof, version: old.version + 1 };
    assert(await verifyProof(entry));
    const metrics = {
      ...c.summary,
      fingerprint: proof.fingerprint,
      baseline: '6766243',
      baselineFingerprint: old.proof.fingerprint,
    };
    write(root + '/selected/' + id + '.json', entry);
    write(root + '/search/' + id + '-selected.json', metrics);
    record.push({ id, ...metrics });
  }
  write(root + '/search/cohort.json', {
    rule: 'Strictly increasing V1 scores and non-increasing training release-policy win rates; keep 2–3 legal atomic pairs, balanced four lanes and a bounded unique-decision run. Rank by fixed sample score, policy-rate band and recoverable choices.',
    selectionSeedNote: '30071001 + order*65537 + 9238; 500 independent ranking runs',
    penalty: selected.penalty,
    selected: record,
  });
  console.table(
    record.map((r) => ({
      id: r.id,
      score: r.score,
      target: r.targetScore,
      wins: r.releaseWins,
      runs: r.rankRuns,
      pairs: r.pairs,
      uniqueRun: r.longestUnique,
    })),
  );
}
