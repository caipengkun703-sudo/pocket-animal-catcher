import {spawnSync} from 'node:child_process';
import {readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const out=process.argv[2];
const groups={bindings:/bond/,capture:/capture-turn|timeline|parallel-animation|rescue-runtime|rescue-boundaries|queue-acceptance/,ads:/commercial|native-video|rc-tool-video|offline-ads/,saves:/wechat-session|wechat-operations\.test|offline-save|economy\.test|energy-device/,visuals:/rc2-stage|operations-view|web-visuals|dialog-layout|home-scene/,audio:/wechat.*audio|wechat.*music|wechat-lifecycle|game-club/,practice:/capture-practice/,resources:/cartoon-gallery|rc2-binary|resource-performance|rectangle-stage1|zoo-formal/};
const names=readdirSync('tests').filter(s=>s.endsWith('.test.mjs'));
const results=[];
for(const [module,regex] of Object.entries(groups)){
 const paths=names.filter(s=>regex.test(s)).map(s=>'tests/'+s);assert(paths.length);
 const proc=spawnSync(process.execPath,['--test','--test-reporter=spec',...paths],{encoding:'utf8',maxBuffer:8e6});
 const log=proc.stdout+'\n'+proc.stderr;writeFileSync(join(out,'logs',module+'.log'),log);
 const number=name=>Number(log.match(new RegExp('(?:ℹ|i) '+name+' (\\d+)'))?.[1]??NaN);
 results.push({module,paths,exitCode:proc.status,tests:number('tests'),passed:number('pass'),failed:number('fail'),skipped:number('skipped')});
}
writeFileSync(join(out,'test-groups.json'),JSON.stringify(results,null,2));
assert(results.every(r=>!r.exitCode&&r.tests===r.passed&&r.failed===0&&r.skipped===0));
