export const KEYS={progress:'animal-catcher-v018-progress',tools:'animalCatcherToolsV019',sound:'captureSound',music:'captureHomeMusic'};
const validStock=v=>Number.isInteger(v)&&v>=0;
export function loadLegacyStorage(storage,levelCount=30) {
  let progress={captured:[],unlocked:1},inventory={undo:1,extra:1,grab:1,net:1},soundOn=true,musicOn=true;
  try { const saved=JSON.parse(storage.getItem(KEYS.progress)||'{}'); if(Array.isArray(saved.captured))progress.captured=saved.captured.filter(x=>Number.isInteger(x)&&x>=0&&x<levelCount);if(Number.isInteger(saved.unlocked))progress.unlocked=Math.max(1,Math.min(levelCount,saved.unlocked));if(progress.captured.includes(8))progress.unlocked=Math.max(progress.unlocked,Math.min(10,levelCount)); }catch{}
  try {const v=JSON.parse(storage.getItem(KEYS.tools)||'null');if(v&&validStock(v.undo)&&validStock(v.extra))inventory={undo:v.undo,extra:v.extra,grab:validStock(v.grab)?v.grab:1,net:validStock(v.net)?v.net:1};}catch{}
  try{soundOn=storage.getItem(KEYS.sound)!=='off';musicOn=storage.getItem(KEYS.music)!=='off';}catch{}
  return {progress,inventory,soundOn,musicOn};
}
export function saveProgress(storage,value){try{storage.setItem(KEYS.progress,JSON.stringify(value));}catch{}}
export function saveInventory(storage,value){try{storage.setItem(KEYS.tools,JSON.stringify(value));}catch{}}
export function exportSave(storage){return {format:'animal-catcher-save-v1',values:Object.fromEntries(Object.values(KEYS).map(key=>[key,storage.getItem(key)]))};}
export function importSave(storage,input){
  if(!input||input.format!=='animal-catcher-save-v1'||!input.values||typeof input.values!=='object')throw new Error('不是口袋动物捕捉存档');
  const v=input.values;
  for(const key of Object.values(KEYS))if(v[key]!==null&&typeof v[key]!=='string')throw new Error('存档字段不完整');
  if(v[KEYS.progress]!==null){const p=JSON.parse(v[KEYS.progress]);if(!p||!Array.isArray(p.captured)||!p.captured.every(x=>validStock(x)&&x<30)||!Number.isInteger(p.unlocked)||p.unlocked<1||p.unlocked>30)throw new Error('进度数据无效');}
  if(v[KEYS.tools]!==null){const p=JSON.parse(v[KEYS.tools]);if(!p||!validStock(p.undo)||!validStock(p.extra)||['grab','net'].some(k=>p[k]!==undefined&&!validStock(p[k])))throw new Error('道具数据无效');}
  for(const k of [KEYS.sound,KEYS.music])if(v[k]!==null&&!['on','off'].includes(v[k]))throw new Error('音频设置无效');
  // Validate every value before writing anything; preserve all unrelated localStorage keys.
  for(const key of Object.values(KEYS))if(v[key]===null)storage.removeItem(key);else storage.setItem(key,v[key]);
}
