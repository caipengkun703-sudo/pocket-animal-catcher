import seed from './animals.json' with {type:'json'};
import {assertPresetQueue,adoptVisibleBonds,assertPublicationBonds,hasBondRules} from '../visible-bonds/authoring.mjs';
import {assertLevel} from '../visible-bonds/protocol.mjs';
import {context,canonical,fingerprint} from '../analysis/index.mjs';
export const clone=v=>JSON.parse(JSON.stringify(v));
export const uid=prefix=>prefix+'-'+crypto.randomUUID();
const id=x=>typeof x==='string'&&!['__proto__','constructor','prototype'].includes(x)&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const text=(x,max=80)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const integer=(x,min=0,max=1000000)=>Number.isInteger(x)&&x>=min&&x<=max;
const check=(ok,message)=>{if(!ok)throw Error(message);};
export function emptyLibrary(){return {format:'animal-catcher-library',version:1,revision:0,categories:clone(seed.categories),animals:clone(seed.animals),entries:[],assets:{},retiredLevelIds:[]};}
export function emptyPlayer(){return {format:'animal-catcher-player-v2',version:1,completed:{},unlocked:{}};}
export async function sha(value){const bytes=typeof value==='string'?new TextEncoder().encode(value):value;return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function assertPlayer(p){check(p?.format==='animal-catcher-player-v2'&&p.version===1&&p.completed&&p.unlocked,'运营玩家存档格式无效');for(const [key,v] of Object.entries(p.completed)){check(id(key)&&id(v.animalId)&&integer(v.version,1)&&text(v.firstAt,100),'通关记录无效');}for(const [key,v] of Object.entries(p.unlocked))check(id(key)&&id(v.levelId)&&text(v.firstAt,100),'收藏记录无效');return p;}
export function assertLibrary(w){
 check(w?.format==='animal-catcher-library'&&w.version===1&&integer(w.revision),'资料库版本无效');check(Array.isArray(w.categories)&&w.categories.length>0&&w.categories.length<=100,'分类列表无效');check(Array.isArray(w.animals)&&w.animals.length<=2000,'动物列表无效');check(Array.isArray(w.entries)&&w.entries.length<=1000,'目录最多1000关');check(w.assets&&typeof w.assets==='object'&&!Array.isArray(w.assets),'素材库无效');check(Array.isArray(w.retiredLevelIds)&&w.retiredLevelIds.every(id),'已退役ID无效');
 const cats=new Set(),animals=new Set(),numbers=new Set(),levels=new Set();
 for(const c of w.categories){check(id(c.categoryId)&&text(c.name)&&integer(c.sortOrder)&&!cats.has(c.categoryId),'分类ID、名称、顺序非法或重复');cats.add(c.categoryId);}
 for(const a of w.animals){check(id(a.animalId)&&!animals.has(a.animalId)&&integer(a.displayNumber,1)&&!numbers.has(a.displayNumber),'动物ID或展示编号重复/无效');check(text(a.name)&&typeof a.description==='string'&&a.description.length<=2000&&cats.has(a.categoryId)&&integer(a.sortOrder)&&typeof a.enabled==='boolean','动物资料字段无效');check(a.image===null||id(a.image)&&!!w.assets[a.image],'图鉴图片资源缺失');check(a.silhouette&&['alpha','asset'].includes(a.silhouette.mode),'剪影方式无效');if(a.silhouette.mode==='asset')check(id(a.silhouette.assetId)&&!!w.assets[a.silhouette.assetId],'剪影资源缺失');animals.add(a.animalId);numbers.add(a.displayNumber);}
 for(const e of w.entries){check(id(e.levelId)&&!levels.has(e.levelId)&&!w.retiredLevelIds.includes(e.levelId),'关卡ID冲突或已退役');assertLevel(e.level);check(e.level.id===e.levelId,'目录ID与关卡ID不一致');check(text(e.name)&&integer(e.sortOrder)&&integer(e.version,1)&&typeof e.enabled==='boolean'&&typeof e.archived==='boolean','目录属性无效');check(e.animalId===null||animals.has(e.animalId),'关联动物不存在');check(!(e.archived&&e.enabled),'归档关卡不得启用');levels.add(e.levelId);}
 return w;
}
export async function createProof(level,path){assertLevel(level);const ctx=context(level),r=ctx.rules.validateSolution(ctx.initial,path,{total:ctx.total,capacity:5});check(r.valid,'共享引擎未证明五槽无道具通关');return {fingerprint:await fingerprint(level),path:path.slice(),capacity:5,usesTools:false};}
export async function verifyProof(entry){const p=entry.proof;check(p&&p.capacity===5&&p.usesTools===false&&Array.isArray(p.path),'缺少五槽无道具通关证明');check(p.fingerprint===await fingerprint(entry.level),'关卡内容已改变，通关证明失效');await createProof(entry.level,p.path);return true;}
async function verifyReleasedEntry(w,e){check(!e.archived,'关卡已归档');check(w.animals.some(a=>a.animalId===e.animalId&&a.enabled),'启用前须关联有效且启用的动物ID');await verifyProof(e);return true;}
export async function gate(w,e){assertLibrary(w);assertPublicationBonds(e.level);return verifyReleasedEntry(w,e);}
export function createEntry(w,level,{fromDraft=false,animalId=null}={}){assertLevel(level);assertPresetQueue(level.queue);if(hasBondRules(level))level=adoptVisibleBonds(level);check(animalId===null||w.animals.some(a=>a.animalId===animalId),'草稿关联的动物不在当前资料库中');const levelId=fromDraft?uid('level'):level.id;check(!w.entries.some(e=>e.levelId===levelId)&&!w.retiredLevelIds.includes(levelId),'关卡ID已存在或已退役，请从草稿创建新ID');return {levelId,name:level.name,animalId,sortOrder:Math.max(0,...w.entries.map(e=>e.sortOrder))+1,enabled:false,archived:false,version:1,level:{...clone(level),id:levelId},proof:null,analysisSummary:null};}
export async function replaceFromDraft(entry,draft){check(draft?.format==='animal-catcher-editor-draft'&&!draft.pendingJson,'更新必须来自已应用JSON的独立草稿');assertLevel(draft.level);assertPresetQueue(draft.level.queue);return {...clone(entry),animalId:draft.animalId??entry.animalId,level:{...adoptVisibleBonds(clone(draft.level)),id:entry.levelId},version:entry.version+1,enabled:false,proof:null,analysisSummary:null};}
export function removeEntry(w,levelId,player){const next=clone(w),e=next.entries.find(x=>x.levelId===levelId);check(e,'关卡不存在');if(player.completed[levelId]){e.enabled=false;e.archived=true;}else{next.entries=next.entries.filter(x=>x.levelId!==levelId);next.retiredLevelIds=[...new Set([...next.retiredLevelIds,levelId])];}return next;}
export function activeEntries(w){return w.entries.filter(e=>e.enabled&&!e.archived&&w.animals.some(a=>a.animalId===e.animalId&&a.enabled)).sort((a,b)=>a.sortOrder-b.sortOrder||a.levelId.localeCompare(b.levelId));}
export function levelAccess(w,p){const entries=activeEntries(w);return entries.map((e,i)=>({...e,completed:!!p.completed[e.levelId],accessible:!!p.completed[e.levelId]||i===0||entries.slice(0,i).every(x=>!!p.completed[x.levelId])}));}
export function collection(w,p,categoryId=null){const visible=w.animals.filter(a=>a.enabled),opened=new Set(activeEntries(w).map(e=>e.animalId)),count=list=>({collected:list.filter(a=>!!p.unlocked[a.animalId]).length,planned:list.length,opened:list.filter(a=>opened.has(a.animalId)).length,openedCollected:list.filter(a=>opened.has(a.animalId)&&p.unlocked[a.animalId]).length});return {total:count(visible),categories:w.categories.map(c=>({...c,...count(visible.filter(a=>a.categoryId===c.categoryId))})),animals:visible.filter(a=>!categoryId||a.categoryId===categoryId).sort((a,b)=>a.sortOrder-b.sortOrder||a.displayNumber-b.displayNumber).map(a=>({...a,status:p.unlocked[a.animalId]?'unlocked':opened.has(a.animalId)?'locked':'planned',levels:activeEntries(w).filter(e=>e.animalId===a.animalId)}))};}
export function completeLevel(w,player,session,{result,scope='official',usedTools=false,now=new Date().toISOString()}={},allowOutOfOrder=false){assertPlayer(player);if(scope!=='official'||result!=='win')return {player:clone(player),newAnimal:false,recorded:false};const e=activeEntries(w).find(e=>e.levelId===session.levelId);check(e&&e.version===session.version&&e.animalId===session.animalId,'正式关卡已更新或停用，请重新载入后挑战');check(allowOutOfOrder||levelAccess(w,player).find(x=>x.levelId===e.levelId)?.accessible,'前置关卡尚未通关');const p=clone(player),newAnimal=!p.unlocked[e.animalId];p.completed[e.levelId]??={animalId:e.animalId,version:e.version,firstAt:now,usedTools:!!usedTools};p.unlocked[e.animalId]??={levelId:e.levelId,firstAt:now};return {player:p,newAnimal,recorded:true,animalId:e.animalId};}
export function protectUsed(previous,next,p){for(const retired of previous.retiredLevelIds)check(next.retiredLevelIds.includes(retired)&&!next.entries.some(e=>e.levelId===retired),'已退役关卡ID不得重新使用');for(const [levelId,record] of Object.entries(p.completed)){const e=next.entries.find(e=>e.levelId===levelId);check(e,'已通关关卡只能归档，不能删除');check(e.animalId===record.animalId,'已使用关卡不能更换动物ID');}for(const animalId of Object.keys(p.unlocked))check(next.animals.some(a=>a.animalId===animalId),'已有收藏的动物ID不可删除或复用');for(const e of previous.entries){const n=next.entries.find(x=>x.levelId===e.levelId);if(n&&canonical(n.level)!==canonical(e.level))check(n.version>e.version,'替换关卡内容必须递增版本并重新验证');}return true;}
export async function validateAssets(w){let total=0;for(const [key,a] of Object.entries(w.assets)){check(id(key)&&a.assetId===key&&typeof a.dataUrl==='string','素材ID无效');const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]*={0,2})$/.exec(a.dataUrl);check(m&&a.dataUrl.length<=4500000,'素材仅限不超过3MB的PNG/JPEG/WebP');const raw=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));total+=raw.length;check(raw.length>12&&raw.length<=3*1024*1024&&total<=50*1024*1024,'素材总量超过50MB或文件过大');check(a.sha256===await sha(raw),'素材SHA-256校验失败');const valid=m[1]==='png'?raw[0]===137&&raw[1]===80&&raw[2]===78&&raw[3]===71:m[1]==='jpeg'?raw[0]===255&&raw[1]===216:String.fromCharCode(...raw.slice(0,4))==='RIFF'&&String.fromCharCode(...raw.slice(8,12))==='WEBP';check(valid,'图片类型与文件头不匹配');check(m[1]==='png','发布包素材须为编辑器规范化后的PNG；请先上传图片再导出');validatePng(raw);}}
/** Validate a frozen release using each member's own historical rules. No publication side effects. */
export async function verifyArchivedRelease(w){
  assertLibrary(w);await validateAssets(w);
  for(const e of w.entries)if(e.enabled)await verifyReleasedEntry(w,e);
  return w;
}
export async function validateRelease(w){
  assertLibrary(w);
  for(const e of w.entries)assertPublicationBonds(e.level);
  return verifyArchivedRelease(w);
}
export async function exportPackage(w){await validateRelease(w);return encodePackage(w);}
export async function backupArchivedPackage(w){await verifyArchivedRelease(w);return encodePackage(w);}
async function encodePackage(w){const payload=clone(w);return {format:'animal-catcher-release-package',version:1,payload,integrity:{algorithm:'SHA-256',digest:await sha(canonical(payload))}};}
export async function importPackage(input){return decodePackage(input,validateRelease);}
export async function readArchivedPackage(input){return decodePackage(input,verifyArchivedRelease);}
async function decodePackage(input,verify){check(input?.format==='animal-catcher-release-package'&&input.version===1&&input.integrity?.algorithm==='SHA-256','发布包格式无效');check(await sha(canonical(input.payload))===input.integrity.digest,'发布包完整性校验失败');await verify(input.payload);return clone(input.payload);}
export async function importCatalog(w,catalog){check(catalog?.format==='animal-catcher-operating-catalog'&&catalog.version===1&&Array.isArray(catalog.entries),'正式目录格式无效');const next=clone(w);next.entries=clone(catalog.entries);next.retiredLevelIds=clone(catalog.retiredLevelIds??[]);await validateRelease(next);return next;}
export function exportCatalog(w){return {format:'animal-catcher-operating-catalog',version:1,entries:clone(w.entries),retiredLevelIds:clone(w.retiredLevelIds)};}

function validatePng(raw){
 check([137,80,78,71,13,10,26,10].every((v,i)=>raw[i]===v),'PNG签名无效');
 const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);let p=8,header=false,data=false,ended=false;
 while(p+12<=raw.length){const n=view.getUint32(p),kind=String.fromCharCode(...raw.slice(p+4,p+8));check(n<=raw.length-p-12,'PNG数据段截断');
  let crc=0xffffffff;for(let i=p+4;i<p+8+n;i++){crc^=raw[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}check((crc^0xffffffff)>>>0===view.getUint32(p+8+n),'PNG数据段校验失败');
  if(!header){check(kind==='IHDR'&&n===13,'PNG尺寸头无效');check(view.getUint32(p+8)>0&&view.getUint32(p+12)>0&&view.getUint32(p+8)<=1536&&view.getUint32(p+12)<=1536,'素材尺寸须为1至1536像素');header=true;}
  if(kind==='IDAT')data=true;p+=n+12;if(kind==='IEND'){check(n===0&&p===raw.length,'PNG结束数据无效');ended=true;break;}
 }check(header&&data&&ended,'PNG图片数据不完整');
}
