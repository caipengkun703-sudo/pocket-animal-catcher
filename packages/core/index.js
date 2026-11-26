import { createLegacyKernel } from './legacy-kernel.js';

/** Copy the data model, never a DOM node or an animation handle. */
export function cloneState(state) {
  return {
    ...state,
    a: state.a.slice(),
    q: state.q.map(column => column.map(ball => ({ ...ball }))),
    ss: state.ss.map(ball => ({ ...ball })),
  };
}

/**
 * All per-level context is explicit. seed is the BASE game seed (20261124),
 * whereas generate's second argument remains the historical seed + levelIndex.
 */
export function createRules({ size, levelIndex, seed = 20261124, bondMilestones }) {
  if (!Number.isInteger(size) || size < 1 || size > 128) throw new RangeError('Invalid board size');
  if (!Number.isInteger(levelIndex) || levelIndex < 0) throw new RangeError('Invalid legacy level index');
  const legacy = createLegacyKernel({ size, levelIndex });
  const milestones = bondMilestones ?? (levelIndex < 3 ? [] : levelIndex === 3 ? [.25, .5] : [.25, .5, .7]);

  /** Exact stable-state binding decision from V0.22.9. Mutates queue bonds only. */
  function activateBonds(context) {
    const { grid, queue, slots, total, done = false, active = 0, arrivals = 0, netBusy = false } = context;
    let { bondsActivated = 0, bondTrySignature = '' } = context;
    let probeVisits = 0;
    const result = (activated = false, freshBondIds = [], proof = null) =>
      ({ activated, bondsActivated, bondTrySignature, freshBondIds, proof, probeVisits });
    if (!milestones.length || done || active || arrivals || netBusy || !total) return result();
    const remaining = grid.filter(v => v >= 0).length;
    const achieved = (total - remaining) / total;
    if (bondsActivated >= milestones.length || achieved < milestones[bondsActivated]) return result();
    const signature = remaining + '|' + queue.map(col => col.map(b => b.id + ':' + (b.bond || '')).join(',')).join(';') + '|' + slots.map(b => b ? b.c + ':' + b.n : '_').join(',');
    if (signature === bondTrySignature) return result();
    bondTrySignature = signature;
    const candidates = [];
    for (let c = 0; c < 4; c++) for (const n of [c - 1, c + 1]) {
      if (n < 0 || n >= 4) continue;
      const a = queue[c]?.[0], b = queue[n]?.[1];
      if (a && !a.bond && b && !b.bond) candidates.push([a, b]);
    }
    const random = legacy.rng((seed + levelIndex * 17011 + bondsActivated * 947) >>> 0);
    for (let k = candidates.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
    }
    for (const [a, b] of candidates) {
      a.bond = b.id; b.bond = a.id;
      // Deliberately retain the old safety probe, including its exact 20,000-node
      // budget, so a migration cannot silently create different binding pairs.
      const proof = legacy.solve({ a: grid.slice(), q: queue, ss: slots.filter(Boolean).sort((x, y) => (x.serial ?? 0) - (y.serial ?? 0)) }, 20000, slots.length);
      probeVisits += proof.visits;
      if (proof.path) {
        bondsActivated++;
        bondTrySignature = '';
        return result(true, [a.id, b.id], proof);
      }
      delete a.bond; delete b.bond;
    }
    return result();
  }

  /** Shares normal and grab-tool selection, including the two-free-slot rule. */
  function selection(queue, slots, column, row = 0, grabMode = false) {
    if (!Number.isInteger(column) || !Number.isInteger(row) || row < 0 || row > 2 || !queue[column]?.[row]) return null;
    if (row === 0) return legacy.topPairColumns({ q: queue, ss: slots.filter(Boolean).sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0)) }, column, slots.length)?.map(c => ({ c, row: 0 })) ?? null;
    return grabMode && !queue[column][row].bond && slots.some(x => !x) ? [{ c: column, row }] : null;
  }

  /**
   * Exact pump ordering, including arrival barriers. After EACH ball finishes,
   * scan again from the oldest selected ball, not from the next physical slot.
   */
  function nextCaptureSlot(grid, slots) {
    if (slots.some(ball => ball?.running)) return { kind: 'running' };
    const order = slots.map((ball, index) => ({ ball, index })).filter(x => x.ball)
      .sort((a, b) => (a.ball.serial ?? 0) - (b.ball.serial ?? 0));
    for (const { ball, index } of order) {
      if (!ball.ready) return { kind: 'waiting', index };
      if (grid.some((value, pixel) => value === ball.c && legacy.exposed(grid, pixel))) return { kind: 'capture', index };
    }
    return { kind: 'idle' };
  }

  /** Settle an animation-free model with the SAME scheduler as the client. */
  function settle(initial) {
    const state = cloneState(initial);
    state.ss = state.ss.map(ball => ({ ...ball, ready: true, running: false }))
      .sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0));
    for (;;) {
      const next = nextCaptureSlot(state.a, state.ss);
      if (next.kind !== 'capture') break;
      const ball = state.ss[next.index];
      ball.n -= legacy.consume(state.a, ball.c, ball.n);
      if (!ball.n) state.ss.splice(next.index, 1);
    }
    return state;
  }

  /** One ordinary choice (a bonded pair is one atomic choice), then settle. */
  function advanceRuntime(initial, column, capacity = 5) {
    const selected = legacy.topPairColumns(initial, column, capacity);
    if (!selected) return null;
    const state = cloneState(initial);
    let serial = Math.max(0, ...state.ss.map(ball => ball.serial ?? 0));
    for (const c of selected) state.ss.push({ ...state.q[c].shift(), serial: ++serial, ready: true, running: false });
    return settle(state);
  }

  // Compact solver slots preserve selection order. Null padding gives the old
  // binding safety probe the original capacity; null position only affects its
  // duplicate-attempt signature and never candidate ordering or probe rules.
  function activateState(state, total, capacity) {
    const slots = [...state.ss, ...Array(Math.max(0, capacity - state.ss.length)).fill(null)];
    const result = activateBonds({ grid: state.a, queue: state.q, slots, total, bondsActivated: state.bondsActivated ?? 0, bondTrySignature: state.bondTrySignature ?? '' });
    state.bondsActivated = result.bondsActivated;
    state.bondTrySignature = result.bondTrySignature;
    return result;
  }

  /** Stable-turn playback used to certify every path returned by solveLevel. */
  function validateSolution(initial, path, options = {}) {
    const { capacity = 5, total = initial.a.filter(v => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    let state = cloneState({ ...initial, bondsActivated });
    const events = [];
    let probeVisits = 0;
    for (let step = 0; step < path.length; step++) {
      if (legacy.outcome(state, capacity) === 'win') return { valid: false, reason: 'trailing-actions', step, state, events, probeVisits };
      const next = advanceRuntime(state, path[step], capacity);
      if (!next) return { valid: false, reason: 'illegal-selection', step, state, events, probeVisits };
      state = next;
      const binding = activateState(state, total, capacity);
      probeVisits += binding.probeVisits;
      if (binding.activated) events.push({ step, ids: binding.freshBondIds });
    }
    const valid = legacy.outcome(state, capacity) === 'win';
    return { valid, reason: valid ? 'win' : 'incomplete', step: path.length, state, events, probeVisits };
  }

  /**
   * Editor validation: actual pump settlement plus future dynamic bindings.
   * No consumable tools, no assumptions that a search cutoff proves impossible.
   * budget bounds runtime DFS states; the original bond probe has its own fixed
   * 20,000-node budget for EACH candidate and is counted separately.
   */
  function solveLevel(initial, options = {}) {
    const { budget = 5000, capacity = 5, total = initial.a.filter(v => v >= 0).length, bondsActivated = initial.bondsActivated ?? 0 } = options;
    if (!Number.isInteger(budget) || budget < 1) throw new RangeError('budget must be a positive integer');
    const seen = new Set();
    let visits = 0, probeVisits = 0, cut = false;
    const starting = cloneState({ ...initial, bondsActivated });
    function key(state) {
      return state.a.join(',') + '|' + state.q.map(col => col.map(b => [b.id, b.c, b.n, b.bond || 0].join(':')).join(',')).join(';') + '|' + state.ss.map(b => [b.c, b.n].join(':')).join(',') + '|' + state.bondsActivated;
    }
    function dfs(state) {
      const result = legacy.outcome(state, capacity);
      if (result === 'win') return [];
      if (result === 'lose') return null;
      if (++visits > budget) { cut = true; return null; }
      const signature = key(state);
      if (seen.has(signature)) return null;
      seen.add(signature);
      const moves = state.q.map((_, column) => {
        const next = advanceRuntime(state, column, capacity);
        return next ? { column, next } : null;
      }).filter(Boolean).sort((a, b) => a.next.ss.length - b.next.ss.length || a.column - b.column);
      for (const move of moves) {
        const activation = activateState(move.next, total, capacity);
        probeVisits += activation.probeVisits;
        const rest = dfs(move.next);
        if (rest) return [move.column, ...rest];
        if (cut) return null;
      }
      return null;
    }
    const path = dfs(starting);
    if (!path) return { path: null, visits, probeVisits, status: cut ? 'budget' : 'unsolved', verified: false };
    const replay = validateSolution(starting, path, { total, capacity, bondsActivated });
    if (!replay.valid) throw new Error('Internal error: solver path failed shared-rule replay');
    return { path, visits, probeVisits: probeVisits + replay.probeVisits, status: 'solved', verified: true, bondEvents: replay.events };
  }

  return Object.freeze({ ...legacy, size, levelIndex, seed, milestones: [...milestones], activateBonds, selection, nextCaptureSlot, settle, advanceRuntime, validateSolution, solveLevel });
}
