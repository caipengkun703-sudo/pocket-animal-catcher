import { initialRuntime, runtimeFor, settleRuntime, runtimeOutcome, planRescue, applyRescue } from '../packages/runtime-rescue/index.mjs';

const palette = ['#ef766e', '#f0b844', '#56b391', '#9482db', '#589bd1', '#435b70'];
export const colorNames = ['珊瑚红', '金黄', '薄荷绿', '紫罗兰', '湖蓝', '深蓝'];
const ball = (id, c, n = 1, bond) => bond ? {id,c,n,bond} : {id,c,n};

function lesson(id, name, rows, queue) {
  const width = rows[0].length;
  const cells = Array((width - rows.length) * width).fill(-1);
  for (const row of rows) {
    if (row.length !== width) throw Error('教学像素行宽不一致');
    for (const code of row) cells.push(code === '.' ? -1 : Number(code));
  }
  return {
    id, name, schemaVersion:'1.0.0', order:Number(id.slice(1)), emoji:'练习',
    palette, board:{width,height:width,cells}, queue,
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:3,bondMilestones:[]},
    generation:{algorithm:'legacy-v0229',seed:238,difficulty:2}
  };
}

export const LESSONS = [
  lesson('T01','颜色匹配',['.22...','..2...','.000..','.000..','..0...'],
    [[ball(1,0,7)], [ball(2,2,3)], [], []]),
  lesson('T02','先吸外层',['.1111.','.1111.','.2222.','.2222.'],
    [[ball(1,1,8)], [ball(2,2,8)], [], []]),
  lesson('T03','五槽挑战',['01234','55555'],
    [[ball(1,0),ball(4,3)], [ball(2,1),ball(5,4)], [ball(3,2)], [ball(6,5,5)]]),
  lesson('T04','连续选球',['0011.3','0011.3','2222.3','2222.3'],
    [[ball(1,0,4)], [ball(2,1,4)], [ball(3,2,8)], [ball(4,3,4)]]),
  lesson('T05','绑定与救援',['012340','555555'],
    [[ball(1,0,1,2),ball(3,2)], [ball(2,1,1,1),ball(4,3)], [ball(5,4)], [ball(6,0),ball(7,5,6)]])
];

export function tutorialProgress(storage, scope) {
  const key = 'animal-catcher-tutorial-v1:' + scope;
  const valid = new Set(LESSONS.map(l => l.id));
  function read() {
    try {
      const raw = JSON.parse(storage.getItem(key) || '{}');
      const completed = [...new Set((Array.isArray(raw?.completed) ? raw.completed : []).filter(id => valid.has(id)))];
      return {completed, skipped:raw?.skipped === true};
    } catch { return {completed:[], skipped:false}; }
  }
  function update(change) {
    const state = read();
    change(state);
    storage.setItem(key, JSON.stringify(state));
    return state;
  }
  return { read, skip:() => update(p => { p.skipped = true; }), complete:id => {
    if (!valid.has(id)) throw Error('教学编号不存在');
    return update(p => { if (!p.completed.includes(id)) p.completed.push(id); });
  }};
}

// Scripted hints restrict the sequence that demonstrates the concept; all selected
// balls, exposed pixels, captures, wins, losses and rescue transfers use game rules.
export function createLesson(id) {
  const level = LESSONS.find(l => l.id === id);
  if (!level) throw Error('教学编号不存在');
  const rules = runtimeFor(level);
  let state = initialRuntime(level), step = 0, retried = false, rescued = false, grab = false, usedGrab = false;
  let outcome = runtimeOutcome(rules, state);

  function guidedIds() {
    if (outcome !== 'play') return [];
    switch (id) {
      case 'T01': case 'T02': return [[1],[2]][step] ?? [];
      case 'T03': return retried ? (step === 0 ? [6] : null) : [[1],[2],[3],[4],[5]][step] ?? [];
      case 'T04': return step < 2 ? [1,2] : step === 2 ? [3] : [4];
      case 'T05': return [[1,2],[3],[4],[5],grab ? [7] : [],[6]][step] ?? [];
    }
  }
  function allowed(column,row=0) {
    const ids = guidedIds(), item = state.queue[column]?.[row];
    return !!item && (!ids || ids.includes(item.id)) && !!rules.selection(state.queue,state.slots,column,row,grab);
  }
  function select(column,row=0) {
    if (!allowed(column,row)) return null;
    const picks = rules.selection(state.queue,state.slots,column,row,grab);
    const projected = structuredClone(state);
    for (const pick of picks) {
      const [item] = projected.queue[pick.c].splice(pick.row,1);
      const slot = projected.slots.indexOf(null);
      projected.slots[slot] = {...item,serial:++projected.serial,running:false,ready:true};
    }
    const selected = picks.map(p => state.queue[p.c][p.row].id);
    if (grab) { usedGrab = true; grab = false; }
    const settled = settleRuntime(rules,projected);
    state = settled.state; outcome = runtimeOutcome(rules,state); step++;
    return {events:settled.events, selected, outcome};
  }
  function retry() {
    if (id !== 'T03' || outcome !== 'lose') return false;
    retried = true; state = initialRuntime(level); step=0; outcome=runtimeOutcome(rules,state); return true;
  }
  function rescue() {
    if (id !== 'T05' || rescued || outcome !== 'lose') return null;
    const plan = planRescue(rules,state);
    state = applyRescue(rules,state,plan); outcome = runtimeOutcome(rules,state); rescued=true; return plan.ids;
  }
  function armGrab() {
    if (id !== 'T05' || !rescued || usedGrab || grab || outcome !== 'play') return false;
    grab=true; return true;
  }
  function hint() {
    if (outcome==='win') return '像素全部吸收，练习完成。';
    if (id==='T01') return ['点珊瑚红球，吸走同色像素。','再点薄荷绿球，收完叶片。'][step];
    if (id==='T02') return ['先点金黄球，看看它能否吸到内层。','点薄荷绿球清掉底层，金黄球就能继续。'][step];
    if (id==='T03') return outcome==='lose' ? '五槽已满且没有可选球，本局失败。' : retried ? (step===0?'这次先选深蓝球，腾出底层。':'点亮的球现在都可以吸附。') : '依次点亮起的内层色球，观察空槽数量。';
    if (id==='T04') return step<2?'连续点珊瑚红球和金黄球。':step===2?'点薄荷绿球，让三个球一起吸附。':'吸附中也可以点紫罗兰球。';
    if (outcome==='lose') return '槽位已满。用练习救援把两颗球移出普通槽。';
    if (rescued && !usedGrab) return grab?'点第四列第二排深蓝球。':'绑定伙伴一起进入救援区。启用练习道具「随手拿」。';
    return ['点一颗带连线的球，两颗伙伴一起入槽。','点薄荷绿球。','点紫罗兰球。','点湖蓝球，观察最后一个空槽。',null,'点最后一颗珊瑚红球。'][step];
  }
  return {level,rules,allowed,select,retry,rescue,armGrab,hint,
    get state(){return state;},get outcome(){return outcome;},get step(){return step;},
    get rescued(){return rescued;},get grab(){return grab;},get usedGrab(){return usedGrab;},get retried(){return retried;}};
}
