import {createRules as historicalRules,cloneState} from '../../core/index.js';
import {syncVisibleBonds,isDynamicGeometry,DIAGONAL_BOND_POLICY,canActivateDiagonal,canActivatePositions} from '../policy.mjs';
import {withVisibleQueue} from './legacy-kernel.js';

/** The optional visibility policy changes selection timing, never pixel settlement. */
export function createRules(config) {
  const {size,levelIndex,seed=20261124,bondPolicy}=config;
  const base=historicalRules(config);
  const {selection, nextCaptureSlot, settle, milestones}=base;
  const geometry=bondPolicy===DIAGONAL_BOND_POLICY ? canActivateDiagonal : canActivatePositions;
  const syncBonds=(queue,slots)=>syncVisibleBonds(queue,slots,geometry);
  const legacy=withVisibleQueue(base,syncBonds);

  /** Preserve milestone, choice ordering and search budget; skip reserved presets. */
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
    const signature = remaining + '|' + queue.map(col => col.map(b => b.id + ':' + (b.bond || (b.pendingBond ? -b.pendingBond : ''))).join(',')).join(';') + '|' + slots.map(b => b ? b.c + ':' + b.n : '_').join(',');
    if (signature === bondTrySignature) return result();
    bondTrySignature = signature;
    const candidates = [];
    for (let c = 0; c < 4; c++) for (const n of [c - 1, c + 1]) {
      if (n < 0 || n >= 4) continue;
      const a = queue[c]?.[0], b = queue[n]?.[1];
      if (a && b && a.id!==b.id && !a.bond && !a.pendingBond && !b.bond && !b.pendingBond &&
          isDynamicGeometry({column:c,row:0},{column:n,row:1})) candidates.push([a,b,c,n]);
    }
    const random = legacy.rng((seed + levelIndex * 17011 + bondsActivated * 947) >>> 0);
    for (let k = candidates.length - 1; k > 0; k--) {
      const j = Math.floor(random() * (k + 1));
      [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
    }
    for (const [a,b,column,neighbor] of candidates) {
      a.bond = b.id; b.bond = a.id;
      // Probe the proposed binding using the same pending-preset lifecycle.
      const proof = legacy.solve({ a: grid.slice(), q: queue, ss: slots.filter(Boolean).sort((x, y) => (x.serial ?? 0) - (y.serial ?? 0)) }, 20000, slots.length);
      probeVisits += proof.visits;
      if (proof.path) {
        if (queue[column][0]!==a || queue[neighbor][1]!==b || a.bond!==b.id || b.bond!==a.id)
          throw Error('Dynamic proposal changed position or mate during feasibility check');
        bondsActivated++;
        bondTrySignature = '';
        return result(true, [a.id, b.id], proof);
      }
      delete a.bond; delete b.bond;
    }
    return result();
  }

  /** One ordinary choice (a bonded pair is one atomic choice), then settle. */
  function advanceRuntime(initial, column, capacity = 5) {
    const selected = legacy.topPairColumns(initial, column, capacity);
    if (!selected) return null;
    const q=initial.q.map(col=>col.slice()), ss=initial.ss.slice();
    let serial=Math.max(0,...ss.map(ball=>ball.serial??0));
    for (const c of selected) ss.push({...q[c].shift(),serial:++serial,ready:true,running:false});
    // settle() clones the whole logical checkpoint, so promoting a preset never
    // mutates a sibling solver branch or a player's undo snapshot.
    const next=settle({...initial,q,ss});
    syncBonds(next.q,next.ss);
    return next;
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
      return state.a.join(',') + '|' + state.q.map(col => col.map(b => [b.id, b.c, b.n, b.bond || (b.pendingBond ? -b.pendingBond : 0)].join(':')).join(',')).join(';') + '|' + state.ss.map(b => [b.c, b.n].join(':')).join(',') + '|' + state.bondsActivated;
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

  return Object.freeze({ ...legacy, size, levelIndex, seed, bondPolicy, syncBonds, milestones: [...milestones], activateBonds, selection, nextCaptureSlot, settle, advanceRuntime, validateSolution, solveLevel });
}
