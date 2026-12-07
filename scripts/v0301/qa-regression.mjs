// Run the established full replay on an explicitly selected checkout and compare a real prior save.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,copyFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';

const revision=process.env.AC_QA_BASELINE??'31ea239b783567f0a3daeb240643908b518b61f9';
const [phase,checkout]=process.argv.slice(2);
assert(['baseline','final'].includes(phase),'Use baseline or final; an optional second argument selects the checkout.');
const root=resolve(checkout??'.');
const out=process.env.AC_QA_OUTPUT?resolve(process.env.AC_QA_OUTPUT):fileURLToPath(new URL('../../docs/v0301/qa/',import.meta.url));
await mkdir(out,{recursive:true});
const read=(p)=>readFile(join(root,p));
const json=async(p)=>JSON.parse(await read(p));
const get=(p)=>import(pathToFileURL(join(root,p)).href);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const put=(file,data)=>writeFile(join(out,file),JSON.stringify(data,null,2)+'\n');
const ok=result=>assert(result.ok,result.message);
process.chdir(root);
if(phase==='baseline')assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),revision);
const temp=await mkdtemp(join(tmpdir(),'pocket-v0301-replay-'));
let replay;
try{
  await copyFile(join(root,'docs/v0300-stage2/audit/baseline-levels.json'),join(temp,'baseline-levels.json'));
  execFileSync(process.execPath,['scripts/v0300/stage2-audit-levels.mjs','final'],{cwd:root,env:{...process.env,ZOO_AUDIT_OUT:temp},stdio:'inherit'});
  replay=JSON.parse(await readFile(join(temp,'final-levels.json')));
}finally{await rm(temp,{force:true,recursive:true});}
assert.equal(replay.count,125);assert.equal(replay.proofsPassed,125);assert.equal(replay.capacityPass,125);
const old=JSON.parse(execFileSync('git',['show',revision+':docs/v0300-stage2/audit/final-levels.json'],{maxBuffer:16_000_000}));
assert.deepEqual(replay.rows,old.rows);
const rows=replay.rows.map(r=>({order:r.order,levelId:r.levelId,animalId:r.animalId,proofFingerprint:r.fingerprint,
  proofSha256:r.proofSha256,proofSteps:r.pathLength,capacity:r.capacity,pixels:r.pixels,slots:r.slots,usesTools:r.tools,
  rescues:r.rescues,staticActivations:r.staticActivations,dynamicActivations:r.dynamicActivations,
  zooFlightOrigins:r.motion?.originsChecked??0,uniquePixelsInFlight:r.motion?.seenInFlight??0}));
const practiceFile='wechat-minigame/content/Tutorial-00.json';
const practice=await read(practiceFile);
assert.equal(sha(practice),sha(execFileSync('git',['show',revision+':'+practiceFile])));
await put(phase+'-levels.json',{baseline:revision,proofs:replay.proofsPassed,capacityChecks:replay.capacityPass,
  originalLevelProofsIdentical:125,practiceBytes:practice.length,practiceSha256:sha(practice),officialLevels:rows});
const {importTypeScript}=await get('scripts/v0300/difficulty-audit-save.mjs');
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const {practiceFlag}=await importTypeScript('wechat-minigame/src/capture-practice.ts');
const {readOfficialEntries}=await get('scripts/v0300/stage2-content.mjs');
const roster=await readOfficialEntries();
const art=new Map([...(await json('assets/cartoon-gallery/catalog.json')).animals,
  ...(await json('campaign/v0300/stage2/roster.json')).animals.map(a=>({...a,categoryId:'zoo',category:'动物园动物'}))].map(a=>[a.animalId,a]));
const stages=roster.map(e=>({...e,...Object.fromEntries(['name','categoryId','category','caption','displayNumber'].map(k=>[k,art.get(e.animalId)[k]]))}));
const now=Date.UTC(2026,11,7,4),clock=()=>now;
let serial=0;
const session=map=>new OperationsSession(stages,map,{catalogAnimals:stages,now:clock,makeId:()=>'v0301-'+phase+'-'+(++serial)});
const summarize=(s,storage)=>({
  challengeId:s.challenge?.id??null,levelId:s.challenge?.levelId??null,boardVersion:s.challenge?.version??null,
  runtimeSha256:s.challenge?sha(JSON.stringify(s.runtime)):null,completed:s.stats.completed,collected:s.stats.collected,
  inventory:s.stats.inventory,energy:s.getEnergy().value,
  preferences:[practiceFlag,'animal-catcher.wechat.preferences.music.v1','animal-catcher.wechat.preferences.sound.v1'].map(k=>[k,storage.get(k)]),
  claimedMilestones:s.getMilestones('zoo').filter(m=>m.status==='claimed').map(m=>m.id),
});
const frozen=join(out,'v0300-mid-zoo-121.json.gz'), e=roster[120], split=Math.floor(e.proof.path.length/2);
if(phase==='baseline'){
  const storage=new Map(JSON.parse(gunzipSync(await read('docs/v0300-stage2/audit/legacy-after-100.json.gz'))));
  const s=session(storage);
  for(const prior of roster.slice(100,120)){ok(s.start(prior.levelId));for(const c of prior.proof.path)ok(s.pick(c));assert.equal(s.outcome,'win');}
  const milestone=s.getMilestones('zoo').find(m=>m.status==='available');assert(milestone);ok(s.claimMilestone(milestone.id));
  ok(s.start(e.levelId));for(const c of e.proof.path.slice(0,split))ok(s.pick(c));
  const state=summarize(s,storage);assert.equal(state.collected.length,120);assert.equal(state.completed.length,120);assert.equal(state.energy,4);
  await writeFile(frozen,gzipSync(JSON.stringify([...storage]),{level:9}));
  await put('baseline-save.json',{fixture:'Generated via previous production operations at fixed clock. No real player profile.',revision,
    snapshotSha256:sha(await readFile(frozen)),savedAfterStep:split,state});
}else{
  const before=JSON.parse(await readFile(join(out,'baseline-save.json')));
  const gz=await readFile(frozen);assert.equal(sha(gz),before.snapshotSha256);
  const storage=new Map(JSON.parse(gunzipSync(gz)));const s=session(storage);
  assert(s.resumable);ok(s.resume());assert.deepEqual(summarize(s,storage),before.state);
  for(const c of e.proof.path.slice(split))ok(s.pick(c));
  assert.equal(s.outcome,'win');assert.equal(s.stats.collected.length,121);assert(s.stats.collected.includes(e.animalId));
  const reopened=session(storage);assert.equal(reopened.stats.completed.length,121);
  assert.deepEqual(reopened.stats.inventory,before.state.inventory);assert.equal(reopened.getEnergy().value,before.state.energy);
  for(const id of before.state.claimedMilestones)assert.equal(reopened.claimMilestone(id).ok,false);
  await put('upgrade-save.json',{baseline:revision,snapshotSha256:before.snapshotSha256,startedWith120Completed:true,
    before:before.state,afterReload:summarize(reopened,storage),previousRuntimeRestored:true,
    previousMilestonesCannotBeClaimedTwice:true,continuedTo121AndReopened:true});
}
console.log(phase,'125/125 proof, capacity, bond and pixel audit; historical saved progress verified.');
