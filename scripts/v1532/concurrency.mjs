// Offline only. Execute the current open-domain handler inside the isolated VM.
// No wx SDK, login, real accounts, production storage or network is used.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { device, table, tick, pairs } from '../v1530/rank/harness.mjs'

const file = new URL('../../wechat-minigame/ranking-open-data/index.js', import.meta.url)
const code = readFileSync(file, 'utf8')
const prefixes = { release: 'acf12_', trial: 'acf12t_', develop: 'acf12d_' }
const id = (i, env = 'release') => prefixes[env] + String(i).padStart(3, '0')
const expectedKeys = (env = 'release') => Array.from({ length: 112 }, (_, i) => id(i, env))
const expectedRelease = expectedKeys()
const historical = new Map([
  ['animal_collection_count_v1', 125], ['animal_collection_count_v2', 210],
  ['acr1_s209', 209], ['acr2_s208', 1]
])

// Independent reference via carryless multiplication and long division by X^4+X+1.
function product(a, b) {
  let v = 0
  for (let bit = 0; bit < 4; bit++) if (b & (1 << bit)) v ^= a << bit
  for (let bit = 6; bit >= 4; bit--) if (v & (1 << bit)) v ^= 19 << (bit - 4)
  return v
}
function footprint(n, env = 'release') {
  if (n >= 208) return [id(n - 99, env)]
  const cells = []
  for (let x = 0; x < 6; x++) cells.push(id(16 * x + ((n % 16) ^ product(n >> 4, x)), env))
  return [...cells, id(96 + (n >> 4), env)]
}
function client(store, name, hooks = {}, peers = []) {
  return device(store, name, { code, file, hooks, peers })
}
function send(d, n, type = 'sync', env = 'release') {
  d.postMessage({ channel: 'friend-ranking-v1', catalogTotal: 210, launchEnv: env,
    type, localCount: n, dpr: 1, width: 350, height: 480 })
}
function verifyQueries(events, env = 'release') {
  for (const e of events) {
    if (e.op === 'read' || e.op === 'list') {
      assert.deepEqual(e.keys.slice().sort(), expectedKeys(env), 'unexpected key list')
    }
    if (e.op === 'submit') {
      assert(e.batch.every(kv => kv.value === e.value))
      assert.deepEqual(e.batch.map(row => row.key).sort(), footprint(Number(e.value), env))
    }
  }
}
// Represent the 112-key list by one label after asserting that it matched exactly.
function trace(store) {
  verifyQueries(store.events)
  return store.events.map(e => e.keys ? { ...e, keys: 'releaseKeys' } : e)
}
function snapshot(n) {
  return new Map(footprint(n).map(k => [k, n]))
}
function synthetic(fields, openid = 'peer') {
  return { openid, nickname: openid, KVDataList: pairs(fields, expectedRelease) }
}

// Fresh friend account with its own 0 record. The list response intentionally
// contains only the synthetic target so its displayed score is unambiguous.
async function observer(fields) {
  const own = table()
  own.fields = snapshot(0)
  const copy = new Map(fields)
  const d = client(own, 'cold-reader', {
    list(o) { o.success({ data: [synthetic(copy)] }) }
  })
  send(d, 0, 'show')
  await tick()
  const labels = d.texts.filter(t => /^\d+ 只$/.test(t))
  assert(labels.every(t => t === labels[0]))
  assert.equal(d.writes().length, 0)
  assert.equal(own.events.filter(e => e.op === 'list').length, 1)
  verifyQueries(own.events)
  return { score: labels.length ? parseInt(labels[0]) : null, canvas: d.texts.slice() }
}

export async function progression() {
  const s = table()
  s.fields = new Map(historical)
  const one = client(s, 'one')
  const rows = []
  for (let n = 0; n <= 210; n++) {
    const start = s.events.length
    send(one, n)
    await tick()
    const first = s.events.slice(start)
    const writes = first.filter(e => e.op === 'submit')
    assert.equal(writes.length, 1)
    const keys = writes[0].batch.map(r => r.key).sort()
    assert.deepEqual(keys, footprint(n))
    assert(keys.every(k => Number(s.fields.get(k)) === n))
    send(one, n)
    await tick()
    const events = s.events.slice(start)
    assert.equal(events.filter(e => e.op === 'submit').length, 1)
    assert(!events.some(e => e.op === 'list'))
    assert(s.fields.size <= 128)
    const cold = await observer(s.fields)
    assert.equal(cold.score, n)
    rows.push({ n, keys, cold: cold.score, queriesIncludingRepeat: events.filter(e => e.op === 'read').length,
      usedNewKeys: s.fields.size - historical.size })
  }
  assert.equal(one.timers.size, 0)
  verifyQueries(s.events)
  assert.equal(s.fields.size - historical.size, 112)
  for (const [k, v] of historical) assert.equal(s.fields.get(k), v)
  let compared = 0, intersecting = 0, maxOverlap = 0, coverable = 0
  for (const r of rows) {
    const covering = new Map()
    for (const lower of rows.slice(0, r.n)) {
      const shared = r.keys.filter(k => lower.keys.includes(k))
      assert(shared.length <= (r.n >= 208 ? 0 : 1))
      for (const k of shared) if (!covering.has(k)) covering.set(k, lower.n)
      compared++
      if (shared.length) intersecting++
      maxOverlap = Math.max(maxOverlap, shared.length)
    }
    // Each lower value covers at most one cell. If every cell has a lower
    // witness these distinct seven witnesses form an exact cover.
    if (covering.size === r.keys.length) {
      r.firstLowerCover = [...covering.values()].sort((a, b) => a - b)
      assert.equal(new Set(r.firstLowerCover).size, 7)
      coverable++
    }
  }
  return { rows, uniqueKeys: s.fields.size - historical.size, writes: one.writes().length,
    repeated: rows.length, compared, intersecting, maxOverlap, coverable,
    noLowerCover: rows.length - coverable, historicalFieldsUnchanged: historical.size }
}
function* permutations(list) {
  if (!list.length) yield []
  for (let i = 0; i < list.length; i++) {
    for (const tail of permutations(list.filter((_, j) => j !== i))) yield [list[i], ...tail]
  }
}

async function race(values, order, expected = Math.max(...values)) {
  const s = table()
  const actors = values.map((_, i) => client(s, 'device-' + i))
  s.defer = true
  values.forEach((score, i) => send(actors[i], score))
  await tick()
  assert.equal(s.pending.length, values.length)
  const snapshots = s.events.filter(e => e.op === 'read')
  assert.equal(snapshots.length, values.length)
  assert(snapshots.every(e => e.snapshot.length === 0))
  const high = Math.max(...values)
  const timeline = []
  for (const i of order) {
    s.release('device-' + i)
    await tick()
    send(actors[i], 0, 'suspend')
    await tick()
    assert.equal(actors[i].timers.size, 0)
    timeline.push({ writer: i, commitThenExit: values[i], maximum: Math.max(...s.fields.values()),
      survivingHighKeys: [...s.fields.values()].filter(v => Number(v) === high).length })
  }
  assert.equal(s.pending.length, 0)
  assert.equal(s.events.filter(e => e.op === 'submit').length, values.length)
  assert(!s.events.some(e => e.op === 'list'))
  const cold = await observer(s.fields)
  assert.equal(cold.score, expected)
  assert.equal(timeline.at(-1).maximum, cold.score)
  return { values, order, timeline, cold, high, preserved: high === cold.score, events: trace(s) }
}

export async function races() {
  const results = []
  for (const values of [[175,150], [126,125], [176,175], [210,209], [208,207], [175,175],
    [175,150,126], [124,98,95], [124,115,100,9,3]]) {
    for (const order of permutations(values.map((_, i) => i))) {
      results.push(await race(values, order))
    }
  }
  return results
}

export async function boundaries() {
  const run = values => race(values, values.map((_, i) => i))
  const lower = [2,3,4,5,11,12,112]
  const sixLate = await run([124, ...lower.slice(0, 6)])
  assert.equal(sixLate.timeline.at(-1).survivingHighKeys, 1)
  const sevenLate = await race([124, ...lower], [0,1,2,3,4,5,6,7], 112)
  const formerHigh = await race([175,1,2,5,8,11,15,160], [0,1,2,3,4,5,6,7], 160)
  const consecutive = await race([126,106,107,108,109,110,111,112], [0,1,2,3,4,5,6,7], 112)
  const ten = await run([210,209,208,207,175,150,125,124,115,100])
  return { sixLate, sevenLate, formerHigh, consecutive, ten }
}

// The write guard survives page changes in one domain instance. A timeout
// does not prove cancellation. Test separate outcomes for late, missing,
// and abandoned requests; a domain restart does not share the old lock.
export async function lateRequests() {
  const lower = [2,3,4,5,11,12,112]
  const s = table()
  const low = client(s, 'low')
  s.defer = true
  for (const value of lower) {
    send(low, value, 'show')
    await tick()
    await low.expire(8000)
    assert.equal(s.pending.length, 1)
    send(low, 0, 'suspend')
    await tick()
  }
  assert.equal(low.writes().length, 1)
  const high = client(s, 'high')
  s.defer = false
  send(high, 124)
  await tick()
  send(high, 0, 'suspend')
  send(low, 112, 'show')
  await tick()
  assert(low.texts.includes('124 只'))
  assert.equal(low.writes().length, 1)
  s.release('low')
  await tick()
  const guarded = { attempted: lower, writes: low.writes(), cold: (await observer(s.fields)).score,
    canvas: low.texts.slice(), events: trace(s) }
  assert.equal(guarded.cold, 124)

  const settled = []
  for (const ok of [true, false]) {
    const st = table()
    const d = client(st, 'retry')
    st.defer = true
    send(d, 25, 'show')
    await tick()
    await d.expire(8000)
    send(d, 100, 'show')
    await tick()
    await d.expire(8000)
    assert.equal(st.pending.length, 1)
    assert.equal(d.writes().length, 1)
    st.release('retry', ok)
    await tick()
    st.defer = false
    send(d, 100, 'show')
    await tick()
    assert.equal(d.writes().length, 2)
    assert(d.texts.includes('100 只'))
    assert.equal((await observer(st.fields)).score, 100)
    settled.push({ callback: ok ? 'success' : 'fail', writes: d.writes(), events: trace(st) })
  }

  const absent = []
  for (const landed of [true, false]) {
    const st = table()
    st.fields = snapshot(19)
    const d = client(st, 'lost', { write(o, batch) {
      if (landed) for (const kv of batch) st.fields.set(kv.key, Number(kv.value))
      // Deliberately never call success or fail.
    } })
    send(d, 125, 'show')
    await tick()
    await d.expire(8000)
    send(d, 125, 'show')
    await tick()
    await d.expire(8000)
    const sameScoreVisible = d.texts.includes('125 只')
    assert.equal(sameScoreVisible, landed)
    for (const n of [126, 175, 210]) {
      send(d, n, 'show')
      await tick()
      await d.expire(8000)
    }
    assert.equal(d.writes().length, 1)
    const cold = (await observer(st.fields)).score
    assert.equal(cold, landed ? 125 : 19)
    absent.push({ landed, sameScoreVisible, desired: 210, writes: d.writes(), cold, canvas: d.texts.slice(), events: trace(st) })
  }

  // Negative control: each reopened VM gets a new lock. This schedule
  // assumes requests may still commit after their original VM is gone.
  const reopened = table()
  reopened.defer = true
  for (const value of lower) {
    const old = client(reopened, 'low-' + value)
    send(old, value)
    await tick()
    await old.expire(8000)
    send(old, 0, 'suspend')
    await tick()
  }
  assert.equal(reopened.pending.length, 7)
  reopened.defer = false
  const top = client(reopened, 'high')
  send(top, 124)
  await tick()
  assert.equal(reopened.events.filter(e => e.device === 'high' && e.op === 'read').length, 2)
  assert.equal((await observer(reopened.fields)).score, 124)
  send(top, 0, 'suspend')
  const cold = []
  for (const n of lower) {
    reopened.release('low-' + n)
    await tick()
    cold.push((await observer(reopened.fields)).score)
  }
  assert.deepEqual(cold, [124,124,124,124,124,124,112])
  return { guarded, settled, absent, restarted: {
    lower, high: 124, cold, preserved: false, events: trace(reopened),
    assumption: 'Requests survive VM shutdown; platform behavior not verified.'
  } }
}

export async function capacity() {
  const results = []
  // Model an all-or-none refusal at 128 keys. This is NOT a claim about
  // WeChat's write transaction semantics, error codes or callback timing.
  for (const occupied of [0,16,17,18,19,20,125,128]) {
    const s = table()
    for (let i = 0; i < occupied; i++) s.fields.set('reserved_' + i, 1000 + i)
    let rejected = null
    const one = client(s, 'one', {
      write(o, batch) {
        const after = new Map(s.fields)
        for (const { key, value } of batch) after.set(key, Number(value))
        if (after.size > 128) {
          rejected = Number(batch[0].value)
          o.fail({ errMsg: 'simulated quota failure' })
        } else {
          s.fields = after
          o.success({})
        }
      }
    })
    const history = []
    for (let n = 0; n <= 210; n++) {
      send(one, n)
      await tick()
      history.push([n, s.fields.size, rejected === null])
      if (rejected !== null) break
    }
    verifyQueries(s.events)
    for (let i = 0; i < occupied; i++) assert.equal(s.fields.get('reserved_' + i), 1000 + i)
    assert(s.fields.size <= 128)
    const cold = await observer(s.fields)
    assert.equal(cold.score, rejected === null ? 210 : rejected === 0 ? null : rejected - 1)
    results.push({ occupied, finalUsed: s.fields.size, rejected, cold: cold.score, history })
  }
  return results
}
function cleanErrors(d) {
  assert.doesNotMatch(d.texts.join(''), /getFriendCloudStorage|UserCloudStorage|[Ee]rror|errno|查看诊断|acf12/)
  assert.equal(d.timers.size, 0)
}
export async function disruptions() {
  const records = []
  for (const fault of ['read', 'write', 'list', 'no-callback-before-commit', 'lost-callback-after-commit',
    'readback', 'partial', 'duplicate-callback']) {
    const s = table()
    s.fields = snapshot(19)
    let first = true, reads = 0
    const c = client(s, 'A', {
      read(o, rows) {
        reads++
        if (first && (fault === 'read' || (fault === 'readback' && reads === 2))) {
          o.fail({ errMsg: 'network timeout' })
        } else o.success({ KVDataList: rows })
      },
      write(o, batch) {
        if (first && fault === 'write') return o.fail({ errMsg: 'network offline' })
        if (first && fault === 'no-callback-before-commit') return
        const landed = first && fault === 'partial' ? batch.slice(0, 1) : batch
        for (const { key, value } of landed) s.fields.set(key, Number(value))
        s.trace('A', 'applied-keys', { landed })
        if (first && fault === 'lost-callback-after-commit') return
        o.success({})
        if (first && fault === 'duplicate-callback') o.success({})
      },
      list(o, data) {
        if (first && fault === 'list') o.fail({ errMsg: 'network timeout' })
        else o.success({ data })
      }
    })
    send(c, 175, 'show')
    await tick()
    await c.expire(8000)
    cleanErrors(c)
    const beforeRetry = { canvas: c.texts.slice(), cold: (await observer(s.fields)).score,
      highFields: footprint(175).filter(k => s.fields.get(k) === 175).length,
      writes: c.writes().length }
    if (fault !== 'duplicate-callback') assert.match(c.texts.join(''), /网络|失败/)
    assert.equal(beforeRetry.cold, ['read','write','no-callback-before-commit'].includes(fault) ? 19 : 175)
    if (fault === 'partial') assert.equal(beforeRetry.highFields, 1)
    first = false
    send(c, 175, 'show')
    await tick()
    cleanErrors(c)
    if (fault === 'no-callback-before-commit') {
      assert.equal(c.writes().length, 1)
      assert.equal((await observer(s.fields)).score, 19)
      const retry = client(s, 'new-instance')
      send(retry, 175, 'show')
      await tick()
      assert(retry.texts.includes('175 只'))
      assert.equal(retry.writes().length, 1)
      records.push({ fault, beforeRetry, afterReopen: c.texts.slice(), writes: c.writes().length,
        newInstance: retry.texts.slice(), events: trace(s) })
      continue
    }
    assert(c.texts.includes('175 只'))
    assert(footprint(175).every(k => s.fields.get(k) === 175))
    assert.equal(c.writes().length, ['write','partial'].includes(fault) ? 2 : 1)
    records.push({ fault, beforeRetry, afterReopen: c.texts.slice(), writes: c.writes().length, events: trace(s) })
  }
  {
    const s = table()
    let success
    const c = client(s, 'interrupted', {read(o) { success = o.success }})
    send(c, 210)
    await tick()
    send(c, 0, 'suspend')
    success({ KVDataList: [] })
    await tick()
    assert.equal(c.writes().length, 0)
    records.push({ fault: 'suspend-between-read-and-write', writes: 0, events: trace(s) })
  }
  {
    const s = table()
    s.defer = true
    const low = client(s, 'A')
    send(low, 150, 'show')
    await tick()
    await low.expire(8000)
    assert.equal(s.pending.length, 1)
    s.defer = false
    const high = client(s, 'B')
    send(high, 175)
    await tick()
    send(high, 0, 'suspend')
    s.release('A')
    await tick()
    assert.equal((await observer(s.fields)).score, 175)
    records.push({ fault: 'one-delayed-write-after-timeout', cold: 175, events: trace(s) })
  }
  return records
}

export async function environmentChecks() {
  const s = table()
  s.fields = new Map(historical)
  const results = []
  for (const [env, n] of [['release', 124], ['trial', 25], ['develop', 19]]) {
    const d = client(s, env)
    const start = s.events.length
    send(d, n, 'show', env)
    await tick()
    assert(d.texts.includes(n + ' 只'))
    cleanErrors(d)
    assert.equal(d.writes().length, 1)
    const stop = s.events.length
    send(d, 210, 'sync', env === 'trial' ? 'release' : 'trial')
    await tick()
    assert.equal(s.events.slice(stop).filter(e => e.op !== 'message').length, 0)
    verifyQueries(s.events.slice(start), env)
    results.push({ env, n, canvas: d.texts.slice(), written: footprint(n, env) })
  }
  for (const [k, v] of historical) assert.equal(s.fields.get(k), v)
  const closed = client(s, 'invalid')
  const start = s.events.length
  for (const launchEnv of [undefined,null,'','unknown','constructor','__proto__']) {
    closed.postMessage({channel:'friend-ranking-v1',type:'sync',catalogTotal:210,localCount:201,launchEnv})
  }
  for (const bad of [NaN, 1.2, 211, -1, '123']) send(closed, bad)
  await tick()
  assert(s.events.slice(start).every(e => e.op === 'message'))
  return { results, rejectedInvalidMessages: s.events.length - start }
}

export async function ties() {
  const s = table()
  s.fields = snapshot(175)
  const peers = [['B',snapshot(175)],['C',snapshot(126)],['C',snapshot(100)],
    ['old-only', historical],['wrong-field',new Map([[id(111),175]])]]
  const c = client(s,'tie',{},peers)
  send(c, 1, 'show')
  await tick()
  const first = c.texts.slice()
  assert.deepEqual(first.filter(t => /^第 \d 名$/.test(t)),['第 1 名','第 1 名','第 3 名'])
  assert(first.includes('我的排名：第1名'))
  assert(first.includes('已捕捉 1/210'))
  assert(!first.includes('wrong-field') && !first.includes('old-only'))
  send(c, 0, 'hide')
  peers[1][1] = snapshot(210)
  send(c, 1, 'show')
  await tick()
  assert.equal(s.events.filter(e => e.op === 'list').length, 2)
  assert(c.texts.includes('210 只') && c.texts.includes('我的排名：第2名'))
  assert.equal(c.writes().length, 0)
  verifyQueries(s.events)
  return { first, reopened: c.texts.slice(), events: trace(s) }
}

export async function run() {
  const progressionResult = await progression()
  const schedules = await races()
  const limits = await boundaries()
  const expired = await lateRequests()
  const quota = await capacity()
  const errors = await disruptions()
  const env = await environmentChecks()
  const board = await ties()
  const summary = {
    compared: progressionResult.compared, intersecting: progressionResult.intersecting,
    coverable: progressionResult.coverable, successfulOneShot: schedules.filter(x => x.preserved).length,
    fiveDeviceOrders: schedules.filter(x => x.values.length === 5).length,
    lateSix: limits.sixLate.cold.score, lateSeven: limits.sevenLate.cold.score,
    high175AfterSeven: limits.formerHigh.cold.score, consecutiveAgainst126: limits.consecutive.cold.score,
    sameDomainOnePending: expired.guarded.cold, crossRestartSevenTimedOut: expired.restarted.cold.at(-1),
    lostCallbackRetained: expired.absent.map(r => r.cold), tenDevices210: limits.ten.cold.score,
    capacity: quota.map(({occupied,rejected,cold}) => ({occupied,rejected,cold})),
    disruptions: errors.length
  }
  return {
    at: new Date().toISOString(), node: process.version,
    scope: 'Isolated VM running current handler. In-memory overwrites, synthetic clocks, synthetic peers. No SDK or network. No transaction or visibility guarantee inferred.',
    handlerSha256: createHash('sha256').update(code).digest('hex'),
    releaseKeys: expectedRelease, summary, progression: progressionResult, schedules, limits,
    expired, quota, errors, env, board
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = await run()
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n', {flag:'wx'})
  console.log(JSON.stringify(report.summary, null, 2))
}
