import {VISIBLE_BOND_POLICY,validatePresetDistances} from './policy.mjs';
import {indexQueueBonds} from '../runtime-rescue/queue-bonds.mjs';

/** Convert a working copy. Old release proofs remain usable only with the original rules. */
export function adoptVisibleBonds(level){
  if(level.rules.bondPolicy===VISIBLE_BOND_POLICY)return level;
  if(level.rules.bondPolicy!==undefined)throw Error('不支持的绑定规则版本');
  const next={...level,rules:{...level.rules,bondPolicy:VISIBLE_BOND_POLICY}};
  delete next.referenceSolution;
  return next;
}

export function assertPresetQueue(queue){
  indexQueueBonds(queue);
  if(queue.some(col=>col.some(ball=>ball.pendingBond!==undefined)))
    throw Error('队列配置只保存双向预设，不能写入运行中的待激活状态');
  const errors=validatePresetDistances(queue);
  if(errors.length)throw Error(errors.join('\n'));
}

export function assertPublicationBonds(level){
  assertPresetQueue(level.queue);
  if(level.queue.some(col=>col.some(b=>b.bond!==undefined))&&level.rules.bondPolicy!==VISIBLE_BOND_POLICY)
    throw Error('静态绑定须使用三格可视规则。请复制为草稿、重新求解后发布。');
}
