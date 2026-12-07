import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {readOfficialEntries} from '../v0300/stage2-content.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {prepareOfficialContent} from '../../wechat-minigame/build.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';

const out=resolve('docs/v100-rc/operations'),old=resolve('docs/v0300-stage2/audit');
await mkdir(out,{recursive:true});
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const roster=await readOfficialEntries();
const {entries:catalog}=await prepareOfficialContent();
const temp=await mkdtemp(join(tmpdir(),'pocket-rc-operations-'));
try{
  for(const name of ['legacy-mid-100.json.gz','legacy-after-100.json.gz','baseline-save.json'])
    await copyFile(join(old,name),join(temp,name));
  const stdout=execFileSync(process.execPath,['scripts/v0300/stage2-audit-save.mjs','final'],{encoding:'utf8',env:{...process.env,ZOO_AUDIT_OUT:temp}});
  await writeFile(join(out,'zoo-session-replay.log'),stdout);
  await copyFile(join(temp,'final-save.json'),join(out,'zoo-session-replay.json'));
}finally{await rm(temp,{recursive:true,force:true});}

const configuration=DEFAULT_CONFIG.energy;
assert.deepEqual([configuration.maximum,configuration.intervalMinutes,configuration.adAmount,configuration.adDailyLimit,configuration.protectedLevels],[5,10,2,5,5]);
const storage=new Map(JSON.parse(gunzipSync(await readFile(join(old,'legacy-after-100.json.gz')))));
let now=Date.UTC(2026,11,7,4),serial=0;
const reopen=()=>new OperationsSession(catalog,storage,{catalogAnimals:catalog,now:()=>now,makeId:()=>'rc-audit-'+(++serial)});
const ok=action=>assert(action.ok,action.message);
let session=reopen();
const newLevel=roster[100];
const energy=()=>session.getEnergy().value;
const ledgerCount=kind=>session.economy.ledger.filter(r=>r.kind===kind).length;
const spend=()=>{
  const first=energy();assert(first>0);
  ok(session.start(newLevel.levelId));ok(session.pick(newLevel.proof.path[0]));
  const id=session.challenge.id;ok(session.exitChallenge());
  assert.equal(energy(),first-1);
  const count=ledgerCount('settlement');session=reopen();
  assert.equal(session.resumable,false);assert.equal(energy(),first-1);
  assert.equal(ledgerCount('settlement'),count);return id;
};
const rows=[];
for(let i=1;i<=5;i++){
  while(energy()>3)spend();
  const before=energy(),id='rc-local-quota-'+i;
  await session.adStore.dispatch({type:'ad-begin',id,scene:'energy',provider:'platform'});
  await session.adStore.dispatch({type:'ad-state',id,state:'playing'});
  await session.adStore.dispatch({type:'ad-state',id,state:'completed'});
  await session.adStore.dispatch({type:'ad-claim',id});
  await session.adStore.dispatch({type:'ad-claim',id});
  session=reopen();
  assert.equal(energy(),before+2);
  assert.equal(session.economy.ledger.filter(r=>r.id===id).length,1);
  rows.push({offer:i,before,after:energy(),daily:session.presentation().energy.adUsed});
  assert.equal(rows.at(-1).daily,i);
}
spend();
const beforeDeclined=energy();
await assert.rejects(session.adStore.dispatch({type:'ad-begin',id:'rc-sixth',scene:'energy',provider:'platform'}),/次数已用完/);
assert.equal(energy(),beforeDeclined);
now+=599_999;session=reopen();assert.equal(energy(),beforeDeclined);
now++;session=reopen();assert.equal(energy(),beforeDeclined+1);
assert.equal(session.presentation().energy.adUsed,5);

const cases=['zoo-formal-release','economy','wechat-operations','wechat-game-club','wechat-player-audio','wechat-lifecycle-v0263','wechat-energy-device-report'];
const logs=execFileSync(process.execPath,['--test','--test-reporter=tap',...cases.map(k=>'tests/'+k+'.test.mjs')],{encoding:'utf8',maxBuffer:10_000_000});
await writeFile(join(out,'operations-suite.tap'),logs);
const measured=kind=>Number(logs.match(new RegExp('^# '+kind+' (\\d+)$','m'))?.[1]??NaN);
const suite={cases,tests:measured('tests'),passed:measured('pass'),failed:measured('fail'),skipped:measured('skipped')};
assert(suite.tests>0&&suite.tests===suite.passed&&suite.failed===0&&suite.skipped===0);
const summary={environment:'Node '+process.versions.node+' / '+process.platform+'; local journal and controlled SDK signals, no network ads or real-device operations',
  energy:{rules:configuration,grants:rows,sixthOfferRejected:true,offlineAt599999ms:beforeDeclined,offlineAt600000ms:energy(),chargedExitSurvivedRestart:true,confirmedRewardOncePerId:true},
  replay:JSON.parse(await readFile(join(out,'zoo-session-replay.json'),'utf8')),suite};
await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log('RC local operations passed: 100→101→125 + restart; 5 grants, quota/refill; '+suite.passed+' related tests.');
