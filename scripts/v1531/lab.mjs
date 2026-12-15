/**
 * Generate the isolated, offline WeChat rank ordering check. The simulator
 * runs the same open-data source as the app with a memory-only API object.
 *
 * node scripts/v1531/lab.mjs <review-root>/rank-lab
 * stdout is the local smoke result, never a WeChat compile/device record.
 */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {basename, join, resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'

const root = fileURLToPath(new URL('../../', import.meta.url))
const domain = join(root, 'wechat-minigame', 'ranking-open-data')
const dest = resolve(process.argv[2] || '.')
assert.equal(basename(dest), 'rank-lab', 'Target must be a separate rank-lab directory')
const read = path => readFileSync(path, 'utf8')
const digest = input => createHash('sha256').update(input).digest('hex')
const configPath = join(dest, '..', 'wechat-review', 'project.config.json')
const config = JSON.parse(read(configPath))
assert.equal(config.compileType, 'game')
assert.match(config.appid, /^wx[0-9a-f]{16}$/)
const files = new Map()
const json = obj => JSON.stringify(obj, null, 2) + '\n'
files.set('project.config.json', json({
  projectname: 'animal-catcher-stage53-r1-rank-lab',
  description: '口袋动物捕捉 · 好友榜跨设备本机模拟',
  appid: config.appid, compileType: 'game',
  setting: {es6: false, minified: false, urlCheck: true, uploadWithSourceMap: false},
  packOptions: {ignore: [{type: 'file', value: 'README.md'}], include: []}
}))
files.set('game.json', json({deviceOrientation: 'portrait', showStatusBar: false}))
for (const name of ['game.js', 'race.js', 'README.md']) {
  const script = read(new URL('./lab/' + name, import.meta.url))
  files.set(name, script)
}
const board = read(join(domain, 'index.js'))
assert.doesNotMatch(board, /\b(globalThis|GameGlobal|window|eval|Function)\b/)
files.set('board.js', "'use strict'\nmodule.exports = function(wx, setTimeout, clearTimeout) {\nconst __RANK_RELEASE__ = true;\n" + board + '\n}\n')
for (const match of board.matchAll(/require\(['"]\.\/([\w.-]+\.js)['"]\)/g)) {
  const dep = read(join(domain, match[1]))
  assert.doesNotMatch(dep, /\b(wx|globalThis|GameGlobal|window|require|eval|Function)\b/)
  assert(!files.has(match[1]), 'Duplicate lab filename')
  files.set(match[1], dep)
}
assert(files.has('geometry.js'))
mkdirSync(dest, {recursive: true})
for (const name of readdirSync(dest)) {
  assert(files.has(name) || name === 'project.private.config.json', 'Unexpected file in rank-lab: ' + name)
}
for (const [name, content] of files) writeFileSync(join(dest, name), content)

// Run the generated code in a local shell. Any attempt to reach a native
// platform service, including production writes, is an assertion failure.
const surface = new Set()
const canvas = {getContext: () => new Proxy({}, {
  get: (target, key) => target[key] || (() => {})
})}
let touch
const calls = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({windowWidth: 375, windowHeight: 667, pixelRatio: 2}),
  getMenuButtonBoundingClientRect: () => ({bottom: 52}),
  onTouchStart(fn) { touch = fn }
}
const platform = new Proxy(calls, {
  get(obj, key) {
    surface.add(key)
    assert(Object.hasOwn(obj, key), 'Forbidden wx access: ' + key)
    return obj[key]
  }
})
const modules = new Map()
function load(name) {
  assert.match(name, /^\.\/[\w.-]+\.js$/)
  const file = name.slice(2)
  assert(files.has(file))
  if (!modules.has(file)) {
    const mod = {exports: {}}
    const source = read(join(dest, file))
    const fn = runInNewContext('(function(module,require){\n' + source + '\n})',
      {wx: platform, setTimeout, clearTimeout}, {filename: file})
    fn(mod, load)
    modules.set(file, mod.exports)
  }
  return modules.get(file)
}
load('./game.js')
assert.equal(typeof touch, 'function')
await delay(20)
const {scenarios, modes, run} = load('./race.js')
const cases = []
for (const [index, scores] of scenarios.entries()) {
  for (let mode = 0; mode < scores.length; mode++) {
    const test = await run(index, mode)
    const trace = test.trace
    const first = trace.findIndex(t => t.op === 'landed')
    assert.equal(trace.slice(0, first).filter(t => t.op === 'queued').length, scores.length)
    assert(trace.slice(0, first).filter(t => t.op === 'read').every(t => t.rows === 0))
    assert.equal(first >= 0, true)
    assert.deepEqual(Array.from(trace.filter(t => t.op === 'exit'), t => t.name), Array.from(test.order))
    assert(!trace.some(t => t.op === 'blocked' || (t.name === 'R' && t.op === 'queued')))
    assert(trace.some(t => t.op === 'friend' && t.name === 'R'))
    cases.push({...test, orderLabel: modes[mode]})
  }
}
const failed = cases.filter(c => !c.ok).length
process.stdout.write(json({
  source: 'Node VM offline. No real WeChat accounts, simulator, devtools compilation or network.',
  sourceSHA256: digest(board), realPlatformSurfaceRequested: [...surface],
  generatedSHA256: Object.fromEntries([...files].map(([name]) => [name, digest(read(join(dest, name)))])),
  passed: cases.length - failed, failed, cases
}))
if (failed) process.exitCode = 1
