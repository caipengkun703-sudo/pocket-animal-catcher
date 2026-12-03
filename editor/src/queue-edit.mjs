// Editor-only, immutable queue operations. No changes to runtime protocol.
import {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY} from '../../packages/visible-bonds/policy.mjs';
import {assertPresetQueue} from '../../packages/visible-bonds/authoring.mjs';
import {editRules} from './rule-edit.mjs';
export function editLevelQueue(level,action){return editRules({...level,queue:editQueue(level.queue,action,level.rules.bondPolicy??VISIBLE_BOND_POLICY)},{}).queue;}
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function editQueue(queue,action,policy=DIAGONAL_BOND_POLICY){
 const q=structuredClone(queue), all=()=>q.flat();
 const locate=id=>{for(let c=0;c<4;c++){const r=q[c].findIndex(b=>b.id===id);if(r>=0)return [c,r];}throw Error('捕捉球不存在');};
 const unique=()=>{const used=new Set(all().map(b=>b.id));let id=1;while(used.has(id))id++;return id;};
 const protectedBall=b=>b.bond!==undefined||all().some(x=>x.bond===b.id);
 const guard=b=>{if(protectedBall(b))throw Error('已有绑定关系，禁止删除、拆分或合并');};
 const insert=(c,r,b)=>{if(!integer(c,0,3)||!integer(r,0,q[c].length))throw Error('非法插入位置');q[c].splice(r,0,b);};
 const attrs=(c,n)=>{if(!integer(c,0,5)||!integer(n,1,12))throw Error('颜色须为0–5，容量须为1–12整数');};
 if(action.type==='clearBonds'){for(const b of all())delete b.bond;}
 else if(action.type==='add'){attrs(action.color,action.capacity);insert(action.column,q[action.column]?.length,{id:unique(),c:action.color,n:action.capacity});}
 else {
 const [c,r]=locate(action.id),b=q[c][r];
 switch(action.type){
 case 'bind':{const [tc,tr]=locate(action.other),mate=q[tc][tr];if(tc===c||mate.id===b.id||protectedBall(b)||protectedBall(mate))throw Error('绑定须为不同列的两颗未绑定球');b.bond=mate.id;mate.bond=b.id;break;}
 case 'unbind':{delete b.bond;for(const mate of all())if(mate.bond===b.id)delete mate.bond;break;}
 case 'move':{const to=action.column,index=action.index;if(!integer(to,0,3)||!integer(index,0,q[to].length))throw Error('非法移动位置');q[c].splice(r,1);insert(to,index-(c===to&&r<index?1:0),b);break;}
 case 'delete':guard(b);q[c].splice(r,1);break;
 case 'copy':insert(c,r+1,{id:unique(),c:b.c,n:b.n});break;
 case 'update':attrs(action.color,action.capacity);b.c=action.color;b.n=action.capacity;break;
 case 'split':{guard(b);const parts=action.parts;if(!Array.isArray(parts)||parts.length<2||!parts.every(n=>integer(n,1,12))||parts.reduce((a,n)=>a+n,0)!==b.n)throw Error('拆分容量必须守恒，每颗1–12');q[c].splice(r,1);parts.forEach((n,i)=>insert(c,r+i,{id:i===0?b.id:unique(),c:b.c,n}));break;}
 case 'merge':{const [tc,tr]=locate(action.other),other=q[tc][tr];if(other.id===b.id||other.c!==b.c||other.n+b.n>12)throw Error('仅可合并不同的同色球，容量不得超过12');guard(b);guard(other);b.n+=other.n;q[tc].splice(tr,1);break;}
 default:throw Error('未知队列操作');
 }}
 if(q.some(col=>col.length>1000))throw Error('列长度超限');
 assertPresetQueue(q,policy);
 return q;
}
