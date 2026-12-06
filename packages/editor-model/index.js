// Editor-only structure validation stays separate from strict runtime admission.
import {assertLevel} from '../visible-bonds/protocol.mjs';
import {indexQueueBonds} from '../runtime-rescue/queue-bonds.mjs';
import {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY} from '../visible-bonds/policy.mjs';

import {assertPresetQueue} from '../visible-bonds/authoring.mjs';
export const DRAFT_FORMAT = 'animal-catcher-editor-draft';
export const clone = value => JSON.parse(JSON.stringify(value));
const int = (v,min,max) => Number.isInteger(v)&&v>=min&&v<=max;
const obj = v => !!v&&typeof v==='object'&&!Array.isArray(v);
export function validateDraftLevel(d) {
 const errors=[];const check=(ok,message)=>{if(!ok)errors.push(message);};
 if(!obj(d))return {valid:false,errors:['关卡内容必须是对象']};
 check(d.schemaVersion==='1.0.0','关卡结构版本必须为 1.0.0');
 check(typeof d.id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(d.id),'关卡 ID 无效');
 check(int(d.order,1,10000),'编号必须为 1–10000 的整数');
 check(typeof d.name==='string'&&d.name.trim().length>0&&d.name.length<=80,'名称必须为 1–80 个字符');
 check(typeof d.emoji==='string'&&d.emoji.length>0&&d.emoji.length<=20,'图标不能为空或超过 20 字符');
 check(Array.isArray(d.palette)&&d.palette.length===6&&d.palette.every(c=>/^#[\da-f]{6}$/i.test(c)),'调色板必须是六种 #RRGGBB 颜色');
 check(obj(d.board)&&int(d.board.width,1,64)&&int(d.board.height,1,64)&&Array.isArray(d.board.cells)&&d.board.cells.length===d.board.width*d.board.height&&d.board.cells.every(v=>int(v,-1,5)),'画布必须为 宽高各 1–64，像素数与尺寸一致，颜色索引为 -1 至 5');
 const r=d.rules;
 check(obj(r)&&r.ruleset==='animal-catcher-v0229'&&r.slotCapacity===5&&r.queueColumns===4&&r.visibleRows===3&&int(r.legacyLevelIndex,0,9999),'规则必须保留 V0.22.9、五槽、四列、三排及有效 legacyLevelIndex');
 check(obj(r)&&Array.isArray(r.bondMilestones)&&r.bondMilestones.length<=3&&r.bondMilestones.every((v,i,a)=>typeof v==='number'&&v>0&&v<1&&(!i||v>a[i-1])),'绑定阈值须为最多 3 个递增的 (0,1) 数值');
 check(!obj(r)||r.legacyLevelIndex>=3||!r.bondMilestones?.length,'前三关规则不启用动态绑定');
 const g=d.generation;check(obj(g)&&g.algorithm==='legacy-v0229'&&int(g.seed,0,4294967295)&&g.difficulty===2,'生成参数必须保留原算法、难度 2 与 uint32 种子');
 check(Array.isArray(d.queue)&&d.queue.length===4&&d.queue.every(col=>Array.isArray(col)&&col.length<=1000&&col.every(b=>obj(b)&&int(b.id,1,2147483647)&&int(b.c,0,5)&&int(b.n,1,12)&&(b.bond===undefined||int(b.bond,1,2147483647)))),'球队列须为四列；球的 ID、颜色、容量和绑定 ID 必须有效');
 return {valid:!errors.length,errors};
}
export function assertDraftLevel(level){const result=validateDraftLevel(level);if(!result.valid)throw Error(result.errors.join('\n'));return level;}
export function assertDraft(d) {
 if(!obj(d)||d.format!==DRAFT_FORMAT||d.draftVersion!==1)throw Error('不是编辑器草稿文件（需要 animal-catcher-editor-draft / draftVersion 1）');
 if(typeof d.id!=='string'||!/^draft-[a-zA-Z0-9-]{1,64}$/.test(d.id)||d.level?.id!==d.id)throw Error('草稿唯一 ID 与关卡 ID 不一致');
 assertDraftLevel(d.level);
 if(d.animalId!=null&&(typeof d.animalId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(d.animalId)))throw Error('草稿关联动物 ID 无效');
 if(!int(d.revision,0,Number.MAX_SAFE_INTEGER)||![d.createdAt,d.updatedAt].every(v=>typeof v==='string'&&Number.isFinite(Date.parse(v)))||Date.parse(d.updatedAt)<Date.parse(d.createdAt))throw Error('草稿时间或修订号无效');
 if(!obj(d.targetPixels)||!int(d.targetPixels.min,0,4096)||!int(d.targetPixels.max,d.targetPixels.min,4096))throw Error('目标像素范围须满足 0 ≤ 最小值 ≤ 最大值 ≤ 4096');
 if(d.source!==null&&(!obj(d.source)||!['official','draft','import'].includes(d.source.kind)||typeof d.source.id!=='string'||typeof d.source.name!=='string'||!int(d.source.order,1,10000)))throw Error('来源关卡记录无效');
 if(d.queueBasis!==null&&typeof d.queueBasis!=='string')throw Error('队列基准无效');
 if(d.pendingJson!==null&&(typeof d.pendingJson!=='string'||d.pendingJson.length>2000000))throw Error('待应用 JSON 过大或无效');
 return d;
}
export function nextOrder(orders){const used=new Set(orders);for(let n=31;n<=10000;n++)if(!used.has(n))return n;throw Error('没有可用的草稿编号');}
export function ruleFingerprint(l){return JSON.stringify([l.board,l.rules,l.generation]);}
export function createDraft({order=31,size=28,name=`新动物 ${order}`,level,source=null,animalId=null,id=`draft-${crypto.randomUUID()}`,now=new Date().toISOString()}={}) {
 const content=level?clone(level):{schemaVersion:'1.0.0',id,order,name,emoji:'🐾',board:{width:size,height:size,cells:Array(size*size).fill(-1)},palette:['#264e3b','#538a59','#94b76d','#d1dda2','#fff0cf','#26332a'],queue:[[],[],[],[]],rules:{ruleset:'animal-catcher-v0229',bondPolicy:DIAGONAL_BOND_POLICY,slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:order-1,bondMilestones:order<4?[]:order===4?[.25,.5]:[.25,.5,.7]},generation:{algorithm:'legacy-v0229',seed:20261124,difficulty:2}};
 content.id=id;content.order=order;content.name=name;
 const draft=assertDraft({format:DRAFT_FORMAT,draftVersion:1,id,createdAt:now,updatedAt:now,revision:0,...(animalId==null?{}:{animalId}),source:clone(source),targetPixels:{min:500,max:600},queueBasis:level?ruleFingerprint(content):null,pendingJson:null,level:content});
 indexQueueBonds(content.queue);
 return draft;
}
export function changeDraft(draft,patch,now=new Date().toISOString()) {
 const next={...clone(draft),...clone(patch),id:draft.id,createdAt:draft.createdAt,revision:draft.revision+1,updatedAt:now};
 next.level.id=draft.id;
 const queueChanged=JSON.stringify(draft.level.queue)!==JSON.stringify(next.level.queue);
 if(draft.level.rules.bondPolicy===DIAGONAL_BOND_POLICY && next.level.rules.bondPolicy!==DIAGONAL_BOND_POLICY)
  throw Error('当前草稿须保留相邻列首、次排斜向绑定规则');
 if(queueChanged)assertPresetQueue(next.level.queue,next.level.rules.bondPolicy??VISIBLE_BOND_POLICY);
 if(queueChanged||ruleFingerprint(draft.level)!==ruleFingerprint(next.level))delete next.level.referenceSolution;
 return assertDraft(next);
}
export function queueNeedsUpdate(draft){return !draft.level.queue.some(c=>c.length)||draft.queueBasis!==ruleFingerprint(draft.level);}
export function importAsDraft(value,orders,options={}) {
 const old=value?.format===DRAFT_FORMAT?assertDraft(value):null;
 const level=old?old.level:assertDraftLevel(value);
 const order=orders.includes(level.order)?nextOrder(orders):level.order;
 assertPresetQueue(level.queue,level.rules.bondPolicy??VISIBLE_BOND_POLICY);
 const d=createDraft({order,level,name:level.name,animalId:old?.animalId,source:{kind:old?'draft':'import',id:old?.id??level.id,name:level.name,order:level.order},...options});
 if(old){d.targetPixels=clone(old.targetPixels);d.queueBasis=old.queueBasis;d.pendingJson=old.pendingJson;}
 return assertDraft(d);
}
export function parseDraftJson(draft,text,occupiedOrders=[]) {
 const content=JSON.parse(text);
 // Text staged before a fork/import can still carry the source identity.
 if(content?.id===draft.source?.id&&content?.order===draft.source?.order)content.order=draft.level.order;
 if(content&&typeof content==='object')content.id=draft.id;
 assertDraftLevel(content);
 assertPresetQueue(content.queue,content.rules.bondPolicy??VISIBLE_BOND_POLICY);
 if(draft.level.rules.bondPolicy===DIAGONAL_BOND_POLICY&&content.rules.bondPolicy!==DIAGONAL_BOND_POLICY)throw Error('当前草稿须保留相邻列首、次排斜向绑定规则');
 if(content.order!==draft.level.order&&occupiedOrders.includes(content.order))throw Error('JSON 编号已占用，请使用未占用编号');
 return content;
}
export function playableLevel(value) {
 const draft=value?.format===DRAFT_FORMAT?assertDraft(value):null;
 if(draft?.pendingJson!==null&&draft?.pendingJson!==undefined)throw Error('请先应用 JSON 文本，再执行正式关卡操作。');
 return clone(assertLevel(draft?draft.level:value));
}
export function pixelStats(level){const colors=Array(6).fill(0),capacity=Array(6).fill(0);for(const c of level.board.cells)if(c>=0)colors[c]++;for(const b of level.queue.flat())capacity[b.c]+=b.n;return {colors,capacity,total:colors.reduce((a,b)=>a+b,0),balls:level.queue.flat().length,balanced:colors.every((n,c)=>n===capacity[c])};}
export function resizeBoard(board,size,height=size){if(!int(size,1,64)||!int(height,1,64))throw Error('尺寸必须为 1–64');const cells=Array(size*height).fill(-1);for(let y=0;y<Math.min(height,board.height);y++)for(let x=0;x<Math.min(size,board.width);x++)cells[y*size+x]=board.cells[y*board.width+x];return {width:size,height,cells};}
/** Bresenham interpolation prevents gaps during a fast drag. Never mutates input. */
export function paintLine(cells,size,from,to,color,mirror=false) {
 const out=cells.slice();if(!int(color,-1,5))throw Error('无效的画笔颜色');
 if(![from,to].every(p=>p&&int(p.x,0,size-1)&&int(p.y,0,cells.length/size-1)))return out;
 let {x,y}=from;const dx=Math.abs(to.x-x),sx=x<to.x?1:-1,dy=-Math.abs(to.y-y),sy=y<to.y?1:-1;let error=dx+dy;
 for(;;){out[y*size+x]=color;if(mirror)out[y*size+size-1-x]=color;if(x===to.x&&y===to.y)break;const e=2*error;if(e>=dy){error+=dy;x+=sx;}if(e<=dx){error+=dx;y+=sy;}}
 return out;
}
export function floodFill(cells,size,point,color,mirror=false){
 const out=cells.slice();if(!point||!int(point.x,0,size-1)||!int(point.y,0,cells.length/size-1))return out;if(!int(color,-1,5))throw Error('无效的填充颜色');
 const fill=(x,y)=>{const start=y*size+x,target=out[start];if(target===color)return;const pending=[start];out[start]=color;while(pending.length){const i=pending.pop(),px=i%size,py=Math.floor(i/size);for(const j of [px>0?i-1:-1,px<size-1?i+1:-1,py>0?i-size:-1,py<cells.length/size-1?i+size:-1])if(j>=0&&out[j]===target){out[j]=color;pending.push(j);}}};
 fill(point.x,point.y);if(mirror)fill(size-1-point.x,point.y);return out;
}
export function pointInCanvas(clientX,clientY,rect,size,height=size){const x=Math.floor((clientX-rect.left)/rect.width*size),y=Math.floor((clientY-rect.top)/rect.height*height);return x>=0&&y>=0&&x<size&&y<height?{x,y}:null;}
export function createHistory(limit=100){const undo=[],redo=[];return {
 push(before,after){if(JSON.stringify(before)===JSON.stringify(after))return;undo.push(clone(before));if(undo.length>limit)undo.shift();redo.length=0;},
 undo(current){if(!undo.length)return null;redo.push(clone(current));return undo.pop();},
 redo(current){if(!redo.length)return null;undo.push(clone(current));return redo.pop();},
 get canUndo(){return !!undo.length;},get canRedo(){return !!redo.length;},clear(){undo.length=redo.length=0;}
};}
