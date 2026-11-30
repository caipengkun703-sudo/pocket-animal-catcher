import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';

const directory=new URL('../../docs/v0238/',import.meta.url);
const evidence={};
async function text(file){
  const bytes=await readFile(new URL(file,directory));
  evidence[file]=createHash('sha256').update(bytes).digest('hex');
  return bytes.toString('utf8');
}
const json=async file=>JSON.parse(await text(file));
function counter(log,name){
  const found=new RegExp('^.*?\\b'+name+' (\\d+)\\s*$','m').exec(log);
  assert.ok(found,'Missing test counter '+name);return Number(found[1]);
}
const baseline=await text('logs/baseline-tests.txt'), tests=await text('logs/test.txt');
assert.equal(counter(baseline,'pass'),763);
const total=counter(tests,'tests');assert.ok(total>763);assert.equal(counter(tests,'pass'),total);
for(const name of ['fail','cancelled','skipped','todo'])assert.equal(counter(tests,name),0);
assert.match(await text('logs/build.txt'),/built in/);
const frozen=await json('logs/frozen-content.txt');assert.equal(frozen.assetsPNG,500);assert.equal(frozen.identicalProofs,100);
const verificationLog=await text('logs/hundred-levels.txt');
const hundred=JSON.parse(verificationLog.trim().split('\n').at(-1));
assert.equal(hundred.proofsAndParallelReplays,100);assert.equal(hundred.reproducedStrategyTrials,400000);
assert.match(await text('logs/protected.txt'),/all 39 protected files match/);
const tutorial=await json('tutorial/record.json');
assert.deepEqual(tutorial.completed,['T01','T02','T03','T04','T05']);
assert.equal(tutorial.officialLedgerInventoryEnergyAndCollectionUnchanged,true);
assert.ok(tutorial.skipCancelledActiveParticles&&tutorial.resumedIncompleteLessonAtStart);
const mobile=await json('mobile/results.json');
assert.deepEqual(mobile.layouts.map(l=>l.size),[[360,640],[375,667],[390,844],[393,852],[430,932]]);
for(const {metrics} of mobile.layouts){assert.ok(!metrics.horizontalOverflow);assert.deepEqual(metrics.covered,[]);assert.deepEqual(metrics.overlaps,[]);}
assert.equal(mobile.fiveBalls.trace.peak,5);assert.ok(mobile.fiveBalls.trace.peakParticles<=12);
assert.equal(mobile.fiveBalls.trace.mixed,false);
assert.ok(mobile.bufferedSlot&&mobile.netCheckpoint&&mobile.lifecycle.safePadding==='20px');
assert.ok(mobile.rescue.trace.mixed&&mobile.lifecycle.resumedSession);assert.deepEqual(mobile.errors,[]);
const internal=await json('playtest/record.json');assert.equal(internal.testAccessible,100);
assert.ok(internal.confirmedResetCleared&&internal.officialLedgerAndPlayerUnchanged&&internal.exportMatchesStoredPlayer);
assert.equal(internal.victory.steps.length,49);
assert.equal(mobile.environment.origin,internal.origin);
assert.ok(mobile.environment.bundle&&mobile.environment.bundle!=='development');
const ads=await json('analytics/browser.json');
for(const type of ['game_launch','game_exit','album_visit','tutorial_start','tutorial_complete','tutorial_skip','level_enter',
  'level_retry','ball_select','tool_use','level_fail','revive','level_win','animal_unlock','ad_start','ad_complete','ad_cancel','ad_fail','energy_spend','energy_recover']){
    assert.ok(ads.counts[type]>0,'Missing observed '+type);
}
assert.deepEqual(ads.errors,[]);
const compat=await json('compatibility/results.json');assert.ok(compat.v1ActiveSessionRestored&&compat.earlier99RecordsUnchanged);
assert.equal(compat.kind,'production-bundle');assert.equal(compat.v2Digest,'3ddee4494e3be4b6af2133163e0d5690c26eec7ae8a18c9766f9cfd796c78233');
const native=await json('native/browser-cases.json'),hd=await json('hd/after/report.json');
assert.equal(native.cases.length,24);assert.ok(native.cases.every(c=>c.metrics.includes('差异 0 像素')));
assert.equal(hd.rows.length,6);assert.ok(hd.nativeIntegerOracle&&hd.independentDraftRGBA);assert.deepEqual(hd.pageErrors,[]);
const fast=await json('rapid-bonds/browser.json');assert.equal(fast.runs.length,2);
for(const item of fast.runs){assert.deepEqual(item.disk,item.reference);assert.deepEqual(item.restored,item.reference);assert.deepEqual(item.errors,[]);}
const real=await json('rapid-bonds/level-011-browser.json');assert.ok(real.liveFlightCountAtSecondTap>0);assert.deepEqual(real.errors,[]);
const rewards=await json('rewards/record.json');assert.ok(rewards.actualUI.staleDailyShowsClaimed&&rewards.actualUI.staleMilestoneShowsClaimed);assert.deepEqual(rewards.errors,[]);
const summary={baselinePassed:763,testsPassed:total,newTests:total-763,failures:0,skipped:0,
  frozen,hundred,tutorial:tutorial.completed,environment:mobile.environment,physicalPhoneTested:false,
  testPlayerVictory:internal.victory.steps.length,sampleEvents:Object.values(ads.counts).reduce((a,b)=>a+b,0),
  nativeImports:native.cases.length,hdImports:hd.rows.length,evidence};
await writeFile(new URL('verification.json',directory),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({tests:total,files:frozen.unchangedFiles,verifiedLevels:100,browser:mobile.environment.browser}));
