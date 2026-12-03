import {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY,validateDiagonalPresets,validatePresetDistances} from './policy.mjs';
import {indexQueueBonds} from '../runtime-rescue/queue-bonds.mjs';

/** Convert a working copy. Old release proofs remain usable only with the original rules. */
export function adoptVisibleBonds(level){
  if(level.rules.bondPolicy===DIAGONAL_BOND_POLICY)return level;
  if(level.rules.bondPolicy!==undefined&&level.rules.bondPolicy!==VISIBLE_BOND_POLICY)throw Error('不支持的绑定规则版本');
  const next={...level,rules:{...level.rules,bondPolicy:DIAGONAL_BOND_POLICY}};
  delete next.referenceSolution;
  return next;
}

export function assertPresetQueue(queue,policy=DIAGONAL_BOND_POLICY){
  indexQueueBonds(queue);
  if(queue.some(col=>col.some(ball=>ball.pendingBond!==undefined)))
    throw Error('队列配置只保存双向预设，不能写入运行中的待激活状态');
  const errors=policy===VISIBLE_BOND_POLICY?validatePresetDistances(queue):validateDiagonalPresets(queue);
  if(errors.length)throw Error(errors.join('\n'));
}

export function hasBondRules(level){
  return level.rules.bondMilestones.length>0 || level.queue.some(col=>col.some(b=>b.bond!==undefined));
}
export function assertPublicationBonds(level){
  assertPresetQueue(level.queue);
  if(hasBondRules(level)&&level.rules.bondPolicy!==DIAGONAL_BOND_POLICY)
    throw Error('正式绑定须使用首、次排相邻列斜向激活规则。请复制为草稿、重新求解后发布。');
}
