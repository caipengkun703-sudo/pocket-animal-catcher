import * as legacy from '../level-format/index.js';
import {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY,usesVisibleBonds,validatePresetDistances,validateDiagonalPresets} from './policy.mjs';

export const SCHEMA_VERSION=legacy.SCHEMA_VERSION;
export function validateLevel(value) {
  const result=legacy.validateLevel(value);
  if (!result.valid) return result;
  const policy=value.rules.bondPolicy;
  if (policy!==undefined && !usesVisibleBonds(policy))
    result.errors.push('不支持的绑定规则版本 '+policy);
  if (value.queue.some(col=>col.some(ball=>ball.pendingBond!==undefined)))
    result.errors.push('正式关卡只能保存预设绑定，不能保存运行中的待激活状态');
  if (policy===DIAGONAL_BOND_POLICY) result.errors.push(...validateDiagonalPresets(value.queue));
  if (policy===VISIBLE_BOND_POLICY) result.errors.push(...validatePresetDistances(value.queue));
  return {...result,valid:!result.errors.length};
}

export function assertLevel(value) {
  const result=validateLevel(value);
  if (!result.valid) throw Error(result.errors.join('\n'));
  return value;
}
export async function loadLevel(url) {return assertLevel(await legacy.loadLevel(url));}
export async function loadCatalog(url) {return (await legacy.loadCatalog(url)).map(assertLevel);}
