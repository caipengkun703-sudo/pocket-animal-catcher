export const SCHEMA_VERSION = '1.0.0';
export function validateLevel(value) {
  const errors = [], warnings = [];
  const fail = (condition, message) => { if (!condition) errors.push(message); };
  const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  if (!obj(value)) return { valid:false, errors:['关卡必须是 JSON 对象'], warnings };
  const d = value;
  fail(d.schemaVersion === SCHEMA_VERSION, 'schemaVersion 必须为 1.0.0');
  fail(typeof d.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(d.id), 'id 必须是 1–80 位字母、数字、短横线或下划线');
  fail(integer(d.order,1,10000), 'order 必须为 1–10000 的整数');
  fail(typeof d.name === 'string' && d.name.trim().length > 0 && d.name.length <= 80, 'name 必须为 1–80 字符');
  fail(typeof d.emoji === 'string' && d.emoji.length > 0 && d.emoji.length <= 20, 'emoji 必须为 1–20 字符');
  fail(Array.isArray(d.palette) && d.palette.length === 6 && d.palette.every(c=>typeof c==='string' && /^#[\da-fA-F]{6}$/.test(c)), 'palette 必须包含 6 个 #RRGGBB 颜色');
  const board = d.board;
  const boardOK = obj(board) && integer(board.width,1,64) && board.height === board.width && Array.isArray(board.cells) && board.cells.length === board.width * board.height && board.cells.every(c=>integer(c,-1,5));
  fail(boardOK, 'board 必须为 1–64 的正方形，cells 按行展开且每格为 -1 或颜色索引 0–5');
  if(boardOK) fail(board.cells.some(c=>c>=0), '画布不能全部为空');
  const r=d.rules;
  fail(obj(r) && r.ruleset==='animal-catcher-v0229' && r.slotCapacity===5 && r.queueColumns===4 && r.visibleRows===3 && integer(r.legacyLevelIndex,0,9999), 'rules 必须指定 V0.22.9 规则、5 槽、4 列、3 可见行和 legacyLevelIndex');
  fail(obj(r) && Array.isArray(r.bondMilestones) && r.bondMilestones.length<=3 && r.bondMilestones.every((v,i,a)=>typeof v==='number'&&v>0&&v<1&&(i===0||v>a[i-1])), 'bondMilestones 必须是最多 3 个递增的 (0,1) 数值');
  if(obj(r) && r.legacyLevelIndex<3 && r.bondMilestones?.length) fail(false,'legacyLevelIndex < 3 的关卡不得配置动态绑定');
  const g=d.generation;
  fail(obj(g) && g.algorithm==='legacy-v0229' && integer(g.seed,0,4294967295) && g.difficulty===2, 'generation 必须指定 legacy-v0229、uint32 seed 和 difficulty: 2');
  const queueOK = Array.isArray(d.queue) && d.queue.length===4 && d.queue.every(col=>Array.isArray(col)&&col.length<=1000);
  fail(queueOK,'queue 必须包含 4 列，每列按顶部到尾部排列，最多 1000 球');
  if(queueOK) {
    const ids=new Map(), counts=Array(6).fill(0);
    for(let c=0;c<4;c++) for(const b of d.queue[c]) {
      const ok=obj(b)&&integer(b.id,1,2147483647)&&integer(b.c,0,5)&&integer(b.n,1,12)&&(b.bond===undefined||integer(b.bond,1,2147483647));
      fail(ok,`第 ${c+1} 列含非法球：id 正整数，c 为 0–5，n 为 1–12，bond 为目标 id`);
      if(!ok)continue;
      fail(!ids.has(b.id),`球 id ${b.id} 重复`); ids.set(b.id,{b,col:c}); counts[b.c]+=b.n;
      if(r?.legacyLevelIndex===0) fail(b.n<=8,`首关规则的球 ${b.id} 容量不得大于 8`);
    }
    for(const {b,col} of ids.values()) if(b.bond!==undefined) {
      const mate=ids.get(b.bond);
      fail(mate && mate.b.bond===b.id && mate.col!==col,`球 ${b.id} 的绑定必须指向其他列的球，并双向一致`);
    }
    if(boardOK) for(let c=0;c<6;c++) {
      const pixels=board.cells.filter(v=>v===c).length;
      fail(counts[c]===pixels,`颜色 ${c}：球容量合计 ${counts[c]} 与像素 ${pixels} 不一致`);
    }
  }
  if(d.referenceSolution!==undefined) fail(obj(d.referenceSolution)&&d.referenceSolution.scope==='initial-queue-only'&&Array.isArray(d.referenceSolution.path)&&d.referenceSolution.path.length<=4000&&d.referenceSolution.path.every(v=>integer(v,0,3)), 'referenceSolution 仅可存初始队列的列索引路径');
  warnings.push('协议通过不等于关卡可解；请另行运行包含动态绑定的共享规则验证。');
  return {valid:errors.length===0,errors,warnings};
}
export function assertLevel(value) {
  const result=validateLevel(value);
  if(!result.valid) throw new Error(result.errors.join('\n'));
  return value;
}
export async function loadLevel(url) {
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok) throw new Error(`关卡加载失败 (${response.status})：${url}`);
  return assertLevel(await response.json());
}
export async function loadCatalog(url) {
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok) throw new Error(`关卡目录加载失败 (${response.status})`);
  const manifest=await response.json();
  if(manifest.schemaVersion!==SCHEMA_VERSION || !Array.isArray(manifest.levels) || !manifest.levels.length) throw new Error('无效的关卡目录');
  const entries=manifest.levels;
  if(entries.some(e=>!e || !/^level-\d{2}\.json$/.test(e.file)) || new Set(entries.map(e=>e.file)).size!==entries.length) throw new Error('关卡目录文件名非法或重复');
  const levels=await Promise.all(entries.map(e=>loadLevel(new URL(e.file,url))));
  for(let i=0;i<levels.length;i++) if(levels[i].id!==entries[i].id || levels[i].order!==i+1 || entries[i].order!==i+1) throw new Error('关卡目录顺序或 ID 不匹配，禁止破坏旧存档索引');
  return levels;
}
