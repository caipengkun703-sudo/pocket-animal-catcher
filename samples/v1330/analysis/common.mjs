import {readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs';
import {dirname} from 'node:path';
import assert from 'node:assert/strict';
const pilot=process.env.PILOT;
if(pilot)assert(/^\d+$/.test(pilot));
export const folder='samples/v1330'+(pilot?'/analysis/pilot'+(pilot==='1'?'':'/'+pilot):'');
export function save(name,data){
 const path=folder+'/'+name+'.json';
 mkdirSync(dirname(path),{recursive:true});
 writeFileSync(path+'.writing',JSON.stringify(data,null,2)+'\n');
 renameSync(path+'.writing',path);
}
export function parse(name){return JSON.parse(readFileSync(folder+'/'+name+'.json','utf8').replace(/^\uFEFF/,''));}
export function lookup(id){
 assert(/^T\d{2}$/.test(id));
 const row=parse('roster').find(t=>t.id===id);
 assert(row,'ID missing '+id);
 return row;
}
export const grade=score=>score<=20?1:score<=30?2:score<=40?3:4;
export const labels=['','轻松','普通','困难','挑战'];
