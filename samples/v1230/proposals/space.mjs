import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
export const origin='samples/v1220',folder='samples/v1230/proposals';
export const focus=['R010','R016','R034','R040','R052','R060','R084','R093'];
export const raw=file=>readFileSync(file,'utf8').replace(/^\uFEFF/,'');
export const base=key=>JSON.parse(raw(origin+'/'+key+'.json'));
export const parse=key=>key.startsWith('search/')||/^(data|analysis)\/new\//.test(key)?JSON.parse(raw(folder+'/'+key.replace('data/new/','data/')+'.json')):base(key);
export const save=(key,v)=>{
  const f=key.replace(/^data\/new\//,'data/');
  assert(/^[A-Za-z0-9_./-]+$/.test(f)&&!f.includes('..'));
  writeFileSync(folder+'/'+f+'.json',JSON.stringify(v)+'\n');
};
for(const d of ['analysis/new','data','search'])mkdirSync(folder+'/'+d,{recursive:true});
export function swap(id,col,start,end){
 const x=base('data/new/'+id);
 assert(focus.includes(id)&&!base('analysis/roster').find(z=>z.id===id).frozen);
 const arr=x.queue[col],a=arr[start],b=arr[end];
 assert(!a.bond&&!b.bond&&a.c!==b.c&&start<end);
 [arr[start],arr[end]]=[b,a];
 return x;
}
