import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
export const folder='samples/v1210';
export const names=['小鸡','奶牛','赤狐','大熊猫','狮子','长颈鹿','海豚','小丑鱼','水豚','火烈鸟'];
export const ids=names.map((name,i)=>'R'+String(i+1).padStart(2,'0'));
export const parse=key=>JSON.parse(readFileSync(folder+'/'+key+'.json','utf8').replace(/^\ufeff/,''));
export const save=(key,v)=>writeFileSync(folder+'/'+key+'.json',JSON.stringify(v)+'\n');
for(const type of ['old','new'])for(const kind of ['analysis','data'])mkdirSync(folder+'/'+kind+'/'+type,{recursive:true});
