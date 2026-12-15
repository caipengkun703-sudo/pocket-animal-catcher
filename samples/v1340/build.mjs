import {join} from 'node:path'
import {readFileSync,writeFileSync} from 'node:fs'
import {model,validateSource,parse,baseline} from './model.mjs'
import assert from 'node:assert/strict'
import {basename} from 'node:path'
const root=process.argv[2]
assert.equal(basename(root),baseline)
validateSource(root)
const checked=model(root,parse(readFileSync(join(root,'reports/replay-210.json'))),{build:true})
console.log(JSON.stringify(checked))
writeFileSync(join(root,'reports/checks.json'),JSON.stringify(checked,null,2)+'\n')
