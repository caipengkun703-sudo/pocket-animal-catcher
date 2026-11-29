import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {root} from './art.mjs';
const cwd=fileURLToPath(root);
function run(script,...args){
  const result=spawnSync(process.execPath,['scripts/expert/'+script+'.mjs',...args],{cwd,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(script+' failed: '+result.status);
}
run('produce');
run('produce','--improve=1');
run('produce','--improve=2','--rounds=5','--only=1,13,14,16,46,57,60,62,63,67,71,72,77,79,81,92,94,95,96,98');
run('produce','--improve=3','--rounds=14','--only=13,67,71,77,81,96');
run('produce','--improve=4','--rounds=12','--only=13,76,93,100');
run('produce','--improve=5','--rounds=10','--only=14');
run('finale');
run('sequence-campaign');
run('verify');
