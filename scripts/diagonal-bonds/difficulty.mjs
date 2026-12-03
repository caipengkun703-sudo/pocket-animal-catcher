import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {read,write} from '../v0251/common.mjs';
import {readDiagonalEntries,readVisibleEntries,stem,entryDir} from './release-entries.mjs';
import {measure} from '../visible-bonds/difficulty-measure.mjs';

const {values}=parseArgs({options:{start:{type:'string',default:'1'},end:{type:'string',default:'100'},stride:{type:'string',default:'1'},runs:{type:'string',default:'100'},force:{type:'boolean'}}});
const before=await readVisibleEntries(),after=await readDiagonalEntries();
const dir='reports/v0262.1/diagonal/difficulty/',runs=+values.runs;

for(let n=+values.start;n<=+values.end;n+=+values.stride){
  const old=before[n-1],revised=after[n-1],file=dir+stem(n)+'.json',seed=(26201000+65537*n)>>>0;
  let report=existsSync(file)?read(file):null;
  if(!report||values.force||report.after.fingerprint!==revised.proof.fingerprint||report.after.runsPerStrategy!==runs){
    const prior=await measure(old,seed,runs);
    const post=old.proof.fingerprint===revised.proof.fingerprint?prior:await measure(revised,seed,runs);
    report={order:n,levelId:old.levelId,animalId:old.animalId,before:prior,after:post};
    write(file,report);
  }
  if(n>3){
    const v=report.after.v2;
    revised.analysisSummary={fingerprint:revised.proof.fingerprint,version:'2.0.0',score:v.value,rating:v.rating,
        coverage:v.coverage,v1:report.after.v1.value,range:v.range};
    write(entryDir+stem(n)+'.json',revised);
  }
  console.log('difficulty',n,report.before.v2.value,report.after.v2.value);
}
