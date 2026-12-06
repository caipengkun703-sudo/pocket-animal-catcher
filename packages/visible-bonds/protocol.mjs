import * as legacy from '../level-format/index.js';
import {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY,usesVisibleBonds,validatePresetDistances,validateDiagonalPresets} from './policy.mjs';

export const SCHEMA_VERSION=legacy.SCHEMA_VERSION;
export function validateLevel(value) {
  const board=value?.board;
  // Validate the real rectangular extent before reusing every existing capacity,
  // queue and rules check. Transparent padding is local to this validator.
  const rectangle=board&&board.width!==board.height&&[board.width,board.height].every(n=>Number.isInteger(n)&&n>=1&&n<=64)
    &&Array.isArray(board.cells)&&board.cells.length===board.width*board.height;
  const side=rectangle?Math.max(board.width,board.height):0;
  const normalized=rectangle?{...value,board:{width:side,height:side,cells:board.cells.concat(Array(side*side-board.cells.length).fill(-1))}}:value;
  const result=legacy.validateLevel(normalized);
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
export async function loadLevel(url) {const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('关卡加载失败 '+r.status);return assertLevel(await r.json());}
export async function loadCatalog(url) {
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error('关卡目录加载失败 '+response.status);
  const manifest=await response.json(),entries=manifest?.levels;
  if(manifest?.schemaVersion!==SCHEMA_VERSION||!Array.isArray(entries)||!entries.length
    ||entries.some(e=>!e||!/^level-\d{2,4}\.json$/.test(e.file))||new Set(entries.map(e=>e.file)).size!==entries.length)
    throw Error('无效的关卡目录或文件名');
  const levels=await Promise.all(entries.map(e=>loadLevel(new URL(e.file,url))));
  if(levels.some((l,i)=>l.id!==entries[i].id||l.order!==i+1||entries[i].order!==i+1))
    throw Error('关卡目录顺序或 ID 不匹配');
  return levels;
}
