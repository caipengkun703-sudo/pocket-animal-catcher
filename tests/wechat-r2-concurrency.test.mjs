import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  progression, races, boundaries, lateRequests, capacity, disruptions, environmentChecks, ties
} from '../scripts/v1532/concurrency.mjs'

test('R2 · all scores 0–210, cold friend after each commit, duplicate suppression and all pair intersections', async () => {
  const seq = await progression()
  assert.equal(seq.rows.length, 211)
  assert.equal(seq.writes, 211)
  assert.equal(seq.repeated, 211)
  assert(seq.rows.every(r => r.cold === r.n && r.queriesIncludingRepeat === 3))
  assert.equal(seq.uniqueKeys, 112)
  assert.equal(seq.historicalFieldsUnchanged, 4)
  assert.equal(seq.compared, 22155)
  assert.equal(seq.intersecting, 9048)
  assert.equal(seq.maxOverlap, 1)
  assert.equal(seq.coverable, 180)
  assert.deepEqual(seq.rows[124].firstLowerCover, [2,3,4,5,11,12,112])
  assert(seq.rows.slice(208).every(r => !r.firstLowerCover && r.keys.length === 1))
})

test('R2 · independent devices exit before observation, all 120 permutations of 124,115,100,9,3', async () => {
  const cases = await races()
  assert.equal(cases.filter(c => c.values.length === 2).length, 12)
  assert.equal(cases.filter(c => c.values.length === 3).length, 12)
  const five = cases.filter(c => c.values.length === 5)
  assert.equal(new Set(five.map(c => c.order.join(','))).size, 120)
  assert(five.every(c => c.cold.score === 124))
  assert(cases.every(c => c.preserved))
  assert.deepEqual(five[0].timeline.map(t => t.survivingHighKeys), [7,6,6,6,5])
})

test('R2 · exact protection boundary, seven distinct lower writes reproduce a P0 regression, top slot stays independent', async () => {
  const {sixLate, sevenLate, formerHigh, consecutive, ten} = await boundaries()
  assert.equal(sixLate.timeline.at(-1).survivingHighKeys, 1)
  assert.equal(sixLate.cold.score, 124)
  assert.equal(sevenLate.timeline.at(-1).survivingHighKeys, 0)
  assert.equal(sevenLate.cold.score, 112)
  assert.equal(sevenLate.preserved, false)
  assert.equal(formerHigh.cold.score, 160)
  assert.equal(consecutive.cold.score, 112)
  assert.equal(ten.cold.score, 210)
})

test('R2 · one outstanding native write per VM, callback loss and cross-restart P0 negative control', async () => {
  const {guarded, settled, absent, restarted} = await lateRequests()
  assert.equal(guarded.writes.length, 1)
  assert.equal(guarded.cold, 124)
  assert.deepEqual(settled.map(r => [r.callback, r.writes.length]), [['success',2],['fail',2]])
  assert.deepEqual(absent.map(r => [r.sameScoreVisible, r.cold]), [[true,125],[false,19]])
  assert.equal(restarted.preserved, false)
  assert.deepEqual(restarted.cold, [124,124,124,124,124,124,112])
  assert.equal(restarted.events.filter(e => e.op === 'submit' && e.device.startsWith('low-')).length, 7)
})

test('R2 · synthetic 128-key cap blocks new scores without deleting other keys or forcing success', async () => {
  const runs = await capacity()
  assert.deepEqual(runs.map(r => [r.occupied, r.rejected, r.cold]), [
    [0,null,210], [16,null,210], [17,210,209], [18,209,208], [19,208,207], [20,192,191],
    [125,0,null], [128,0,null]
  ])
  assert(runs.every(r => r.finalUsed <= 128))
})

test('R2 · failed reads, writes and lists, missing, late and duplicate callbacks, partial commit and cancellation', async () => {
  const faults = await disruptions()
  assert.equal(faults.length, 10)
  const fault = name => faults.find(f => f.fault === name)
  assert.equal(fault('partial').beforeRetry.highFields, 1)
  assert.equal(fault('partial').writes, 2)
  assert.equal(fault('lost-callback-after-commit').writes, 1)
  assert.equal(fault('no-callback-before-commit').writes, 1)
  assert(fault('no-callback-before-commit').newInstance.includes('175 只'))
  assert.equal(fault('readback').writes, 1)
  assert.equal(fault('suspend-between-read-and-write').writes, 0)
  assert.equal(fault('one-delayed-write-after-timeout').cold, 175)
})

test('R2 · release, trial and development use disjoint keys, reject unknown environments and cross-environment messages', async () => {
  const r = await environmentChecks()
  assert.equal(r.rejectedInvalidMessages, 11)
  assert.deepEqual(r.results.map(entry => entry.env), ['release','trial','develop'])
  assert.equal(new Set(r.results.flatMap(entry => entry.written)).size, 21)
})

test('R2 · competition ranking 1,1,3, reject wrong keys and refresh on reopen', async () => {
  const board = await ties()
  assert(board.first.includes('我的排名：第1名'))
  assert(board.reopened.includes('我的排名：第2名'))
  assert(!board.reopened.includes('查看诊断'))
})
