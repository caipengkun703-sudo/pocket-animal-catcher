<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref} from 'vue';
import {displayVersion} from '../../package.json';
import {adoptVisibleBonds,assertPresetQueue} from '../../packages/visible-bonds/authoring.mjs';
import QueueEditor from './QueueEditor.vue';
import AnimalLibrary from './AnimalLibrary.vue';
import OperationsWorkspace from './OperationsWorkspace.vue';
import EconomyConfig from './EconomyConfig.vue';
import AnalysisWorkspace from './AnalysisWorkspace.vue';
import RuleEditor from './RuleEditor.vue';
import {editRules,type RulePatch} from './rule-edit.mjs';
import {createWorkerSession,queueGenerationRequest,exportVerifiedLevel} from './editor-jobs.mjs';
import {workerErrorMessage} from './worker-error.mjs';
import {editLevelQueue,type QueueAction} from './queue-edit.mjs';
import PixelCanvas from './PixelCanvas.vue';
import ImageImporter from './ImageImporter.vue';
import {imageLevel,type ImageApplication} from './image-workflow';
import {boundedTarget,targetRange} from './image-geometry';
import CommitInput from './CommitInput.vue';
import {loadCatalog,validateLevel,assertLevel} from '../../packages/visible-bonds/protocol.mjs';
import type {Level,Ball} from '../../packages/level-format/index.js';
import {assertDraft,assertDraftLevel,changeDraft,clone,createDraft,createHistory,importAsDraft,nextOrder,parseDraftJson,playableLevel,pixelStats,queueNeedsUpdate,resizeBoard,ruleFingerprint} from '../../packages/editor-model/index.js';
import type {Draft,History} from '../../packages/editor-model/index.js';
import {createSaveCoordinator,openDraftStore} from '../../packages/draft-storage/index.js';
import type {DraftStore,SaveCoordinator,SaveState} from '../../packages/draft-storage/index.js';
const workspaceMode=ref<'editor'|'operations'|'economy'|'library'>('editor');
function copyOperatingLevel(l:Level,animalId:string|null){if(!allowedNavigation())return;addDraft(createDraft({order:nextOrder(orders()),level:l,animalId,name:`${l.name} 草稿`.slice(0,80),source:{kind:'import',id:l.id,name:l.name,order:l.order}}));workspaceMode.value='editor';}
type ReleaseRow={levelId:string;animalId:string;sortOrder:number;name:string;version:number;level:Level;verifiedPath:number[]};
const releaseRows=ref<ReleaseRow[]>([]);
const activeRelease=computed(()=>releaseRows.value.find(row=>row.levelId===selected.value));
let loadingRelease=false;
async function showRelease(){
 listFilter.value='release';
 if(releaseRows.value.length||loadingRelease)return;
 loadingRelease=true;
 try{
  const response=await fetch('/editor-content/official.json');
  if(!response.ok)throw Error('正式目录读取失败（'+response.status+'）');
  const rows=await response.json() as ReleaseRow[];
  for(const row of rows){assertLevel(row.level);if(row.levelId!==row.level.id)throw Error('目录与关卡 ID 不匹配');}
  releaseRows.value=rows;
 }catch(e){error.value=(e as Error).message;}finally{loadingRelease=false;}
}
const official=ref<Level[]>([]),drafts=ref<Draft[]>([]),selected=ref(''),loading=ref(true),error=ref(''),message=ref(''),storageError=ref('');
const saveStates=ref<Record<string,SaveState>>({}),search=ref(''),listFilter=ref('all');
const tab=ref<'canvas'|'json'|'image'|'queue'|'analysis'>('canvas'),tool=ref<'brush'|'eraser'|'fill'|'picker'>('brush'),color=ref(1),mirror=ref(false),grid=ref(true),zoom=ref(100);
const canvasRef=ref<InstanceType<typeof PixelCanvas>|null>(null),importInput=ref<HTMLInputElement|null>(null);
const activeDraft=computed(()=>drafts.value.find(d=>d.id===selected.value)??null);
const level=computed(()=>activeDraft.value?.level??official.value.find(l=>l.id===selected.value)??activeRelease.value?.level??null);
const jsonDirty=computed(()=>activeDraft.value?.pendingJson!==null&&activeDraft.value?.pendingJson!==undefined);
const jsonText=computed(()=>activeDraft.value?.pendingJson??JSON.stringify(level.value,null,2));
const stats=computed(()=>level.value?pixelStats(level.value):{colors:Array(6).fill(0),capacity:Array(6).fill(0),total:0,balls:0,balanced:true});
const check=computed(()=>level.value?validateLevel(level.value):{valid:false,errors:['请选择关卡'],warnings:[]});
const canRun=computed(()=>check.value.valid&&!jsonDirty.value&&!workerKind.value&&!painting.value);
const queueDirty=computed(()=>activeDraft.value?queueNeedsUpdate(activeDraft.value):false);
const state=computed(()=>activeDraft.value?saveStates.value[activeDraft.value.id]:null);
const statusText=(status?:string)=>({unsaved:'未保存',saving:'保存中',saved:'已保存',error:'保存失败'}[status??'']??'未保存');
const match=(order:number,name:string,status:string)=>search.value.toLowerCase().trim().split(/\s+/).every(q=>`${order} ${name} ${status}`.toLowerCase().includes(q));
const officialList=computed(()=>listFilter.value==='draft'?[]:official.value.filter(l=>match(l.order,l.name,'历史 只读')));
const draftList=computed(()=>listFilter.value==='official'?[]:drafts.value.filter(d=>match(d.level.order,d.level.name,`草稿 ${statusText(saveStates.value[d.id]?.status)} ${validateLevel(d.level).valid?'可验证':'待配置'}`)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
const budget=ref(5000),workerKind=ref<'solve'|'queue'|null>(null),solverResult=ref<{status:string;path?:number[]|null;visits?:number;verified?:boolean}|null>(null),elapsed=ref(0),invalidated=ref(false),showErrors=ref(false);
const revisionKey=computed(()=>activeDraft.value?`${activeDraft.value.id}:${activeDraft.value.revision}`:`${selected.value}:${activeRelease.value?'release':'official'}`);
const analysisDocuments=computed(()=>[...releaseRows.value.map(row=>({level:row.level,revision:row.levelId+':release'})),...official.value.map(level=>({level,revision:level.id+':official'})),...drafts.value.map(d=>({level:d.level,revision:d.id+':'+d.revision}))]);
const painting=ref(false),historyTick=ref(0);
type Snapshot=Pick<Draft,'level'|'targetPixels'|'queueBasis'|'animalId'>;
const histories=new Map<string,History<Snapshot>>();
const canUndo=computed(()=>{historyTick.value;return histories.get(selected.value)?.canUndo??false;});
const canRedo=computed(()=>{historyTick.value;return histories.get(selected.value)?.canRedo??false;});
const jobs=createWorkerSession(()=>revisionKey.value),solverRevision=ref<string|null>(null);
let strokeBefore:Snapshot|null=null,store:DraftStore|null=null,saver:SaveCoordinator|null=null;
let confirmationAction:(()=>void|Promise<void>)|null=null;
const confirm=ref<{title:string;text:string;button:string}|null>(null),newOpen=ref(false),newName=ref(''),newOrder=ref(31),newSize=ref(28),modalBusy=ref(false);
const toolItems=[{id:'brush',name:'画笔',icon:'✎',key:'B'},{id:'eraser',name:'橡皮',icon:'▱',key:'E'},{id:'fill',name:'填充',icon:'▨',key:'F'},{id:'picker',name:'吸管',icon:'⌖',key:'I'}] as const;
function snapshot(d:Draft):Snapshot{return clone({level:d.level,targetPixels:d.targetPixels,queueBasis:d.queueBasis,animalId:d.animalId??null});}
function history(d:Draft){if(!histories.has(d.id))histories.set(d.id,createHistory<Snapshot>(100));return histories.get(d.id)!;}
function clearProof(){if(solverResult.value||workerKind.value==='solve')invalidated.value=true;solverResult.value=null;solverRevision.value=null;stopWorker();}
function stopWorker(){jobs.stop();workerKind.value=null;}
function updateList(d:Draft){const i=drafts.value.findIndex(x=>x.id===d.id);if(i<0)drafts.value.push(d);else drafts.value[i]=d;}
function changed(d:Draft){updateList(d);clearProof();if(saver)saver.changed(d);else saveStates.value[d.id]={status:'error',error:storageError.value||'草稿存储尚未就绪，请重试或导出备份',savedRevision:-1,version:null};}
function orders(){return [...official.value.map(l=>l.order),...drafts.value.map(d=>d.level.order)];}
function addDraft(d:Draft){d.level=adoptVisibleBonds(d.level);d.targetPixels=boundedTarget(d.targetPixels.min,d.targetPixels.max,d.level.board.width,d.level.board.height);updateList(d);selected.value=d.id;history(d);changed(d);invalidated.value=false;tab.value='canvas';message.value='已创建独立草稿，正式关卡保持不变。';}
function ensureDraft():Draft {
 if(activeDraft.value)return activeDraft.value;const l=level.value;if(!l)throw Error('请先选择关卡');
 const d=createDraft({order:nextOrder(orders()),level:l,animalId:activeRelease.value?.animalId,name:`${l.name} 草稿`.slice(0,80),source:{kind:'official',id:l.id,name:l.name,order:l.order}});addDraft(d);return d;
}
function edit(patch:Partial<Draft>,withHistory=true,explicitOrder=false){try{const wasOfficial=!activeDraft.value,oldName=level.value?.name,d=ensureDraft(),before=snapshot(d);const update=clone(patch);if(update.level)update.level=adoptVisibleBonds(update.level);if(wasOfficial&&update.level){if(!explicitOrder)update.level.order=d.level.order;if(update.level.name===oldName)update.level.name=d.level.name;}const next=changeDraft(d,update);if(withHistory){history(d).push(before,snapshot(next));historyTick.value++;}changed(next);error.value='';}catch(e){error.value=(e as Error).message;}}
function editLevel(next:Level){edit({level:next});}
function ruleAction(patch:RulePatch){if(!level.value||jsonDirty.value||painting.value)return;try{const next=editRules(level.value,patch);edit({level:next});tab.value='queue';}catch(e){error.value=(e as Error).message;}}
function requestClearBonds(){const expected=revisionKey.value;ask('清除全部静态绑定','将解除所有静态绑定，可一次撤销。','确认清除',()=>{if(expected!==revisionKey.value)throw Error('草稿已变化，请重新确认');queueAction({type:'clearBonds'});});}
function queueAction(action:QueueAction){if(!level.value||jsonDirty.value||painting.value)return;try{const next=clone(level.value);next.queue=editLevelQueue(adoptVisibleBonds(next),action);if(JSON.stringify(next.queue)===JSON.stringify(level.value.queue))return;delete next.referenceSolution;edit({level:next});tab.value='queue';}catch(e){error.value=(e as Error).message;}}
function generateQueue(){if(!level.value)return;const request=queueGenerationRequest(level.value,()=>revisionKey.value,()=>runWorker('queue'));if(request.needsConfirmation)ask('覆盖现有队列','重新生成将覆盖当前队列（可一次撤销）。','确认覆盖',request.run);else request.run();}
const proofValid=computed(()=>solverRevision.value===revisionKey.value&&solverResult.value?.status==='solved'&&solverResult.value.verified===true&&!!solverResult.value.path?.length);
function createImageDraft(result:ImageApplication){
 if(jsonDirty.value||painting.value)return;
 try{const order=nextOrder(orders()),d=createDraft({order,size:result.size,name:result.name,animalId:result.animalId,source:{kind:'import',id:result.sourceName,name:result.sourceName,order}});d.level=imageLevel(d.level,result);d.targetPixels=clone(result.targetPixels);d.queueBasis=null;addDraft(d);workspaceMode.value='editor';message.value=`已从图片创建 #${order} 独立草稿（${result.count} 个像素），正在自动保存。请生成捕捉球并求解。`;}catch(e){error.value=(e as Error).message;}
}
function applyImage(result:ImageApplication){
 const d=activeDraft.value;if(!d||jsonDirty.value||painting.value)return;
 const expected=revisionKey.value,payload=clone(result);
 ask('覆盖当前草稿',`将替换「${d.level.name}」的画布、调色板和目标范围，清空捕捉球队列及旧求解结果。${payload.animalId?'关联动物将设为 '+payload.animalId+'。':''}整个操作可一次撤销/重做。`,'确认应用图片',()=>{
  if(revisionKey.value!==expected||!activeDraft.value)throw Error('草稿已切换或修改，请重新确认图片应用');
  edit({level:imageLevel(activeDraft.value.level,payload),animalId:payload.animalId??activeDraft.value.animalId??null,targetPixels:payload.targetPixels,queueBasis:null,pendingJson:null});workspaceMode.value='editor';tab.value='canvas';message.value=`已应用 ${payload.count} 个图片像素，正在自动保存；请重新生成捕捉球并求解。`;
 });
}
function allowedNavigation(){canvasRef.value?.end();if(jsonDirty.value){error.value='当前 JSON 文本尚未应用。请先应用或放弃文本修改；文本会随草稿保存。';return false;}return true;}
function select(id:string){if(!allowedNavigation())return;clearProof();selected.value=id;invalidated.value=false;error.value='';message.value='';showErrors.value=false;historyTick.value++;}
function openNew(){if(!allowedNavigation())return;newOrder.value=nextOrder(orders());newName.value=`新动物 ${newOrder.value}`;newSize.value=28;newOpen.value=true;error.value='';}
function createNew(){try{if(orders().includes(Number(newOrder.value)))throw Error('这个编号已被使用，请选择未占用的编号');const d=createDraft({order:Number(newOrder.value),size:Number(newSize.value),name:newName.value.trim()});d.targetPixels=boundedTarget(500,600,d.level.board.width,d.level.board.height);addDraft(d);newOpen.value=false;}catch(e){error.value=(e as Error).message;}}
function duplicate(){if(!level.value||!allowedNavigation())return;const l=clone(level.value),d=activeDraft.value;const copy=createDraft({order:nextOrder(orders()),level:l,animalId:d?.animalId??activeRelease.value?.animalId,name:`${l.name} 副本`.slice(0,80),source:{kind:d?'draft':'official',id:d?.id??l.id,name:l.name,order:l.order}});if(d){copy.targetPixels=clone(d.targetPixels);copy.queueBasis=d.queueBasis;}addDraft(copy);}
function ask(title:string,text:string,button:string,action:()=>void|Promise<void>){confirm.value={title,text,button};confirmationAction=action;}
async function confirmAction(){if(!confirmationAction)return;modalBusy.value=true;try{await confirmationAction();confirm.value=null;confirmationAction=null;}catch(e){error.value=(e as Error).message;}finally{modalBusy.value=false;}}
function deleteDraft(){const d=activeDraft.value;if(!d)return;ask('删除草稿',`将删除「${d.level.name}」及其本地保存记录。正式关卡不会受到影响。此操作无法撤销，建议先导出备份。`,'确认删除',async()=>{canvasRef.value?.end();if(saver)await saver.remove(d.id);drafts.value=drafts.value.filter(x=>x.id!==d.id);delete saveStates.value[d.id];histories.delete(d.id);selected.value=official.value[0]?.id??drafts.value[0]?.id??'';clearProof();message.value='草稿已删除。';});}
function beginPaint(){const d=ensureDraft();painting.value=true;strokeBefore=snapshot(d);}
function paint(cells:number[]){if(level.value)edit({level:{...clone(level.value),board:{...clone(level.value.board),cells}}},false);}
function endPaint(){if(strokeBefore&&activeDraft.value){history(activeDraft.value).push(strokeBefore,snapshot(activeDraft.value));historyTick.value++;}strokeBefore=null;painting.value=false;}
function pick(c:number){if(c<0){tool.value='eraser';message.value='已吸取空白像素（−1），切换为橡皮。';}else{color.value=c;tool.value='brush';message.value=`已吸取颜色 ${c}。`;}}
function undo(redo=false){if(jsonDirty.value||painting.value||!activeDraft.value)return;const d=activeDraft.value,h=history(d),previous=redo?h.redo(snapshot(d)):h.undo(snapshot(d));if(previous)edit(previous,false);historyTick.value++;}
function clearCanvas(){if(jsonDirty.value)return;ask('清空画布','所有像素将变为 −1；球队列会保留并标记需要检查。清空后可撤销。','确认清空',()=>{if(level.value)editLevel({...clone(level.value),board:{...clone(level.value.board),cells:Array(level.value.board.cells.length).fill(-1)}});});}
function resizePreset(val:string){const [width,height]=val.split('x').map(Number);resize(width,height??width);}
function resize(size:number,height=size){if(!level.value||jsonDirty.value)return;try{const next=resizeBoard(level.value.board,size,height);if(size===level.value.board.width&&height===level.value.board.height)return;const apply=()=>{if(level.value)edit({level:{...clone(level.value),board:next},targetPixels:boundedTarget(activeDraft.value?.targetPixels.min??500,activeDraft.value?.targetPixels.max??600,size,height)});};const old=level.value.board,crop=old.cells.some((c,i)=>c>=0&&(i%old.width>=size||Math.floor(i/old.width)>=height));if(crop)ask('调整画布尺寸',`改为 ${size}×${height} 会裁去右侧或下侧的部分像素，内容按左上角对齐。调整后可撤销。`,'确认调整',apply);else apply();}catch(e){error.value=(e as Error).message;}}
function field(key:'name'|'order'|'emoji',event:Event){if(!level.value)return;const input=event.target as HTMLInputElement;try{const l=clone(level.value);if(key==='order'){const n=Number(input.value);if(official.value.some(x=>x.order===n)||drafts.value.some(d=>d.id!==selected.value&&d.level.order===n))throw Error('该编号已占用；草稿身份由唯一 ID 决定，不会覆盖同编号关卡。');l.order=n;}else l[key]=input.value.trim();assertDraftLevel(l);edit({level:l},true,key==='order');}catch(e){error.value=(e as Error).message;input.value=String(level.value[key]);}}
function paletteChange(index:number,event:Event){if(!level.value)return;const input=event.target as HTMLInputElement,value=input.value;if(!/^#[\da-f]{6}$/i.test(value)){error.value='颜色必须采用 #RRGGBB 格式';input.value=level.value.palette[index];return;}const l=clone(level.value);l.palette[index]=value.toLowerCase();editLevel(l);}
function targetChange(key:'min'|'max',event:Event){const d=activeDraft.value,input=event.target as HTMLInputElement;if(!d)return;try{const t={...d.targetPixels,[key]:Number(input.value)};targetRange(t.min,t.max,d.level.board.width,d.level.board.height);edit({targetPixels:t});}catch(e){error.value=(e as Error).message;}input.value=String(activeDraft.value?.targetPixels[key]);}
function seedChange(event:Event){if(!level.value)return;const input=event.target as HTMLInputElement,l=clone(level.value);l.generation.seed=Number(input.value);try{assertDraftLevel(l);editLevel(l);}catch(e){error.value=(e as Error).message;input.value=String(level.value.generation.seed);}}
function jsonInput(event:Event){const value=(event.target as HTMLTextAreaElement).value;edit({pendingJson:value},false);tab.value='json';}
function applyJson(){if(!activeDraft.value||!jsonDirty.value)return;try{const content=parseDraftJson(activeDraft.value,activeDraft.value.pendingJson!,orders());edit({level:content,pendingJson:null,targetPixels:boundedTarget(activeDraft.value.targetPixels.min,activeDraft.value.targetPixels.max,content.board.width,content.board.height)});message.value='JSON 已应用。画布和属性现在使用同一份数据。';}catch(e){error.value=(e as Error).message;}}
function discardJson(){if(activeDraft.value)edit({pendingJson:null},false);message.value='已放弃未应用文本，画布数据未改变。';}
async function save(){const d=activeDraft.value;if(!d)return;canvasRef.value?.end();try{if(!saver)throw Error(storageError.value||'IndexedDB 尚未就绪');await saver.flush(d.id);message.value='草稿已保存到当前浏览器。';}catch(e){error.value=(e as Error).message;}}
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportDraft(){const d=ensureDraft();download(assertDraft(clone(d)),`${d.id}.draft.json`);message.value='已导出草稿文件，包含未完成画布及待应用 JSON。';}
function runtimeLevel(){showErrors.value=true;if(jsonDirty.value){error.value='请先应用 JSON 文本，再执行正式关卡操作。';return null;}try{return playableLevel(activeDraft.value??level.value);}catch(e){error.value='正式协议未通过：'+(e as Error).message;return null;}}
function exportLevel(){try{const l=exportVerifiedLevel(activeDraft.value??level.value,solverResult.value,solverRevision.value,revisionKey.value);download(l,`${l.id}.level.json`);}catch(e){error.value=(e as Error).message;}}
function previewGame(){const l=runtimeLevel();if(!l)return;try{sessionStorage.setItem('animal-catcher-editor-preview',JSON.stringify(l));if(!window.open(`/game/?preview=1&revision=${Date.now()}`,'_blank'))throw Error('浏览器阻止了新窗口，请允许本站打开试玩');message.value='已打开试玩，正式游戏存档保持不变。';}catch(e){error.value=(e as Error).message;}}
async function importFile(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file||!allowedNavigation())return;try{if(file.size>2*1024*1024)throw Error('请选择不超过 2 MB 的 JSON 文件');const content=JSON.parse(await file.text());if(content?.format!=='animal-catcher-editor-draft')assertLevel(content);const imported=importAsDraft(content,orders());assertPresetQueue(imported.level.queue);addDraft(imported);message.value='已导入为新的独立草稿，重复编号已避让。';}catch(e){error.value=(e as Error).message;}}
function runWorker(kind:'solve'|'queue'){
 if(painting.value||jsonDirty.value||!level.value)return;const l=kind==='solve'?runtimeLevel():clone(level.value);if(!l)return;
 if(kind==='queue'&&!l.board.cells.some(v=>v>=0)){error.value='请先绘制像素，再生成捕捉球队列。';return;}if(kind==='queue')ensureDraft();
 stopWorker();solverResult.value=null;error.value='';workerKind.value=kind;const token=revisionKey.value,started=performance.now();
 try{
 const current=kind==='solve'?new Worker(new URL('./solver.worker.ts',import.meta.url),{type:'module'}):new Worker(new URL('./queue.worker.ts',import.meta.url),{type:'module'});
 jobs.start(current,data=>{stopWorker();if(data.type==='error'){error.value=workerErrorMessage(data);return;}if(kind==='solve'){solverResult.value=data.result;solverRevision.value=token;elapsed.value=Math.round(performance.now()-started);invalidated.value=false;}else if(level.value){const next={...clone(level.value),queue:data.queue as Ball[][]};edit({level:next,queueBasis:ruleFingerprint(next)});message.value='已按原核心规则生成捕捉球队列，请重新求解验证。';}},message=>{error.value=message;stopWorker();});current.postMessage({level:clone(level.value),budget:Math.min(50000,Math.max(100,Number(budget.value)||5000))});
 }catch(e){stopWorker();error.value=workerErrorMessage(e);}
}
async function connectStorage(){if(saver)return;try{store=await openDraftStore();const rows=await store.list();saver=createSaveCoordinator(store,(id,status)=>{saveStates.value[id]=status;});for(const row of rows){if(!drafts.value.some(d=>d.id===row.draft.id)){updateList(row.draft);saver.register(row.draft,row.version);}}for(const d of drafts.value)if(!saver.state(d.id))saver.changed(d);storageError.value='';if(!selected.value&&drafts.value.length)selected.value=[...drafts.value].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0].id;}catch(e){storageError.value='本地草稿存储不可用：'+(e as Error).message;}}
function beforeUnload(e:BeforeUnloadEvent){if(saver?.hasUnsaved||(!saver&&drafts.value.length)){void saver?.flushAll().catch(()=>{});e.preventDefault();e.returnValue='';}}
function visibility(){if(document.visibilityState==='hidden')void saver?.flushAll().catch(()=>{});}
function keyboard(e:KeyboardEvent){if(workspaceMode.value==='library')return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if((e.target as HTMLElement)?.matches('input'))(e.target as HTMLInputElement).blur();void save();return;}if((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')||confirm.value||newOpen.value)return;if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();undo(e.key.toLowerCase()==='y'||e.shiftKey);}else if(!e.ctrlKey&&!e.metaKey){const t=toolItems.find(x=>x.key.toLowerCase()===e.key.toLowerCase());if(t)tool.value=t.id;}}
onMounted(async()=>{await Promise.all([connectStorage(),(async()=>{try{official.value=await loadCatalog(new URL('/levels/index.json',location.href));}catch(e){error.value=(e as Error).message;}})()]);if(!selected.value)selected.value=official.value[0]?.id??'';loading.value=false;window.addEventListener('beforeunload',beforeUnload);document.addEventListener('visibilitychange',visibility);window.addEventListener('keydown',keyboard);});
onBeforeUnmount(()=>{stopWorker();saver?.dispose();store?.close();window.removeEventListener('beforeunload',beforeUnload);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('keydown',keyboard);});
</script>

<template>
 <div class="workspace">
  <aside class="sidebar">
   <div class="brand"><span class="brand-mark">✦</span><div>动物捕捉器<small>像素关卡工作台</small></div></div>
   <nav class="filter-tabs"><button :class="{active:workspaceMode==='editor'}" @click="workspaceMode='editor'">关卡制作</button><button :class="{active:workspaceMode==='operations'}" @click="allowedNavigation()&&(workspaceMode='operations')">正式关卡管理</button><button :class="{active:workspaceMode==='economy'}" @click="allowedNavigation()&amp;&amp;(workspaceMode='economy')">运营参数</button></nav>
   <button class="library-entry" :aria-current="workspaceMode==='library'?'page':undefined" @click="allowedNavigation()&&(workspaceMode='library')">动物素材库</button>
   <label class="search"><span>⌕</span><input v-model="search" aria-label="搜索编号、名称或状态" placeholder="编号、名称或状态" /></label>
   <div class="filter-tabs"><button :class="{active:listFilter==='all'}" @click="listFilter='all'">全部</button><button :class="{active:listFilter==='release'}" @click="showRelease">正式</button><button :class="{active:listFilter==='official'}" @click="listFilter='official'">历史</button><button :class="{active:listFilter==='draft'}" @click="listFilter='draft'">草稿</button></div>
   <div class="library-scroll">
    <section v-if="listFilter==='release'" class="library-group"><h2>正式关卡 <span>{{ releaseRows.length }} · 只读</span></h2><button v-for="row in releaseRows.filter(row=>match(row.sortOrder,row.name,row.levelId))" :key="row.levelId" class="level-item" :class="{selected:selected===row.levelId}" @click="select(row.levelId)"><span class="level-name">{{ row.name }}<small>#{{ row.sortOrder }} · v{{ row.version }}</small></span></button></section>
    <section v-if="listFilter!=='official' && listFilter!=='release'" class="library-group"><h2>我的草稿 <span>{{ drafts.length }}</span></h2><p v-if="!draftList.length" class="empty-note">{{ drafts.length?'没有匹配草稿':'从一张空白画布开始' }}</p><button v-for="d in draftList" :key="d.id" class="level-item" :class="{selected:selected===d.id}" @click="select(d.id)"><span class="level-emoji">{{ d.level.emoji }}</span><span class="level-name">{{ d.level.name }}<small>#{{ d.level.order }} · {{ statusText(saveStates[d.id]?.status) }}</small></span></button></section>
    <section v-if="listFilter!=='draft' && listFilter!=='release'" class="library-group"><h2>历史关卡 <span>{{ official.length }} · 只读</span></h2><button v-for="l in officialList" :key="l.id" class="level-item" :class="{selected:selected===l.id}" @click="select(l.id)"><span class="level-emoji">{{ l.emoji }}</span><span class="level-name">{{ l.name }}<small>#{{ String(l.order).padStart(2,'0') }} · 历史</small></span></button></section>
   </div>
   <section class="drawing-tools"><h2>绘制工具</h2><div class="tool-grid"><button v-for="item in toolItems" :key="item.id" :class="{active:tool===item.id}" :aria-pressed="tool===item.id" @click="tool=item.id"><span>{{ item.icon }}</span>{{ item.name }}<kbd>{{ item.key }}</kbd></button></div><label class="mirror-toggle"><input v-model="mirror" type="checkbox" />左右镜像绘制</label></section>
   <div class="sidebar-footer"><span class="version-tag">V{{displayVersion}}</span><span>本地 IndexedDB 草稿</span></div>
  </aside>
  <AnimalLibrary v-if="workspaceMode==='library'" :current-name="activeDraft?.level.name??null" :disabled="loading||jsonDirty||painting" @create="createImageDraft" @apply="applyImage"/>
  <EconomyConfig v-if="workspaceMode==='economy'"/>
  <OperationsWorkspace v-if="workspaceMode==='operations'" :drafts="drafts" :current-draft-id="activeDraft?.id??''" @copy-draft="copyOperatingLevel"/>
  <main v-show="workspaceMode==='editor'" class="main-workspace">
   <header class="topbar"><div class="topbar-title">像素画布 <span>/</span> {{ activeDraft?'草稿编辑':'历史关卡' }}</div><div class="top-actions"><button class="button primary" :disabled="loading" @click="openNew">新建</button><button class="button" :disabled="!level||jsonDirty" @click="duplicate">复制</button><button class="button" :disabled="!activeDraft||painting" @click="save">保存</button><button class="button" :disabled="loading" @click="importInput?.click()">导入</button><button class="button" :disabled="!level" @click="exportDraft">导出草稿</button><button class="button" :disabled="!canRun||!proofValid" title="需要通过正式协议及无道具求解" @click="exportLevel">导出关卡</button><button class="button play" :disabled="!canRun" @click="previewGame">{{proofValid?'已验证试玩':'调试试玩（未验证）'}}</button></div></header>
   <input ref="importInput" type="file" class="visually-hidden" accept=".json,application/json" aria-label="导入草稿或正式关卡" @change="importFile" />
   <div class="content">
    <div v-if="storageError" class="notice error" role="alert">{{ storageError }} <button class="text-button" @click="connectStorage">重试连接</button></div>
    <div v-if="error" class="notice error" role="alert">{{ error }}<button aria-label="关闭错误提示" @click="error=''">×</button></div>
    <div v-if="message" class="notice" role="status">{{ message }}</div>
    <div v-if="loading" class="loading-card">正在载入正式关卡和本地草稿…</div>
    <template v-if="level&&!loading">
     <div class="page-heading"><div><div class="eyebrow">{{ activeDraft?'MY DRAFT':activeRelease?'正式关卡':'HISTORICAL COLLECTION' }}</div><h1>{{ level.emoji }} {{ level.name }} <span>#{{ activeRelease?.sortOrder??level.order }}</span></h1><p>{{ activeDraft?'绘制属于你的动物，草稿会自动保存在当前浏览器。':activeRelease?'正式关卡只读，可复制为独立草稿。':'历史关卡只读；开始绘制或修改属性时，自动创建独立草稿。' }}</p></div><div class="save-badge" :class="state?.status??'official'" role="status">{{ activeDraft?statusText(state?.status):activeRelease?'正式关卡 · 只读':'历史关卡 · 受保护' }}<small v-if="activeDraft&&state?.status==='saved'">{{ new Date(activeDraft.updatedAt).toLocaleTimeString('zh-CN',{hour12:false}) }}</small></div></div>
     <div v-if="state?.status==='error'" class="notice error" role="alert">保存失败：{{ state.error }} <button @click="save">重试保存</button><button @click="exportDraft">导出备份</button></div>
     <div v-if="jsonDirty" class="notice warning">JSON 文本尚未应用，已随草稿保存；画布编辑和正式操作暂时锁定，避免相互覆盖。<button @click="applyJson">应用 JSON</button><button @click="discardJson">放弃文本修改</button></div>
     <div class="editor-layout" :class="{'queue-layout':tab==='queue','analysis-layout':tab==='analysis'}">
      <section class="main-column">
       <div class="panel canvas-panel"><div class="canvas-toolbar"><div class="tabs" role="tablist"><button role="tab" :aria-selected="tab==='canvas'" :class="{active:tab==='canvas'}" @click="tab='canvas'">可视化画布</button><button role="tab" :aria-selected="tab==='image'" :class="{active:tab==='image'}" :disabled="jsonDirty" @click="tab='image'">图片生成</button><button role="tab" :aria-selected="tab==='queue'" :class="{active:tab==='queue'}" :disabled="jsonDirty" @click="tab='queue'">捕捉球队列</button><button role="tab" :aria-selected="tab==='analysis'" :class="{active:tab==='analysis'}" @click="tab='analysis'">关卡分析</button><button role="tab" :aria-selected="tab==='json'" :class="{active:tab==='json'}" @click="tab='json'">JSON 编辑 <span v-if="jsonDirty">●</span></button></div><div v-show="tab!=='analysis'" class="history-controls"><button aria-label="撤销" :disabled="!canUndo||jsonDirty||painting" @click="undo()">↶ 撤销</button><button aria-label="重做" :disabled="!canRedo||jsonDirty||painting" @click="undo(true)">↷ 重做</button></div></div>
        <template v-if="tab==='canvas'"><div class="zoom-toolbar"><span class="canvas-dimensions">{{ level.board.width }} × {{ level.board.height }}</span><label><input v-model="grid" type="checkbox" />网格</label><button aria-label="缩小画布" @click="zoom=Math.max(25,zoom-25)">−</button><label class="zoom-value"><input v-model.number="zoom" aria-label="缩放百分比" type="number" min="25" max="400" @change="zoom=Math.max(25,Math.min(400,zoom||100))" />%</label><button aria-label="放大画布" @click="zoom=Math.min(400,zoom+25)">＋</button><button @click="canvasRef?.fit()">适应窗口</button></div><PixelCanvas :rows="level.board.height" ref="canvasRef" :cells="level.board.cells" :size="level.board.width" :palette="level.palette" :tool="tool" :color="color" :mirror="mirror" :grid="grid" :zoom="zoom" :disabled="jsonDirty" @begin="beginPaint" @paint="paint" @end="endPaint" @pick="pick" @zoom="zoom=$event" /></template>
        <template v-else-if="tab==='image'"><ImageImporter :rows="level.board.height" :key="selected" :palette="level.palette" :can-apply-current="!!activeDraft" :recommended-order="nextOrder(orders())" :size="level.board.width" :target-min="activeDraft?.targetPixels.min??500" :target-max="activeDraft?.targetPixels.max??600" :disabled="jsonDirty||painting" @create="createImageDraft" @apply="applyImage" @close="tab='canvas'" /></template>
        <template v-else-if="tab==='queue'"><QueueEditor :key="selected" :level="level" :disabled="jsonDirty||painting" @action="queueAction" @clear-bonds="requestClearBonds" /><RuleEditor :key="selected" :level="level" :disabled="jsonDirty||painting" @change="ruleAction" /></template>
        <template v-else-if="tab==='json'"><p class="json-help">编辑同一份关卡内容；不要求球队列完整。ID 由草稿系统维护。未应用的文本也会保存。</p><textarea class="json-source" :value="jsonText" aria-label="关卡 JSON 源数据" spellcheck="false" @input="jsonInput"></textarea><div class="json-actions"><button class="button" :disabled="!jsonDirty" @click="discardJson">放弃文本修改</button><button class="button primary" :disabled="!jsonDirty" @click="applyJson">应用 JSON</button></div></template>
        <AnalysisWorkspace v-show="tab==='analysis'" :level="level" :revision-key="revisionKey" :proof="proofValid?(solverResult?.path??null):(activeRelease?.verifiedPath??null)" :available="check.valid&&!jsonDirty&&!painting&&!workerKind" :active="tab==='analysis'" :documents="analysisDocuments" />
       </div>
       <section v-show="tab!=='analysis'" class="panel palette-panel"><div class="panel-heading"><div><h2>六色调色板</h2><p>选择颜色绘制，也可以修改 HEX 色值。</p></div><span>当前：色 {{ color }}</span></div><div class="palette-grid"><div v-for="(hex,i) in level.palette" :key="i" class="palette-item" :class="{selected:color===i}"><button class="swatch" :style="{background:hex}" :aria-label="`选择颜色 ${i}`" :aria-pressed="color===i" @click="color=i;tool='brush'"><span v-if="color===i">✓</span></button><label>色 {{ i }} <span>{{ stats.colors[i] }} 像素</span><CommitInput :value="hex" :aria-label="`颜色 ${i} HEX`" :disabled="jsonDirty" maxlength="7" @commit="paletteChange(i,$event)" /></label></div></div></section>
       <section v-show="tab!=='analysis'" class="panel queue-panel"><details><summary>捕捉球队列 <span>{{ stats.balls }} 颗 · 四列 · 三排可见</span></summary><div class="queue-columns"><div v-for="(column,c) in level.queue" :key="c"><h3>第 {{ c+1 }} 列</h3><ol><li v-for="(ball,row) in column" :key="`${ball.id}-${row}`" :class="{'below-fold':row>=3}"><span class="ball-swatch" :style="{background:level.palette[ball.c]}">{{ ball.n }}</span><span>ID {{ ball.id }}<small v-if="ball.bond">绑定 {{ ball.bond }}</small></span></li><li v-if="!column.length">待生成</li></ol></div></div></details></section>
      </section>
      <aside v-show="tab!=='analysis'" class="inspector">
       <section class="panel"><div class="panel-heading"><h2>关卡属性</h2><span>{{ activeDraft?'草稿':'只读源文件' }}</span></div><div class="property-fields"><label>名称<CommitInput :value="level.name" :disabled="jsonDirty" maxlength="80" aria-label="关卡名称" @commit="field('name',$event)" /></label><div class="two-fields"><label>编号<CommitInput type="number" :value="level.order" :disabled="jsonDirty" min="1" max="10000" aria-label="关卡编号" @commit="field('order',$event)" /></label><label>图标<CommitInput :value="level.emoji" :disabled="jsonDirty" maxlength="20" aria-label="关卡图标" @commit="field('emoji',$event)" /></label></div><label>画布尺寸<select :value="level.board.width===level.board.height?level.board.width:level.board.width+'x'+level.board.height" :disabled="jsonDirty" aria-label="画布尺寸预设" @change="($event.target as HTMLSelectElement).value!=='custom'&&resizePreset(($event.target as HTMLSelectElement).value)"><option v-for="n in [22,26,28,32]" :key="n" :value="n">{{ n }} × {{ n }}</option><option v-for="s in ['32x24','36x24','24x32']" :key="s" :value="s">{{s}}</option><option value="custom">自定义</option></select></label><label class="custom-size">边长（1–64）<CommitInput type="number" :value="level.board.width" :disabled="jsonDirty" min="1" max="64" aria-label="自定义边长" @commit="resize(Number(($event.target as HTMLInputElement).value))" /></label><button class="button danger-quiet" :disabled="jsonDirty" @click="clearCanvas">清空画布</button></div></section>
       <section class="panel stats-panel"><div class="panel-heading"><h2>像素统计</h2><span>实时</span></div><div class="pixel-total"><strong>{{ stats.total }}</strong><span>/ {{ level.board.cells.length }} 有效像素</span></div><template v-if="activeDraft"><div class="two-fields target-fields"><label>目标最小值<CommitInput type="number" :value="activeDraft.targetPixels.min" :disabled="jsonDirty" min="0" :max="level.board.cells.length" aria-label="目标像素最小值" @commit="targetChange('min',$event)" /></label><label>目标最大值<CommitInput type="number" :value="activeDraft.targetPixels.max" :disabled="jsonDirty" min="0" :max="level.board.cells.length" aria-label="目标像素最大值" @commit="targetChange('max',$event)" /></label></div><p class="target-note" :class="{met:stats.total>=activeDraft.targetPixels.min&&stats.total<=activeDraft.targetPixels.max}">{{ stats.total<activeDraft.targetPixels.min?`距目标还差 ${activeDraft.targetPixels.min-stats.total} 像素`:stats.total>activeDraft.targetPixels.max?'已超过目标范围':'已达到目标范围' }}</p></template><div class="color-counts"><div v-for="(n,i) in stats.colors" :key="i"><i :style="{background:level.palette[i]}"></i><span>色 {{ i }}</span><b>{{ n }}</b><small>容量 {{ stats.capacity[i] }}</small></div></div></section>
       <section class="panel validation-panel"><div class="panel-heading"><h2>捕捉球与验证</h2><span :class="stats.balanced?'good-text':'warning-text'">{{ stats.balanced?'容量一致':'容量待配置' }}</span></div><p v-if="queueDirty" class="queue-warning">{{ stats.balls?'像素或规则已变更，请检查手动队列容量及协议，必要时重新生成，再验证关卡。':'尚未生成捕捉球。可以先绘制并保存草稿。' }}</p><label class="seed-field">生成种子<CommitInput type="number" :value="level.generation.seed" :disabled="jsonDirty" min="0" max="4294967295" aria-label="生成种子" @commit="seedChange" /></label><button class="button full" :disabled="jsonDirty||!stats.total||!!workerKind||painting" @click="generateQueue">使用原规则生成捕捉球</button><div class="formal-status" :class="check.valid&&!jsonDirty?'valid':'pending'"><strong>{{ jsonDirty?'JSON 待应用':check.valid?'正式协议通过':'仅可保存为草稿' }}</strong><p>{{ check.valid&&!jsonDirty?'可求解及调试试玩；正式导出须通过无道具求解。':'正式导出、试玩及求解已锁定；草稿保存不受影响。' }}</p><button class="text-button" @click="showErrors=!showErrors">{{ showErrors?'收起检查详情':'查看协议检查' }}</button><ul v-if="showErrors"><li v-for="item in check.errors" :key="item">{{ item }}</li><li v-if="check.valid">数据结构和容量守恒通过，仍需单独求解。</li></ul></div><p v-if="invalidated" class="stale-result" role="status">数据已修改，旧求解结果已失效。</p><label class="budget-field">搜索节点预算<input v-model.number="budget" type="number" min="100" max="50000" :disabled="!!workerKind" /></label><button v-if="!workerKind" class="button primary full" :disabled="!canRun" @click="runWorker('solve')">使用共享规则求解</button><button v-else class="button full" @click="stopWorker">停止{{ workerKind==='solve'?'求解':'生成' }}</button><div v-if="workerKind" class="solver-running" role="status">{{ workerKind==='solve'?'正在求解…':'正在生成捕捉球…' }} 可随时停止</div><div v-if="solverResult" class="check-result" role="status"><strong>{{ solverResult.status==='solved'?'已找到可重放的通关路径':solverResult.status==='budget'?'达到预算，暂不能判断':'本次搜索未找到通关路径' }}</strong><p>{{ solverResult.visits }} 节点 · {{ elapsed }} ms · {{ solverResult.path?.length??0 }} 步</p><details v-if="solverResult.path?.length"><summary>查看列选择顺序</summary><p class="solution-path">{{ solverResult.path.map(c=>c+1).join(' · ') }}</p></details></div><p class="validation-note">沿用共享引擎：五槽、无道具，包含动态绑定。预算耗尽不代表无解。</p></section>
       <section v-if="activeDraft" class="draft-meta"><p v-if="activeDraft.animalId">关联动物 · {{ activeDraft.animalId }}</p><p>创建 {{ new Date(activeDraft.createdAt).toLocaleString('zh-CN') }}</p><p>修改 {{ new Date(activeDraft.updatedAt).toLocaleString('zh-CN') }}</p><p>来源：{{ activeDraft.source?`#${activeDraft.source.order} ${activeDraft.source.name}`:'新建空白画布' }}</p><details><summary>草稿唯一 ID</summary><code>{{ activeDraft.id }}</code></details><button class="button danger-quiet full" @click="deleteDraft">删除草稿</button></section>
      </aside>
     </div>
     <footer class="page-footer"><span>固定六色 · 原始 30 关受保护</span><span>V{{displayVersion}} · 自动保存 / Ctrl+S 手动保存</span></footer>
    </template>
   </div>
  </main>
  <div v-if="newOpen" class="modal-backdrop" @keydown.esc="newOpen=false"><section role="dialog" aria-modal="true" aria-label="新建关卡草稿" class="modal"><p class="eyebrow">NEW DRAFT</p><h2>新建关卡草稿</h2><p>从空白画布开始。捕捉球可以稍后生成。</p><label>名称<input v-model="newName" aria-label="新草稿名称" maxlength="80" /></label><div class="two-fields"><label>推荐编号<input v-model.number="newOrder" type="number" min="31" max="10000" aria-label="新草稿编号" /></label><label>画布尺寸<select v-model.number="newSize" aria-label="新草稿尺寸"><option v-for="n in [22,26,28,32]" :key="n" :value="n">{{ n }} × {{ n }}</option></select></label></div><p class="modal-hint">默认目标：500–600 有效像素；小画布自动限制到总容量，可在属性面板修改。</p><p v-if="error" class="modal-error" role="alert">{{ error }}</p><div class="modal-actions"><button class="button" @click="newOpen=false">取消</button><button class="button primary" @click="createNew">创建草稿</button></div></section></div>
  <div v-if="confirm" class="modal-backdrop" @keydown.esc="!modalBusy&&(confirm=null)"><section role="dialog" aria-modal="true" :aria-label="confirm.title" class="modal confirmation"><h2>{{ confirm.title }}</h2><p>{{ confirm.text }}</p><p v-if="error" class="modal-error" role="alert">{{ error }}</p><div class="modal-actions"><button class="button" :disabled="modalBusy" @click="confirm=null">取消</button><button class="button danger" :disabled="modalBusy" @click="confirmAction">{{ confirm.button }}</button></div></section></div>
 </div>
</template>
<style scoped>
.library-entry{font:inherit;font-weight:600;text-align:left;background:#315844;border:1px solid #65846a;border-radius:7px;color:#f3f7e7;padding:8px 12px;margin:0 0 12px;cursor:pointer}.library-entry:hover,.library-entry[aria-current=page]{background:#d7e7ba;color:#203d31}
</style>
