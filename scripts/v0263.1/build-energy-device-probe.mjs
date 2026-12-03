import {build} from 'esbuild';
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const dist=join(root,'wechat-minigame/dist');
const paid=process.argv.includes('--paid-six');
const recovery=paid||process.argv.includes('--recovery');
const out=resolve(root,paid?'../v0263.1-ios-paid-six/project':recovery?'../v0263.1-ios-energy-recovery/project':'../v0263.1-ios-energy-diagnostic/project');
const original=await readFile(join(dist,'game.js'));
assert.equal(createHash('sha256').update(original).digest('hex'),recovery?'0a9c4eedbd2063a8476bc078d849aa5d9b160b354df95b695a56ef25ebbc7414':'5781fc8c6d4bb980e09c2086be1d692a556d4004ee495bea5e2433897d837c60','Use the verified production V0.26.3.1 player');
const content=JSON.parse(await readFile(join(root,'wechat-minigame/generated/campaign.json'),'utf8'));
assert.equal(content.length,100);
const orders=Object.fromEntries(content.map(e=>[e.levelId,e.level.order]));
const prior=content.slice(0,5).map(({levelId,animalId})=>({levelId,animalId}));
const entry=paid
  ? "import {preparePaidHost} from './scripts/v0263.1/paid-energy-fixture.mjs';export const host=preparePaidHost(wx,"+JSON.stringify(prior)+");"
  : "const host=wx;";
const bundled=await build({absWorkingDir:root,globalName:paid?'paidFixture':undefined,stdin:{contents:
  entry+"import {installProbe} from './scripts/v0263.1/energy-device-probe.mjs';installProbe(host,"+JSON.stringify(orders)+","+paid+");",
  resolveDir:root},bundle:true,format:'iife',target:'es2018',write:false,minify:true});
await mkdir(out,{recursive:true});
await cp(dist,out,{recursive:true,filter:path=>!path.endsWith('project.private.config.json')});
const prefix=Buffer.from(bundled.outputFiles[0].text+(paid?'\n;(function(wx){\n':'\n'));
await writeFile(join(out,'game.js'),Buffer.concat([prefix,original,Buffer.from(paid?'\n})(paidFixture.host);':'')]));
assert.deepEqual((await readFile(join(out,'game.js'))).subarray(prefix.length,prefix.length+original.length),original);
console.log(out,'read-only diagnostic prefix',prefix.length,'bytes, original game entry verified byte for byte');
