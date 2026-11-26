import {mkdirSync,writeFileSync} from 'node:fs';
import {html,script} from './legacy-source.mjs';
const out=new URL('../game/',import.meta.url);mkdirSync(out,{recursive:true});
let body=html.slice(0,html.indexOf('<script>'))+'<script type="module" src="./game.js"></script></html>';
body=body.replace(/<title>[^<]*<\/title>/,'<title>动物捕捉器 V0.23.0 · 外部关卡客户端</title>');
writeFileSync(new URL('index.html',out),body);
let s=script;
const dataStart=s.indexOf('const levels='),dataEnd=s.indexOf('function exposed(');
s=s.slice(0,dataStart)+`let N=22;
let level=0,grid,slots,queue,total,done=false,highlight=false;
let capturePriorityCounter=0;
const $=id=>document.getElementById(id);
function art(l){return levelData[l].board.cells.slice();}
`+s.slice(dataEnd);
const ruleStart=s.indexOf('function exposed('),ruleEnd=s.indexOf('// New ties activate');
s=s.slice(0,ruleStart)+['exposed','exposedColorInColumn','nextColumnCapture','consume','topPairColumns','advance','outcome','solve','rng','generate'].map(name=>`function ${name}(...args){return rules.${name}(...args);}`).join('\n')+'\n'+s.slice(ruleEnd);
const bondStart=s.indexOf('function bondMilestones('),bondEnd=s.indexOf('let seed=20261124');
s=s.slice(0,bondStart)+`function activateBondsIfReady(){
 const result=rules.activateBonds({grid,queue,slots,total,bondsActivated,bondTrySignature,done,active,arrivals,netBusy});
 bondsActivated=result.bondsActivated;bondTrySignature=result.bondTrySignature;
 for(const id of result.freshBondIds)freshBondIds.add(id);
 return result.activated;
}
`+s.slice(bondEnd);
const netStart=s.indexOf('function rebalanceNetColor('),netEnd=s.indexOf('async function useNet(');
s=s.slice(0,netStart)+`function findBalancedNetPlan(available){return rules.findBalancedNetPlan(grid,queue,slots,available);}
`+s.slice(netEnd);
const storeStart=s.indexOf("const SAVE_KEY='"),storeEnd=s.indexOf('let undoHistory=');
s=s.slice(0,storeStart)+`let {progress,inventory}=loadLegacyStorage(gameStorage,levels.length);
function saveProgress(){persistProgress(gameStorage,progress);}
function saveInventory(){persistInventory(gameStorage,inventory);}
`+s.slice(storeEnd);
s=s.replace(/const animalEmoji=.*?;\n/,'');
s=s.replace('N=level>=14?28:level>=9?26:22;grid=art(l);total=grid.filter(v=>v>=0).length;report=generate(grid,seed+level,difficulty);',`const data=levelData[l];N=data.board.width;
rules=createRules({size:N,levelIndex:data.rules.legacyLevelIndex,seed:(data.generation.seed+seed-20261124)>>>0,bondMilestones:data.rules.bondMilestones});
grid=art(l);total=grid.filter(v=>v>=0).length;
report=seed===20261124?{q:structuredClone(data.queue)}:generate(grid,(data.generation.seed+seed-20261124+data.rules.legacyLevelIndex)>>>0,difficulty);`);
const pumpStart=s.indexOf('function pump(){'),pumpEnd=s.indexOf('async function capture(');
s=s.slice(0,pumpStart)+`function pump(){
 if(done)return;
 const next=rules.nextCaptureSlot(grid,slots);
 if(next.kind==='capture')capture(next.index,slots[next.index]);
 refresh();
}
`+s.slice(pumpEnd);
const selectStart=s.indexOf('  let selections;');
// The original source uses one-space indentation. Replace the complete exact fragment.
s=s.replace(/ let selections;\n if\(row===0\)[\s\S]*?\n if\(!selections\|\|!selections.length\)return;/,
` const selections=rules.selection(queue,slots,i,row,grabMode);
 if(!selections||!selections.length)return;`);
s=s.replaceAll('localStorage','gameStorage');
s=s.replace("last===undefined?'🦊':animalEmoji[last]", "last===undefined?(isPreview?animalEmoji[0]:'🦊'):animalEmoji[last]")
 .replace("last===undefined?'森林里的小狐狸在等你！'", "last===undefined?(isPreview?'试玩：'+levels[0]:'森林里的小狐狸在等你！')");
s=s.replace("let r=solve({a:grid,q:queue,ss:slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))},12000,slots.length);highlight=!!r.path;hintIndex=r.path?.[0]??-1;render();$('status').textContent=r.path?'金框球可沿已验证路径通关':r.status==='unknown'?'搜索达到上限，暂无法判断':'当前局面无解，建议重开';", "const state={a:grid,q:queue,ss:slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0)),bondsActivated,bondTrySignature};const temporary=slots.length===6;const r=temporary?solve(state,12000,6):rules.solveLevel(state,{budget:12000,capacity:5,total,bondsActivated});highlight=!!r.path;hintIndex=r.path?.[0]??-1;render();$('status').textContent=r.path?(temporary?'金框为当前六槽局面建议；临时槽回收后请重新获取提示':'金框球可沿共享规则验证路径通关（每步等待捕捉结束）'):['unknown','budget'].includes(r.status)?'搜索达到上限，暂无法判断':'当前未找到无道具通关路径，可尝试道具或重开';");
s=s.replace('${ok?animalEmoji[i]:\'❔\'}', '${ok?escapeHTML(animalEmoji[i]):\'❔\'}')
 .replace('${ok?name:\'未解锁\'}', '${ok?escapeHTML(name):\'未解锁\'}')
 .replace('${locked?\'🔒\':animalEmoji[i]}','${locked?\'🔒\':escapeHTML(animalEmoji[i])}')
 .replace("name+(progress.captured.includes(i)?' ✓':'')","escapeHTML(name)+(progress.captured.includes(i)?' ✓':'')");
const header=`import {createRules} from '../packages/core/index.js';
import {loadCatalog,assertLevel} from '../packages/level-format/index.js';
import {loadLegacyStorage,saveProgress as persistProgress,saveInventory as persistInventory,exportSave,importSave} from '../packages/storage/index.js';
const isPreview=new URLSearchParams(location.search).get('preview')==='1';
const memory=new Map();
const fallbackStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key)};
let browserStorage;try{browserStorage=window.localStorage;}catch{browserStorage=fallbackStorage;}
// Preview has its own in-memory inventory/progress and cannot write campaign saves.
const gameStorage=isPreview?fallbackStorage:browserStorage;
let levelData;
try {
 levelData=isPreview?[assertLevel(JSON.parse(sessionStorage.getItem('animal-catcher-editor-preview')||'null'))]:await loadCatalog(new URL('../levels/index.json',location.href));
}catch(error){
 const panel=document.createElement('div');panel.style.cssText='position:fixed;inset:0;z-index:99999;background:#fff;padding:48px;font:18px/1.8 sans-serif;white-space:pre-wrap';
 panel.textContent='关卡加载失败\\n'+error.message+'\\n请使用 npm run dev 启动，并检查 levels JSON 文件。';document.body.append(panel);throw error;
}
const levels=levelData.map(l=>l.name),palettes=levelData.map(l=>l.palette),animalEmoji=levelData.map(l=>l.emoji);
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rules;
`;
const extra=`
// V0.23.0 local save bridge; legacy keys and wire formats remain intact.
const settings=document.querySelector('#settingsPage .front-panel');
if(isPreview){const notice=document.createElement('p');notice.textContent='编辑器试玩 · 独立临时进度，不写入正式存档';notice.style.cssText='text-align:center;font-weight:bold;color:#226443';document.querySelector('#front .front-head').after(notice);document.querySelector('#homePage > .front-note').textContent='编辑器临时试玩 · 共 '+levels.length+' 关';}
else {
 const exportButton=document.createElement('button');exportButton.textContent='导出存档';exportButton.className='front-button';
 exportButton.onclick=()=>{const blob=new Blob([JSON.stringify(exportSave(gameStorage),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='animal-catcher-save.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.hidden=true;
 const status=document.createElement('p');status.setAttribute('role','status');
 input.onchange=async()=>{try{if(!input.files?.[0])return;if(input.files[0].size>100000)throw Error('存档文件过大');importSave(gameStorage,JSON.parse(await input.files[0].text()));location.reload();}catch(e){status.textContent='导入失败：'+e.message;}finally{input.value='';}};
 const importButton=document.createElement('button');importButton.textContent='导入旧存档';importButton.className='front-button';importButton.onclick=()=>input.click();
 settings.append(exportButton,importButton,input,status);
}
`;
writeFileSync(new URL('game.js',out),header+s+extra);
console.log('Extracted client UI, audio and animation; imported shared rules and external JSON.');
