import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRules } from '../packages/core/index.js';
import { legacyOracle, originalHtml, originalScript, plain } from './legacy-oracle.mjs';

const read = relative => JSON.parse(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'));
const manifest = read('../levels/index.json');
const levels = manifest.levels.map(entry => read('../levels/' + entry.file));
const stateOf = level => ({ a: level.board.cells.slice(), q: plain(level.queue), ss: [] });
const rulesOf = level => createRules({ size: level.board.width, levelIndex: level.rules.legacyLevelIndex, seed: level.generation.seed, bondMilestones: level.rules.bondMilestones });
const countByColor = values => Array.from({ length: 6 }, (_, color) => values.filter(v => v === color).length);
const capacityByColor = balls => Array.from({ length: 6 }, (_, color) => balls.filter(b => b && b.c === color).reduce((n, b) => n + b.n, 0));

test('immutable V0.22.9 backup has the supplied SHA-256', () => {
  assert.equal(crypto.createHash('sha256').update(originalHtml).digest('hex'), 'ed5456f2f7928eef7fd2f6f71a1fc6720a312991b0ba2d52a191b6bae2f1b182');
});

test('all 30 external JSON levels match independent original data and generation', async t => {
  assert.equal(levels.length, 30);
  assert.equal(new Set(manifest.levels.map(x => x.id)).size, 30);
  for (let i = 0; i < levels.length; i++) await t.test(`level ${i + 1}: pixels, palette, capacity, queue, solution and step replay`, () => {
    const level = levels[i], old = legacyOracle(i), rules = rulesOf(level);
    const pixels = plain(old.art(i));
    assert.equal(level.order, i + 1);
    assert.equal(level.rules.legacyLevelIndex, i);
    assert.equal(level.board.width, i >= 14 ? 28 : i >= 9 ? 26 : 22);
    assert.equal(level.board.height, level.board.width);
    assert.equal(level.name, old.levels[i]);
    assert.deepEqual(level.board.cells, pixels);
    assert.deepEqual(level.palette, plain(old.palettes[i]));
    assert.deepEqual(level.rules.bondMilestones, i < 3 ? [] : i === 3 ? [.25, .5] : [.25, .5, .7]);
    const oldGenerated = plain(old.generate(pixels, 20261124 + i, 2));
    const newGenerated = rules.generate(pixels, 20261124 + i, 2);
    assert.deepEqual(newGenerated, oldGenerated);
    assert.deepEqual(level.queue, oldGenerated.q);
    assert.deepEqual(level.referenceSolution.path, oldGenerated.proof.path);
    assert.deepEqual(countByColor(pixels), capacityByColor(level.queue.flat()));
    assert.ok(level.queue.flat().every(b => b.n > 0 && b.n <= (i === 0 ? 8 : 12)));
    let a = stateOf(level), b = stateOf(level);
    for (const column of oldGenerated.proof.path) {
      const before = plain(b);
      a = plain(old.advance(a, column));
      b = rules.advance(b, column);
      assert.ok(a && b, 'reference solution must remain selectable');
      assert.deepEqual(b, a);
      assert.equal(rules.outcome(b), old.outcome(a));
      assert.deepEqual(before.a.filter(v => v >= 0).length >= b.a.filter(v => v >= 0).length, true);
    }
    assert.equal(rules.outcome(b), 'win');
  });
});

test('capture direction: lowest, left tie, locked column, color blockers and capacity', () => {
  const old = legacyOracle(0, 20261124, 3), rules = createRules({ size: 3, levelIndex: 0 });
  const grid = [0, 0, 1, 0, 1, 0, 0, 0, 0];
  assert.equal(rules.nextColumnCapture(grid, 0), 6);
  assert.equal(rules.nextColumnCapture(grid, 0, 2), 8);
  const a = grid.slice();
  assert.equal(rules.consume(a, 0, 4), 4);
  assert.deepEqual(a, [-1, 0, 1, -1, 1, 0, -1, -1, 0]);
  const b = grid.slice();
  old.consume(b, 0, 4);
  assert.deepEqual(a, b);
  assert.equal(rules.exposed(grid, 3), false);
  assert.equal(rules.exposed(grid, 6), true);
  assert.equal(rules.exposedColorInColumn(grid, 1, 1), -1);
  assert.equal(rules.consume(a, 2, 99), 0);
});

test('all pure pixel branches match legacy over deterministic generated small boards', () => {
  const old = legacyOracle(0, 20261124, 4), rules = createRules({ size: 4, levelIndex: 0 });
  const random = rules.rng(43117);
  for (let trial = 0; trial < 250; trial++) {
    const a = Array.from({ length: 16 }, () => Math.floor(random() * 4) - 1);
    for (let i = 0; i < a.length; i++) assert.equal(rules.exposed(a, i), old.exposed(a, i));
    for (let color = 0; color < 3; color++) {
      for (let locked = -1; locked < 4; locked++) assert.equal(rules.nextColumnCapture(a, color, locked), old.nextColumnCapture(a, color, locked));
      const b = a.slice(), c = a.slice(), capacity = 1 + Math.floor(random() * 12);
      assert.equal(rules.consume(b, color, capacity), old.consume(c, color, capacity));
      assert.deepEqual(b, c);
    }
  }
});

test('bonded pair needs two exposed tops and two slots; queue shifts only selected columns', () => {
  const rules = createRules({ size: 2, levelIndex: 3 });
  const q = [[{ id: 1, c: 0, n: 1, bond: 3 }, { id: 2, c: 2, n: 1 }], [{ id: 3, c: 1, n: 1, bond: 1 }], [{ id: 4, c: 0, n: 1 }], []];
  const occupied = Array.from({ length: 4 }, (_, id) => ({ id: id + 10, c: 2, n: 1 }));
  assert.equal(rules.topPairColumns({ q, ss: occupied }, 0), null);
  assert.deepEqual(rules.topPairColumns({ q, ss: occupied.slice(1) }, 0), [0, 1]);
  assert.deepEqual(rules.topPairColumns({ q, ss: [] }, 1), [1, 0]);
  const hidden = plain(q); hidden[1].unshift({ id: 20, c: 2, n: 1 });
  assert.equal(rules.topPairColumns({ q: hidden, ss: [] }, 0), null);
  const before = { a: [-1, -1, 0, 1], q, ss: [] };
  const next = rules.advance(before, 0);
  assert.deepEqual(next.q.map(col => col.map(b => b.id)), [[2], [], [4], []]);
  assert.deepEqual(before.q, q);
  assert.equal(rules.outcome({ a: [-1], q: [[], [], [], []], ss: occupied }), 'win');
  assert.equal(rules.outcome({ a: [0], q: [[], [], [], []], ss: [] }), 'lose');
  assert.equal(rules.outcome({ a: [0], q, ss: [...occupied, { id: 15, c: 2, n: 1 }] }), 'lose');
});

test('grab is limited to visible rows, excludes lower bonded balls and respects capacity', () => {
  const rules = createRules({ size: 2, levelIndex: 3 });
  const q = [[{ id: 1, c: 0, n: 1 }, { id: 2, c: 0, n: 1 }, { id: 3, c: 0, n: 1, bond: 4 }, { id: 5, c: 0, n: 1 }], [{ id: 4, c: 0, n: 1, bond: 3 }], [], []];
  const ss = Array(5).fill(null);
  assert.deepEqual(rules.selection(q, ss, 0, 0), [{ c: 0, row: 0 }]);
  assert.equal(rules.selection(q, ss, 0, 1), null);
  assert.deepEqual(rules.selection(q, ss, 0, 1, true), [{ c: 0, row: 1 }]);
  assert.equal(rules.selection(q, ss, 0, 2, true), null);
  assert.equal(rules.selection(q, ss, 0, 3, true), null);
  assert.equal(rules.selection(q, Array(5).fill({ c: 0, n: 2 }), 0, 1, true), null);
});

test('actual pump order restarts at oldest selection, and honors arrival/running barriers', () => {
  const rules = createRules({ size: 2, levelIndex: 0 });
  const initial = { a: [0, -1, 1, -1], q: [[{ id: 3, c: 0, n: 1 }], [], [], []], ss: [{ id: 1, c: 0, n: 1, serial: 1 }, { id: 2, c: 1, n: 1, serial: 2 }] };
  const legacy = rules.advance(initial, 0);
  const runtime = rules.advanceRuntime(initial, 0);
  assert.deepEqual(legacy.ss.map(b => b.id), [1]);
  assert.deepEqual(runtime.ss.map(b => b.id), [3], 'oldest ball receives newly exposed color, matching original pump');
  assert.deepEqual(runtime.a, [-1, -1, -1, -1]);
  assert.deepEqual(rules.nextCaptureSlot([0], [{ c: 0, n: 1, serial: 2, ready: true }, { c: 1, n: 1, serial: 1, ready: false }]), { kind: 'waiting', index: 1 });
  assert.deepEqual(rules.nextCaptureSlot([0], [{ c: 0, n: 1, ready: true, running: true }]), { kind: 'running' });
});

test('dynamic binding activation matches original at thresholds and busy-state gates', () => {
  const index = 3, old = legacyOracle(index), level = levels[index], rules = rulesOf(level);
  const total = level.board.cells.filter(v => v >= 0).length;
  let state = stateOf(level), triggered = 0;
  for (const column of level.referenceSolution.path) {
    if (!rules.topPairColumns(state, column)) break;
    state = rules.advanceRuntime(state, column);
    const slots = [...plain(state.ss), ...Array(5 - state.ss.length).fill(null)];
    old.setState({ a: state.a.slice(), q: plain(state.q), ss: plain(slots) }, { total, bondsActivated: triggered });
    const expected = plain(old.activate());
    const queue = plain(state.q);
    const actual = rules.activateBonds({ grid: state.a, queue, slots, total, bondsActivated: triggered });
    assert.equal(actual.activated, expected.activated);
    assert.equal(actual.bondsActivated, expected.bondsActivated);
    assert.equal(actual.bondTrySignature, expected.bondTrySignature);
    assert.deepEqual(actual.freshBondIds, expected.freshBondIds);
    assert.deepEqual(queue, expected.q);
    if (actual.activated) { triggered++; break; }
  }
  assert.ok(triggered > 0, 'fixture reaches a real solvable diagonal binding');
  for (const block of [{ active: 1 }, { arrivals: 1 }, { netBusy: true }, { done: true }]) {
    const context = { grid: state.a, queue: plain(state.q), slots: Array(5).fill(null), total, bondsActivated: 0, ...block };
    assert.equal(rules.activateBonds(context).activated, false);
  }
});

test('net removes equal same-color capacity, preserves input, cleans orphan bonds for every strategy', () => {
  const old = legacyOracle(0, 20261124, 3), rules = createRules({ size: 3, levelIndex: 0 });
  const state = { a: Array(9).fill(0), q: [[{ id: 1, c: 0, n: 2, bond: 2 }, { id: 3, c: 0, n: 3 }], [{ id: 2, c: 1, n: 2, bond: 1 }], [{ id: 4, c: 0, n: 2 }], []], ss: [{ id: 5, c: 0, n: 2, display: 2 }, null, null, null, null] };
  for (let mode = 0; mode < 4; mode++) {
    old.setState(plain(state));
    const before = plain(state), expected = plain(old.rebalanceNetColor(0, 8, mode));
    const actual = rules.rebalanceNetColor(state.q, state.ss, 0, 8, mode);
    assert.deepEqual(actual, expected);
    assert.deepEqual(state, before);
    assert.equal(capacityByColor([...actual.q.flat(), ...actual.ss])[0], 1);
    for (const b of actual.q.flat()) if (b.bond) assert.ok(actual.q.flat().some(other => other.id === b.bond));
  }
  assert.equal(rules.rebalanceNetColor(state.q, state.ss, 0, 10), null);
  old.setState(plain(state)); old.random(1834);
  assert.deepEqual(rules.netTrial(state.a, 0, 12, rules.rng(1834)), plain(old.netTrial(0, 12)));
});

test('seeded full net plan matches original and preserves per-color conservation', () => {
  const level = levels[0], old = legacyOracle(0), rules = rulesOf(level), state = stateOf(level);
  const slots = Array(5).fill(null);
  const available = [...new Set(state.a.map((v, i) => v >= 0 && old.exposed(state.a, i) ? v : -1).filter(v => v >= 0))];
  old.setState({ ...state, ss: slots }); old.random(913);
  const expected = plain(old.findBalancedNetPlan(available));
  const actual = rules.findBalancedNetPlan(state.a, state.q, slots, available, rules.rng(913));
  assert.deepEqual(actual, expected);
  assert.ok(actual.pixels.length >= 1 && actual.pixels.length <= 15);
  const pixels = state.a.slice(); actual.pixels.forEach(i => { assert.equal(pixels[i], actual.color); pixels[i] = -1; });
  assert.deepEqual(countByColor(pixels), capacityByColor([...actual.queue.flat(), ...actual.slots]));
});

test('real solver distinguishes verified solutions, exhausted budget, and proven dead ends', () => {
  const rules = createRules({ size: 2, levelIndex: 0 });
  const state = { a: [-1, -1, 0, 1], q: [[{ id: 1, c: 0, n: 1 }], [{ id: 2, c: 1, n: 1 }], [], []], ss: [] };
  const solved = rules.solveLevel(state, { budget: 100 });
  assert.equal(solved.status, 'solved'); assert.equal(solved.verified, true);
  assert.equal(rules.validateSolution(state, solved.path).valid, true);
  assert.equal(rules.solveLevel(state, { budget: 1 }).status, 'budget');
  assert.equal(rules.solveLevel({ a: [0, -1, -1, -1], q: [[], [], [], []], ss: [] }, { budget: 10 }).status, 'unsolved');
  assert.equal(rules.validateSolution(state, [3]).reason, 'illegal-selection');
  assert.equal(rules.validateSolution(state, []).reason, 'incomplete');
  assert.equal(rules.validateSolution(state, [...solved.path, 0]).reason, 'trailing-actions');
});

test('changing JSON pixels and queue changes playable content without changing engine code', () => {
  const changed = plain(levels[0]);
  changed.board.cells.fill(-1); changed.board.cells[changed.board.cells.length - 1] = 4;
  changed.queue = [[{ id: 1, c: 4, n: 1 }], [], [], []];
  const rules = rulesOf(changed), initial = stateOf(changed);
  const proof = rules.solveLevel(initial, { budget: 20 });
  assert.equal(proof.status, 'solved'); assert.deepEqual(proof.path, [0]);
  assert.equal(rules.outcome(rules.advanceRuntime(initial, 0)), 'win');
});

test('legacy progress ordering defect is documented and independently reproducible', () => {
  const readPosition = originalScript.indexOf("const saved=JSON.parse(localStorage.getItem(SAVE_KEY)");
  const declarationPosition = originalScript.indexOf('const levels=');
  assert.ok(readPosition > 0 && readPosition < declarationPosition);
  assert.ok(fs.readFileSync(new URL('../docs/legacy-analysis.md', import.meta.url), 'utf8').includes('加载顺序缺陷'));
});

test('all 30 real solver proofs replay through original pump and original future bindings', async t => {
  const comparableSlots = slots => plain(slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0)).map(({id,c,n,bond})=>({id,c,n,...(bond ? {bond} : {})})));
  for (let i=0;i<levels.length;i++) await t.test(`level ${i+1}: actual runtime and binding replay`, () => {
    const level=levels[i], rules=rulesOf(level), old=legacyOracle(i);
    const initial=stateOf(level), total=initial.a.filter(v=>v>=0).length;
    const proof=rules.solveLevel(initial,{budget:5000});
    assert.equal(proof.status,'solved');assert.equal(proof.verified,true);
    old.setState({...plain(initial),ss:Array(5).fill(null)},{total});
    let current=stateOf(level),bondsActivated=0,bondTrySignature='';
    for(const column of proof.path){
      assert.equal(old.pickRuntime(column),true,'original client must allow solver action');
      const reference=plain(old.activate());
      current=rules.advanceRuntime(current,column);
      assert.ok(current);
      const binding=rules.activateBonds({grid:current.a,queue:current.q,slots:[...current.ss,...Array(5-current.ss.length).fill(null)],total,bondsActivated,bondTrySignature});
      bondsActivated=binding.bondsActivated;bondTrySignature=binding.bondTrySignature;
      assert.deepEqual(current.a,reference.a,'same pixels after original pump');
      assert.deepEqual(current.q,reference.q,'same queue and dynamically selected bonds');
      assert.deepEqual(comparableSlots(current.ss),comparableSlots(reference.ss),'same remaining balls in selection order');
      assert.equal(bondsActivated,reference.bondsActivated);
    }
    assert.equal(old.outcome({a:old.state().a,q:old.state().q,ss:old.state().ss.filter(Boolean)}),'win');
    assert.equal(rules.outcome(current),'win');
    assert.equal(rules.validateSolution(initial,proof.path).valid,true);
  });
});
