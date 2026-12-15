import {existsSync,copyFileSync,readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';
export const kinds=['original','proposal'];
export const ids=['N16','N17','N30','N34','N35','N04','N07'];
export const folder='samples/v1310/'+(kinds.includes(process.argv[2])?process.argv[2]:'validation');
export const original=id=>'samples/v1300/data/'+id+'.json';
export function init(id){
 assert(ids.includes(id));assert(kinds.includes(process.argv[2]));
 const source=original(id),dest=folder+'/data/'+id+'.json';
 if(process.argv[2]==='original'){
  mkdirSync(dirname(dest),{recursive:true});
  if(!existsSync(dest))copyFileSync(source,dest);
  assert(readFileSync(source).equals(readFileSync(dest)),'original mismatch '+id);
 }
 assert(existsSync(dest),'missing '+dest);
}
export function save(name,data){
 const path=folder+'/'+name+'.json';
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path+'.writing',JSON.stringify(data,null,2)+'\n');
 renameSync(path+'.writing',path);
}
export function parse(name){return JSON.parse(readFileSync(folder+'/'+name+'.json','utf8').replace(/^\uFEFF/,''));}
export function lookup(id){
 assert(/^[NS]\d{2}$/.test(id));
 const row=JSON.parse(readFileSync('samples/v1300/roster.json','utf8')).find(t=>t.id===id);
 assert(row,'ID missing '+id);
 return row;
}
export const grade=score=>score<=20?1:score<=30?2:score<=40?3:4;
export const labels=['','轻松','普通','困难','挑战'];
