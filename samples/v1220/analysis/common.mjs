import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
// Keep pilot revisions separate from accepted comparisons until reviewed.
export const folder=process.env.V1220_CANDIDATE==='1'?'node_modules/.v1220-candidates':'samples/v1220';
const source=key=>existsSync(folder+'/'+key+'.json')?folder:'samples/v1220';
export const parse=key=>JSON.parse(readFileSync(source(key)+'/'+key+'.json','utf8').replace(/^\ufeff/,''));
export const save=(key,v)=>writeFileSync(folder+'/'+key+'.json',JSON.stringify(v)+'\n');
for(const type of ['old','new'])for(const kind of ['analysis','data'])mkdirSync(folder+'/'+kind+'/'+type,{recursive:true});
