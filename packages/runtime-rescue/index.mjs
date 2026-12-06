import {rulesForLevel,initialQueue} from '../visible-bonds/index.mjs';
import {indexQueueBonds,checkedActivation} from './queue-bonds.mjs';
import {assertLevel} from '../visible-bonds/protocol.mjs';
import {confirmCaptures} from '../../game/capture-animation.mjs';

const clone = value => structuredClone(value);
const check = (ok, message) => {if (!ok) throw Error(message);};
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const ballId = value => integer(value, 1, 2147483647);
const dense = value => Array.isArray(value) && Array.from({length:value.length}, (_, index) => Object.hasOwn(value, index)).every(Boolean);

/** Occupied logical balls across both areas, excluding visual departures. */
export const live = state => [...state.slots, ...state.rescueSlots].filter(ball => ball && ball.n > 0);

export function runtimeFor(level) {
  assertLevel(level);
  return rulesForLevel(level);
}

export function initialRuntime(level) {
  assertLevel(level);
  return {...(level.board.width===level.board.height?{}:{width:level.board.width,height:level.board.height}),grid:level.board.cells.slice(), queue:initialQueue(level), slots:Array(5).fill(null), rescueSlots:[null,null], completed:[], extraMode:0, bondsActivated:0, bondTrySignature:'', serial:0};
}

function assertBoard(grid,width=Math.sqrt(grid?.length),height=width) {
  check(dense(grid) && integer(width,1,64) && integer(height,1,64) && grid.length===width*height && grid.every(value => integer(value, -1, 5)), '运行像素必须为宽高均在1至64以内及有效颜色索引');
}

function assertAreas(state) {
  check(dense(state.slots) && [5,6].includes(state.slots.length) && dense(state.rescueSlots) && state.rescueSlots.length === 2, '救援运行槽位结构无效');
}

function assertBall(ball, {allowZero = false} = {}) {
  check(object(ball) && ballId(ball.id) && integer(ball.c, 0, 5) && integer(ball.n, allowZero ? 0 : 1, 12), '球ID、颜色或容量无效');
  check(ball.bond === undefined || ballId(ball.bond), '绑定球ID无效');
  check(ball.serial === undefined || integer(ball.serial), '捕捉球选择时序无效');
  check(ball.ready === undefined || typeof ball.ready === 'boolean', '捕捉球到达状态无效');
  check(ball.running === undefined || typeof ball.running === 'boolean', '捕捉球动画状态无效');
  check(ball.display === undefined || integer(ball.display, 0, 12), '捕捉球显示容量无效');
}

/**
 * Persistent runtimes contain only positive-capacity balls. A visual projection
 * may temporarily retain a completed ball until its departure animation ends.
 * Broken bond references remain inspectable; planRescue excludes every affected
 * candidate rather than silently deleting references or inventing completion.
 */
export function assertRuntime(state, {allowCompletedSlots = false} = {}) {
  check(object(state), '救援运行状态无效');
  assertBoard(state.grid,state.width,state.height);
  assertAreas(state);
  check(dense(state.queue) && state.queue.length === 4 && state.queue.every(column => dense(column) && column.length <= 1000), '运行队列必须包含四个有效列');
  check(dense(state.completed) && state.completed.length <= 4000 && state.completed.every(ballId) && new Set(state.completed).size === state.completed.length, '已完成球记录无效');
  check(integer(state.serial) && integer(state.extraMode, 0, 2) && integer(state.bondsActivated, 0, 3) && typeof state.bondTrySignature === 'string' && state.bondTrySignature.length <= 200000, '运行时序或规则字段无效');
  check(state.slots.length === 5 ? state.extraMode === 0 : state.extraMode > 0, '临时第六槽状态不一致');
  const ids = new Set(), completed = new Set(state.completed), counts = Array(6).fill(0);
  for (const value of state.grid) if (value >= 0) counts[value]++;
  function inspect(ball, area) {
    assertBall(ball, {allowZero:area && allowCompletedSlots});
    if (ball.pendingBond!==undefined)
      check(!area && ballId(ball.pendingBond) && ball.bond===undefined,'Invalid pending bond in runtime');
    check(!ids.has(ball.id), '运行球ID重复');
    check(!completed.has(ball.id) || area && allowCompletedSlots && ball.n === 0, '已完成球记录与当前球冲突');
    ids.add(ball.id);
    counts[ball.c] -= ball.n;
  }
  indexQueueBonds(state.queue);
  for (const ball of state.queue.flat()) inspect(ball, false);
  for (const ball of [...state.slots, ...state.rescueSlots]) {
    check(ball === null || object(ball), '捕捉槽必须为球或null');
    if (ball !== null) inspect(ball, true);
  }
  check(counts.every(count => count === 0), '救援状态六色容量不守恒');
  return state;
}

/** Record only original-engine confirmed ownership; both zones share ordering. */
export function confirmRuntime(rules, state) {
  check(state.grid?.length === rules.size * (rules.height??rules.size), '运行棋盘与共享引擎尺寸不一致');
  assertBoard(state.grid,rules.size,rules.height??rules.size);
  assertAreas(state);
  const all = [...state.slots, ...state.rescueSlots], ids = new Set();
  for (const ball of all) {
    check(ball === null || object(ball), '捕捉槽必须为球或null');
    if (!ball) continue;
    assertBall(ball, {allowZero:true});
    check(!ids.has(ball.id), '捕捉区和救援区球ID重复');
    ids.add(ball.id);
  }
  return confirmCaptures(rules, state.grid, all).map(event => ({
    ...event,
    zone:event.slot < state.slots.length ? 'normal' : 'rescue',
    slot:event.slot < state.slots.length ? event.slot : event.slot - state.slots.length
  }));
}

/** Stable snapshot projection; does not mutate the animated client state. */
export function settleRuntime(rules, source) {
  const state = clone(source);
  rules.syncBonds?.(state.queue,[...state.slots,...state.rescueSlots]);
  assertRuntime(state, {allowCompletedSlots:true});
  state.serial = Math.max(state.serial, ...[...state.slots, ...state.rescueSlots].filter(Boolean).map(ball => ball.serial ?? 0));
  for (const ball of live(state)) {ball.ready = true; ball.running = false;}
  const events = confirmRuntime(rules, state);
  for (const zone of ['slots', 'rescueSlots']) state[zone] = state[zone].map(ball => {
    if (ball?.n === 0) {
      if (!state.completed.includes(ball.id)) state.completed.push(ball.id);
      return null;
    }
    return ball ? {...ball, display:ball.n, running:false} : null;
  });
  reclaimExtraSlot(state);
  assertRuntime(state);
  return {state, events};
}

/** Stable-state verdict: rescue spaces are never queue-entry capacity. */
export function runtimeOutcome(rules, state) {
  assertRuntime(state, {allowCompletedSlots:true});
  return rules.outcome({a:state.grid, q:state.queue, ss:state.slots.filter(ball => ball && ball.n > 0)}, state.slots.length);
}

export function activateRuntimeBonds(rules, state, total) {
  rules.syncBonds?.(state.queue,[...state.slots,...state.rescueSlots]);
  if (state.rescueSlots.some(ball => ball && ball.n > 0)) return {activated:false, deferred:true, bondsActivated:state.bondsActivated, bondTrySignature:state.bondTrySignature, freshBondIds:[], proof:null, probeVisits:0};
  const all = [...state.slots, ...state.rescueSlots].filter(Boolean);
  const result = checkedActivation(rules,{
    grid:state.grid, queue:state.queue, slots:state.slots, total,
    bondsActivated:state.bondsActivated, bondTrySignature:state.bondTrySignature,
    done:state.done ?? false, active:state.active ?? all.filter(ball => ball.running).length,
    arrivals:state.arrivals ?? all.filter(ball => ball.ready === false).length,
    netBusy:state.netBusy ?? false
  });
  state.bondsActivated = result.bondsActivated;
  state.bondTrySignature = result.bondTrySignature;
  return result;
}

function reclaimExtraSlot(state) {
  if (state.slots.length === 6 && state.extraMode === 2 && !state.slots[5]) {
    state.slots.pop();
    state.extraMode = 0;
  }
}

function transfer(source, indices) {
  const state = clone(source);
  indices.forEach((index, rescueIndex) => {state.rescueSlots[rescueIndex] = state.slots[index]; state.slots[index] = null;});
  reclaimExtraSlot(state);
  return state;
}

export function planRescue(rules, state) {
  assertRuntime(state);
  check(!state.rescueSlots.some(Boolean), '救援区尚未清空');
  check(!live(state).some(ball => !ball.ready || ball.running) && !state.active && !state.arrivals && !state.netBusy, '请等待捕捉稳定');
  check(rules.nextCaptureSlot(state.grid, [...state.slots, ...state.rescueSlots]).kind === 'idle' && runtimeOutcome(rules, state) === 'lose', '只允许在稳定失败状态救援');
  const balls = state.slots.map((ball,index) => ({ball,index})).filter(item => item.ball).sort((a,b) => (a.ball.serial ?? 0) - (b.ball.serial ?? 0) || a.ball.id - b.ball.id || a.index - b.index);
  const occupied = new Map(live(state).map(ball => [ball.id, ball]));
  const queued = state.queue.flat(), all = [...occupied.values(), ...queued], completed = new Set(state.completed);
  for (let first = 0; first < balls.length; first++) for (let second = first + 1; second < balls.length; second++) {
    const pair = [balls[first], balls[second]], chosen = new Set(pair.map(item => item.ball.id));
    const invalid = pair.some(({ball}) => {
      // An apparently unbound ball targeted by a one-sided reference is also
      // affected by the broken binding; it cannot be selected as a free single.
      if (all.some(other => other.bond === ball.id && (ball.bond !== other.id || !occupied.has(other.id)))) return true;
      if (ball.bond === undefined) return false;
      if (ball.bond === ball.id || queued.some(other => other.id === ball.bond)) return true;
      const partner = occupied.get(ball.bond);
      return partner ? !chosen.has(partner.id) || partner.bond !== ball.id : !completed.has(ball.bond);
    });
    if (invalid) continue;
    const from = pair.map(item => item.index), next = transfer(state, from);
    // The used temporary sixth slot may disappear during transfer. Count only
    // the actual surviving normal slots when testing future bonded selection.
    if (!next.queue.some((_, column) => rules.selection(next.queue, next.slots, column))) continue;
    return {ids:pair.map(item => item.ball.id), from, signature:JSON.stringify(state)};
  }
  throw Error('没有可安全转移的两球组合：需保留绑定伙伴且转移后可继续选择');
}

export function applyRescue(rules, source, plan) {
  check(plan?.signature === JSON.stringify(source), '救援计划已过期');
  const expected = planRescue(rules, source);
  check(JSON.stringify(expected.ids) === JSON.stringify(plan.ids) && JSON.stringify(expected.from) === JSON.stringify(plan.from), '救援计划不符合确定性策略');
  const state = transfer(source, expected.from);
  assertRuntime(state);
  return state;
}
