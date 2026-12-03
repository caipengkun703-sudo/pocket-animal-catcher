import {DIAGONAL_BOND_POLICY,usesVisibleBonds,canActivatePositions,isDynamicGeometry} from '../visible-bonds/policy.mjs';

/** Queue coordinates are zero-based and describe the current checkpoint.
 * Slot balls may keep a historical bond to an already completed slot ball.
 * They are not members of this queue graph. */
export function indexQueueBonds(queue) {
  if (!Array.isArray(queue) || queue.length !== 4) throw Error('绑定队列必须包含四列');
  const positions = new Map();
  for (let column = 0; column < queue.length; column++) {
    if (!Array.isArray(queue[column])) throw Error('绑定队列列结构无效');
    for (const [row,ball] of queue[column].entries()) {
      if (!Number.isSafeInteger(ball?.id) || ball.id <= 0) throw Error('绑定队列球 ID 无效');
      if (positions.has(ball.id)) throw Error('绑定队列球 ID 重复：'+ball.id);
      positions.set(ball.id,{column,row,ball});
    }
  }
  for (const {column,ball} of positions.values()) {
    if (ball.pendingBond !== undefined) {
      const mate=positions.get(ball.pendingBond);
      if (!mate || mate.ball.pendingBond!==ball.id || mate.column===column || ball.bond!==undefined)
        throw Error('Invalid pending bond '+ball.id+' / '+ball.pendingBond);
    }
    if (ball.bond === undefined) continue;
    const partner = positions.get(ball.bond);
    if (ball.bond === ball.id) throw Error('球 '+ball.id+' 不能绑定自身');
    if (!partner || partner.ball.bond !== ball.id) throw Error('绑定 '+ball.id+' ↔ '+ball.bond+' 缺少双向伙伴');
    if (column === partner.column) throw Error('绑定 '+ball.id+' ↔ '+ball.bond+' 同在第 '+(column+1)+' 列');
  }
  return positions;
}

/** A pair may advance to row 1 together later. This predicate applies only
 * when attaching a NEW dynamic bond. */
export function isNewDiagonal(a,b) {
  return !!a && !!b && a.ball.id !== b.ball.id &&
    a.ball.bond === undefined && b.ball.bond === undefined && a.ball.pendingBond === undefined && b.ball.pendingBond === undefined &&
    isDynamicGeometry(a,b);
}

const pairKey=(a,b)=>Math.min(a,b)+':'+Math.max(a,b);

export function checkedActivation(rules,context) {
  // The legacy picker preserves its established RNG order, milestone/signature
  // handling and solvability probe. Its proposal cannot mutate the live queue.
  const before = indexQueueBonds(context.queue);
  if (context.done || context.active || context.arrivals || context.netBusy ||
      context.bondsActivated >= rules.milestones.length) return rules.activateBonds(context);
  const candidates = new Set();
  for (let c=0;c<context.queue.length;c++) {
    const front=before.get(context.queue[c][0]?.id);
    for (const n of [c-1,c+1]) {
      const second=before.get(context.queue[n]?.[1]?.id);
      if (isNewDiagonal(front,second)) candidates.add(pairKey(front.ball.id,second.ball.id));
    }
  }
  const queue=context.queue.map(col=>col.map(ball=>({...ball})));
  const result=rules.activateBonds({...context,queue});
  if (!result.activated) return result;
  const [first,second]=result.freshBondIds;
  if (result.freshBondIds.length !== 2 || !candidates.has(pairKey(first,second)))
    throw Error('动态绑定候选不符合相邻列第一、二行斜对角规则：'+first+' ↔ '+second);
  const after=indexQueueBonds(queue);
  for (const [id,old] of before) {
    const next=after.get(id);
    const expected=id===first?second:id===second?first:old.ball.bond;
    if (!next || next.column!==old.column || next.row!==old.row || next.ball.bond!==expected)
      throw Error('动态绑定提案改变了其他球的位置或关系：'+id);
  }
  before.get(first).ball.bond=second;
  before.get(second).ball.bond=first;
  return result;
}

/** Picks, gravity and the net can remove queue members. None can move survivors
 * across columns or change their relative order. A net may remove a static mate. */
export function assertQueueLineage(state,level,source=indexQueueBonds(level.queue)) {
  if (state.bondsActivated>level.rules.bondMilestones.length)
    throw Error('绑定存档中的触发次数超过关卡上限');
  const visible=usesVisibleBonds(level.rules.bondPolicy);
  const diagonal=level.rules.bondPolicy===DIAGONAL_BOND_POLICY;
  const eligible=diagonal?isDynamicGeometry:canActivatePositions;
  const rows=new Map();
  for (const column of state.queue) for(const [row,ball] of column.entries()) rows.set(ball.id,row);
  for (const [column,balls] of state.queue.entries()) {
    let previous=-1;
    for (const ball of balls) {
      const original=source.get(ball.id);
      if (!original || original.column!==column || original.row<=previous)
        throw Error('绑定存档中队列球的位置与关卡不符：'+ball.id);
      previous=original.row;
      if (original.ball.bond!==undefined && rows.has(original.ball.bond) && (ball.bond??ball.pendingBond)!==original.ball.bond)
        throw Error('绑定存档改变了仍在队列中的静态伙伴：'+ball.id);
      if (ball.pendingBond!==undefined) {
        const mate=source.get(ball.pendingBond);
        if (!visible || ball.pendingBond!==original.ball.bond || !mate || !rows.has(ball.pendingBond) ||
            eligible({column,row:rows.get(ball.id)},{column:mate.column,row:rows.get(ball.pendingBond)}))
          throw Error('Invalid pending static bond in checkpoint: '+ball.id);
      }
      if (visible && ball.bond!==undefined && rows.get(ball.id)>=(diagonal?2:3))
        throw Error('Active checkpoint bond outside visible rows: '+ball.id);
      if (diagonal && ball.bond!==undefined) {
        const here=rows.get(ball.id),there=rows.get(ball.bond);
        const mate=source.get(ball.bond);
        if (!mate || Math.abs(column-mate.column)!==1 || Math.min(here,there)!==0 || Math.max(here,there)>1)
          throw Error('活动绑定必须曾在相邻列的首排和次排斜向激活：'+ball.id);
      }
      if (ball.bond!==undefined && ball.bond!==original.ball.bond) {
        const partner=source.get(ball.bond);
        const row=rows.get(ball.id),mateRow=rows.get(ball.bond);
        if (!partner || mateRow===undefined || !state.bondsActivated || Math.abs(column-partner.column)!==1 ||
            Math.min(row,mateRow)!==0 || Math.max(row,mateRow)>1)
          throw Error('绑定存档中的动态伙伴与触发记录或原列不符：'+ball.id);
      }
    }
  }
}
