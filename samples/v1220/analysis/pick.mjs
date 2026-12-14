// Optional human-reviewed alternative after queue screening. Re-run verify.mjs.
import assert from 'node:assert/strict';
import {parse,save} from './common.mjs';
const [id,index]=process.argv.slice(2),k=Number(index);
const row=parse('analysis/roster').find(r=>r.id===id);
assert(row&&!row.frozen);assert(Number.isInteger(k));
const report=parse('analysis/new/'+id+'-calibration');
const level=parse('data/new/'+id);
assert(report.rated[k].queue);
level.queue=report.rated[k].queue;
report.selectedIndex=k;
save('analysis/new/'+id+'-calibration',report);
save('data/new/'+id,level);
