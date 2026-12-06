// Construct a witnessed route from the original ball multiset before dealing its four lanes.
import { rulesForLevel } from '../../packages/visible-bonds/index.mjs';

export function pressureDeal(base, random) {
  const rules = rulesForLevel(base);
  const stock = base.queue
    .flat()
    .map((b) => ({ id: b.id, c: b.c, n: b.n }))
    .sort((a, b) => a.id - b.id);
  const plan = [];
  let state = {
    a: base.board.cells.slice(),
    q: [[], [], [], []],
    ss: [],
    bondsActivated: 0,
    bondTrySignature: '',
  };
  const look = 8 + Math.floor(random() * 40),
    maxLoad = random() < 0.5 ? 3 : 4;
  while (stock.length) {
    let best = -Infinity,
      bi = -1,
      bestNext;
    const tested = new Set();
    for (let i = 0; i < stock.length; i++) {
      const b = stock[i],
        key = b.c + '-' + b.n;
      if (tested.has(key)) continue;
      tested.add(key);
      const next = rules.advanceRuntime({ ...state, q: [[b], [], [], []] }, 0, 5);
      if (!next || next.ss.length >= 5) continue;
      const load = next.ss.length;
      // Retain a few waiting colours, but leave a usable slot for a blocker-clearing ball.
      const rank = -Math.abs(maxLoad - load) * 4 - 0.16 * i + (i < look ? 1 : 0) + random() * 6;
      if (rank > best) {
        best = rank;
        bi = i;
        bestNext = next;
      }
    }
    if (bi < 0) return null;
    plan.push(stock.splice(bi, 1)[0]);
    state = bestNext;
  }
  if (state.a.some((c) => c >= 0)) return null;
  const lanes = [[], [], [], []],
    lengths = base.queue.map((q) => q.length);
  for (const b of plan) {
    const eligible = [0, 1, 2, 3].filter((c) => lanes[c].length < lengths[c]);
    const min = Math.min(...eligible.map((c) => lanes[c].length));
    const near = eligible.filter((c) => lanes[c].length <= min + 2);
    const c = near[Math.floor(random() * near.length)];
    lanes[c].push(b);
  }
  return lanes;
}

export function placeWitnessedPairs(level, random, count, frames) {
  const q = level.queue,
    lookup = new Map();
  for (const frame of frames) for (const ball of frame.selected) lookup.set(ball.id, frame.step);
  const options = [];
  for (let col = 0; col < 3; col++)
    for (let r = 0; r < q[col].length; r++)
      for (const delta of [-1, 1]) {
        const a = q[col][r],
          b = q[col + 1][r + delta];
        if (!b) continue;
        const sa = lookup.get(a.id),
          sb = lookup.get(b.id);
        // The original solution must have encountered the top-two diagonal. Prefer pairs
        // whose two selections were originally near one another; re-solve after authoring.
        const canAppear = frames.some(({ state }) => {
          const ar = state.q[col].findIndex((x) => x.id === a.id),
            br = state.q[col + 1].findIndex((x) => x.id === b.id);
          return (ar === 0 && br === 1) || (ar === 1 && br === 0);
        });
        if (!canAppear) continue;
        options.push({ a, b, order: Math.min(sa, sb), rank: Math.abs(sa - sb) + random() * 10 });
      }
  options.sort((a, b) => a.rank - b.rank);
  const placed = [];
  for (const p of options) {
    if (p.a.bond || p.b.bond || placed.some((t) => Math.abs(t - p.order) < 4)) continue;
    p.a.bond = p.b.id;
    p.b.bond = p.a.id;
    placed.push(p.order);
    if (placed.length === count) return true;
  }
  return false;
}
