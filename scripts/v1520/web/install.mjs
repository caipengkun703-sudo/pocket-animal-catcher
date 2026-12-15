// Build an offline adapter beside the reviewed WeChat package. Never rewrite game.js.
import {copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync} from 'node:fs'
import {join, resolve, relative} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const here = fileURLToPath(new URL('.', import.meta.url))
const out = resolve(process.argv[2] || 'D:/AnimalCatcher/v120-stage5.2-review')
const source = join(out, 'wechat-review')
const web = join(out, 'web')
const game = JSON.parse(readFileSync(join(source, 'game.json')))
const js = readFileSync(join(source, 'game.js'), 'utf8')
const is53=js.includes('pocket.animals.53.r1:')
assert(is53||js.includes('pocket.animals.52.r1:'), 'The isolated review build is required')
assert(!game.openDataContext && !/adunit-[0-9a-f]{16}|XMLHttpRequest|\bfetch\s*\(|\bWebSocket\b/i.test(js))
const packs = {assets: {}}
for (const {name, root} of game.subpackages) {
  assert(/^gallery\d{2}$/.test(name) && root === name + '/')
  packs[name] = {}
}
for (const file of readdirSync(source, {recursive:true, withFileTypes:true})) {
  if (!file.isFile() || !file.name.endsWith('.bin')) continue
  const path = join(file.parentPath, file.name)
  const rel = relative(source, path).replaceAll('\\', '/')
  assert(/^(?:assets|gallery\d{2})\/(?:[\w-]+\/)*[\w-]+\.webp\.bin$/.test(rel), rel)
  packs[rel.split('/')[0]][rel] = readFileSync(path).toString('base64')
}
// Plain script tags work offline via file://. Load each gallery only on demand.
mkdirSync(web, {recursive:true})
for (const [name, files] of Object.entries(packs)) {
  writeFileSync(join(web, name + '.js'), 'Object.assign(window.stage52Textures,' + JSON.stringify(files) + ')\n')
}
for (const file of ['index.html', 'local.css', 'host.js']) {
  if(!is53) copyFileSync(join(here,file), join(web,file))
  else writeFileSync(join(web,file),readFileSync(join(here,file),'utf8').replace('STAGE 5.2','STAGE 5.3').replace('pocket.animals.52.r1:', 'pocket.animals.53.r1:'))
}
console.log({web, gameSha256:createHash('sha256').update(js).digest('hex'),
  textures:Object.fromEntries(Object.entries(packs).map(([k,v])=>[k, Object.keys(v).length]))})
