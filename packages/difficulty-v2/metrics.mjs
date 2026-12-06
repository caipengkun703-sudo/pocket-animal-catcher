import {context, legalOperations, replayPath, seededRandom, transition} from '../analysis/index.mjs';

const MAX_DELAY = 3;
const statuses = new Set(['solvable', 'unsolvable', 'failure', 'unknown']);
const wrong = status => status === 'failure' || status === 'unsolvable';

function stateKey(state) {
  // Within one level each queue is a suffix of its immutable input column. Only
  // active and pending bond references can change among its remaining balls.
  const queue = state.q.map(column => column.length + ':' + column
    .filter(ball => ball.bond || ball.pendingBond).map(ball => ball.id + '=' + (ball.bond ?? -ball.pendingBond)).join(',')).join(';');
  const slots = state.ss.map(ball => [ball.id, ball.c, ball.n, ball.serial, ball.bond ?? 0].join(':')).join(',');
  return String.fromCharCode(...state.a.map(value => value + 1)) + '|' + queue + '|' + slots
    + '|' + state.bondsActivated + '|' + state.bondTrySignature;
}

function boundedSet(map, key, value, limit) {
  // Eviction only costs computation. It never changes the legal set or the horizon.
  if (map.size >= limit) map.clear();
  map.set(key, value);
  return value;
}

/** A finite-horizon policy. Only terminal outcomes and stable slots/pixels are
 * evaluated. The proof, V1 decisions and full solver are unavailable to this policy.
 * The engine may itself run its mandatory guard when activating a dynamic bond. */
export function simulateLookahead(level, {seed = 20261130, runs = 1000, depth = 3} = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid lookahead seed');
  if (!Number.isInteger(runs) || runs < 1 || runs > 10000) throw Error('Invalid lookahead sample count');
  if (!Number.isInteger(depth) || depth < 2 || depth > 4) throw Error('Lookahead depth must be 2–4');
  const ctx = context(level), policies = new Map(), values = new Map(), root = ctx.initial;
  let simulatedEdges = 0, cacheHits = 0, dynamicProbeVisits = 0;
  function child(state, column) {
    const next = transition(ctx, state, column);
    simulatedEdges++;
    dynamicProbeVisits += next.probeVisits;
    return next;
  }
  function value(next, horizon) {
    if (next.status === 'win') return 1000000;
    const remaining = next.state.a.reduce((n, c) => n + Number(c >= 0), 0);
    // At a fixed horizon prefer survivable play, then headroom, then productive
    // capture. Bucket progress by one mean ball to avoid arbitrary pixel tie breaks.
    const progress = Math.floor((ctx.total - remaining) / meanCapacity);
    if (next.status === 'lose') return -1000000 - horizon * 10000 + progress;
    if (horizon === 0) return (5 - next.state.ss.length) * 10000 + progress;
    const key = horizon + '|' + stateKey(next.state);
    if (values.has(key)) { cacheHits++; return values.get(key); }
    let best = -Infinity;
    for (const op of legalOperations(ctx.rules, next.state)) {
      for (const column of op.initiators) {
        best = Math.max(best, value(child(next.state, column), horizon - 1));
        if (best === 1000000) break;
      }
      if (best === 1000000) break;
    }
    return boundedSet(values, key, best, 32000);
  }
  function policy(state) {
    const key = stateKey(state);
    if (policies.has(key)) { cacheHits++; return policies.get(key); }
    const grouped = [];
    let highest = -Infinity;
    for (const op of legalOperations(ctx.rules, state)) {
      const variants = [];
      let opBest = -Infinity;
      for (const column of op.initiators) {
        const next = child(state, column), rank = value(next, depth - 1);
        if (rank > opBest) { opBest = rank; variants.length = 0; }
        if (rank === opBest) variants.push({column, next});
      }
      if (opBest > highest) { highest = opBest; grouped.length = 0; }
      if (opBest === highest) grouped.push(variants);
    }
    return boundedSet(policies, key, grouped, 1800);
  }
  const meanCapacity = ctx.total / level.queue.flat().length;
  let wins = 0, totalSteps = 0, totalCaptured = 0;
  const policiesSeen = new Set(), winningPolicies = new Set(), witnesses = {};
  for (let trial = 0; trial < runs; trial++) {
    const trialSeed = (seed + Math.imul(trial + 1, 2654435761)) >>> 0;
    const random = seededRandom(trialSeed);
    let state = root, status = ctx.rules.outcome(root,5), path = '';
    while (status === 'play') {
      const alternatives = policy(state);
      const variants = alternatives[Math.floor(random() * alternatives.length)];
      const chosen = variants[Math.floor(random() * variants.length)];
      path += chosen.column;
      state = chosen.next.state;
      status = chosen.next.status;
    }
    totalSteps += path.length;
    totalCaptured += ctx.total - state.a.reduce((n, c) => n + Number(c >= 0), 0);
    policiesSeen.add(path);
    witnesses[status] ??= {trial, seed:trialSeed, path:Array.from(path, Number)};
    if (status === 'win') { wins++; winningPolicies.add(path); }
  }
  return {strategy:'lookahead', seed, runs, wins, winRate:wins/runs, depth,
    meanSteps:totalSteps/runs, meanProgress:totalCaptured/(ctx.total*runs),
    distinctPlayedColumnSequences:policiesSeen.size, distinctWinningColumnSequences:winningPolicies.size,
    simulatedEdges, dynamicProbeVisits, cacheHits, witnesses};
}

// For every target in a column count how many runs of OTHER colors lie below it.
// The board is measured in the same downward direction used by the core exposed rule.
function layersByColor(board, size) {
  const depths = Array.from({length:6}, () => []);
  const outerBlockers = Array.from({length:6}, () => new Set());
  for (let x = 0; x < size; x++) {
    let last = -1, runs = 0, bottom = -1;
    const ownRuns = Array(6).fill(0);
    for (let y = board.length/size-1; y >= 0; y--) {
      const c = board[y * size + x];
      if (c === -1) continue;
      if (bottom === -1) bottom = c;
      if (c !== last) { runs++; ownRuns[c]++; last = c; }
      depths[c].push(runs - ownRuns[c]);
      if (bottom !== c) outerBlockers[c].add(bottom);
    }
  }
  for (const group of depths) group.sort((a,b) => a-b);
  return {depths,outerBlockers};
}

function queueGate(state, outerBlockers) {
  const placed = new Map();
  state.q.forEach(column => column.forEach((ball,row) => placed.set(ball.id,row)));
  const nearest = Array(6).fill(Infinity);
  let skew = false;
  for (const column of state.q) column.forEach((ball,row) => {
    const partner = ball.bond ? placed.get(ball.bond) : 0;
    const prior = Math.max(row,partner);
    if (row === 0 && partner > 0) skew = true;
    nearest[ball.c] = Math.min(nearest[ball.c],prior);
  });
  let depth = 0;
  for (const waiting of state.ss) {
    const enablers = [...outerBlockers[waiting.c]].map(c => nearest[c]);
    const first = Math.min(...enablers);
    // The proven path guarantees that a waiting color has some way to reopen.
    // Count only identifiable queued blockers; an absent enabler is never Infinity points.
    if (Number.isFinite(first)) depth = Math.max(depth,first);
  }
  return {depth,skew};
}

// Conditional on an already proven wrong operation. An unknown branch is never
// promoted to a dead end based on this shallow traversal.
function delayedDepth(ctx, state, remaining) {
  const status = ctx.rules.outcome(state,5);
  if (status === 'win') throw Error('A classified wrong branch contains a winning path');
  if (status === 'lose' || remaining === 0) return 0;
  let longest = 0;
  for (const op of legalOperations(ctx.rules,state)) for (const column of op.initiators) {
    const next = transition(ctx,state,column);
    longest = Math.max(longest,1+delayedDepth(ctx,next.state,remaining-1));
    if (longest === remaining) return longest;
  }
  return longest;
}

export function measureEvidence(level, proofOrPath, v1Analysis, simulations, options = {}) {
  const path = Array.isArray(proofOrPath) ? proofOrPath : proofOrPath?.path;
  const {frames} = replayPath(level,path), ctx = context(level);
  if (v1Analysis.decisions.length !== path.length) throw Error('Decision evidence does not match the replay length');
  const decisions = {choiceNodes:0,uniqueCorrect:0,possibleUnique:0,wrong:0,unknown:0,operations:0,
    wrongExposure:[0,0],coverage:0,proofResolved:0};
  const pressure = {steps:path.length,highSteps:0,adjacentHighPairs:0,longestHighRun:0};
  const color = {selections:0,depthSum:0,blocked:0,layered:0,peakDepth:0};
  const queue = {steps:path.length,depthSum:0,blockedSteps:0,bondSkewSteps:0,peakDepth:0};
  const irreversibility = {wrong:0,delayed:0,unknown:0,tailDepthSum:0,maxDepth:MAX_DELAY};
  const diversity = {pathLength:path.length,choiceNodes:0,provenAlternativeOperations:0,unknownAlternativeOperations:0,
    logChoiceSum:0,logChoiceUpperSum:0,logLegalSum:0,provedPathLowerBound:1};
  let highRun = 0;
  for (let i=0;i<path.length;i++) {
    const state = frames[i].state, after = frames[i+1];
    const {depths,outerBlockers} = layersByColor(state.a,level.board.width);
    for (const ball of after.selected) {
      const depth = depths[ball.c][ball.n-1];
      if (depth === undefined) throw Error('Selected capacity exceeds remaining color in replay');
      color.selections++; color.depthSum += depth; color.blocked += Number(depth > 0);
      color.layered += Number(depth > 1); color.peakDepth=Math.max(color.peakDepth,depth);
    }
    const gate = queueGate(state,outerBlockers);
    queue.depthSum += gate.depth; queue.blockedSteps += Number(gate.depth>0);
    queue.bondSkewSteps += Number(gate.skew); queue.peakDepth=Math.max(queue.peakDepth,gate.depth);
    if (after.pressure.after>=4) {
      pressure.highSteps++;
      pressure.adjacentHighPairs += Number(highRun>0);
      highRun++; pressure.longestHighRun=Math.max(pressure.longestHighRun,highRun);
    } else highRun=0;

    const record=v1Analysis.decisions[i],ops=legalOperations(ctx.rules,state);
    const stored=new Map(record.operations.map(op=>[op.key,op.status]));
    if (record.step!==i || stored.size!==ops.length) throw Error('Stale decision record at '+i);
    let failed=0,unknown=0,solvable=0;
    for (const op of ops) {
      let status=stored.get(op.key);
      if (!statuses.has(status)) throw Error('Missing classification for legal move '+op.key);
      if (op.initiators.includes(path[i])) {
        if (wrong(status)) throw Error('Proved solution classified as wrong');
        if (status==='unknown') { decisions.proofResolved++; status='solvable'; }
      }
      if (status==='unknown') unknown++;
      else if (status==='solvable') solvable++;
      else {
        failed++;
        if (status==='unsolvable') {
          let depth=0;
          for (const col of op.initiators) {
            const next=transition(ctx,state,col);
            depth=Math.max(depth,delayedDepth(ctx,next.state,MAX_DELAY));
          }
          irreversibility.tailDepthSum+=depth;
          irreversibility.delayed+=Number(depth>0);
        }
      }
    }
    decisions.operations+=ops.length; decisions.wrong+=failed; decisions.unknown+=unknown;
    if (ops.length<2) continue;
    decisions.choiceNodes++;
    decisions.uniqueCorrect+=Number(solvable===1 && unknown===0);
    decisions.possibleUnique+=Number(solvable===1);
    decisions.wrongExposure[0]+=failed/(ops.length-1);
    decisions.wrongExposure[1]+=(failed+unknown)/(ops.length-1);
    diversity.logLegalSum+=Math.log2(ops.length);
    diversity.logChoiceSum+=Math.log2(solvable);
    diversity.logChoiceUpperSum+=Math.log2(solvable+unknown);
    diversity.provenAlternativeOperations+=solvable-1;
    diversity.unknownAlternativeOperations+=unknown;
  }
  decisions.wrongExposure=decisions.wrongExposure.map(sum=>decisions.choiceNodes?sum/decisions.choiceNodes:0);
  decisions.coverage=decisions.operations?1-decisions.unknown/decisions.operations:1;
  irreversibility.wrong=decisions.wrong;irreversibility.unknown=decisions.unknown;
  diversity.choiceNodes=decisions.choiceNodes;
  diversity.provedPathLowerBound+=diversity.provenAlternativeOperations;
  const lookahead=simulateLookahead(level,options);
  return {decisions,pressure,simulations,lookahead,irreversibility,color,queue,diversity};
}
