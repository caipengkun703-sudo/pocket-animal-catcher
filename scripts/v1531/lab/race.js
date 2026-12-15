'use strict'

// Every client gets a private copy of the real ranking closure. No native wx
// object, shared canvas, user identifier, cloud data or clock crosses into it.
const createBoard = require('./board.js')
const scenarios = [[175, 150], [126, 125], [176, 175], [210, 209], [125, 100, 99], [124, 98, 95]]
const modes = ['高分先写', '低分先写', '三机交错']
const nextTurn = () => new Promise(resolve => setTimeout(resolve, 0))

function client(db, name, readOnly = false) {
  let receive, serial = 0, gone = false
  const alarms = new Map()
  const words = []
  const noop = () => {}
  const pen = {
    fillText(text) { words.push(String(text)) },
    clearRect() { words.length = 0 },
    measureText: s => ({width: String(s).length * 12}),
    save: noop, restore: noop, beginPath: noop, moveTo: noop, arcTo: noop,
    arc: noop, closePath: noop, rect: noop, fill: noop, clip: noop, fillRect: noop, scale: noop
  }
  const canvas = {width: 350, height: 480, getContext: () => pen}
  function snapshot(keys) {
    return keys.filter(k => db.fields.has(k)).map(key => ({key, value: db.fields.get(key)}))
  }
  const host = {
    getSharedCanvas: () => canvas,
    onMessage(fn) { receive = fn },
    getUserInfo(o) { o.success({data: [{openId: 'memory'}]}) },
    getUserCloudStorage(o) {
      const rows = snapshot(o.keyList)
      db.trace.push({name, op: 'read', keys: o.keyList.length, rows: rows.length})
      o.success({KVDataList: rows})
    },
    getFriendCloudStorage(o) {
      const rows = snapshot(o.keyList)
      db.trace.push({name, op: 'friend', keys: o.keyList.length, rows: rows.length})
      o.success({data: [{openid: 'memory', nickname: '本机模拟账号', KVDataList: rows}]})
    },
    setUserCloudStorage(o) {
      if (readOnly || gone) {
        db.trace.push({name, op: 'blocked'})
        o.fail({errMsg: 'read only'})
        return
      }
      const rows = o.KVDataList.map(({key, value}) => ({key, value}))
      db.trace.push({name, op: 'queued', rows})
      if (db.pending.has(name)) throw Error('同一设备重复提交')
      db.pending.set(name, () => {
        // The table implements last writer wins per key. It does not know
        // which score is higher and it cannot perform a client-side repair.
        for (const {key, value} of rows) {
          if (typeof key !== 'string' || typeof value !== 'string') throw Error('非字符串托管数据')
          db.fields.set(key, value)
        }
        db.trace.push({name, op: 'landed', rows})
        // Model application exit upon persistence, even before a success callback.
        gone = true
        alarms.clear()
        db.trace.push({name, op: 'exit'})
      })
    }
  }
  createBoard(host, (fn, ms) => { alarms.set(++serial, {fn, ms}); return serial }, id => alarms.delete(id))
  return {
    send(localCount) {
      receive({channel: 'friend-ranking-v1', type: readOnly ? 'show' : 'sync',
        localCount, catalogTotal: 210, width: 350, height: 480, dpr: 1})
    },
    words
  }
}

async function run(index, mode) {
  const scores = scenarios[index]
  const devices = scores.map((_, i) => 'ABC'[i])
  const order = mode === 2 ? ['B', 'A', 'C'] : mode === 1 ? devices.slice().reverse() : devices
  if (order.length !== scores.length) throw Error('该场景需要三台设备')
  const db = {fields: new Map(), pending: new Map(), trace: []}
  devices.forEach((name, i) => client(db, name).send(scores[i]))
  await nextTurn()
  if (db.pending.size !== devices.length) throw Error('未建立并发写入，请核对调用记录')
  for (const name of order) {
    db.pending.get(name)()
    db.pending.delete(name)
  }
  const observer = client(db, 'R', true)
  observer.send(0)
  await nextTurn()
  const values = observer.words.filter(word => /^\d+ 只$/.test(word)).map(word => parseInt(word, 10))
  if (!db.trace.some(t => t.op === 'friend') || db.trace.some(t => t.op === 'blocked') ||
      values.length === 0 || values.some(n => n !== values[0])) {
    throw Error('只读设备未取得唯一有效榜单成绩')
  }
  const actual = values[0], expected = Math.max(...scores)
  return {index, mode, scores, order, actual, expected, ok: actual === expected,
    keys: db.fields.size, words: observer.words, trace: db.trace}
}

module.exports = {scenarios, modes, run}
