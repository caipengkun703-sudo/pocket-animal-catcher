import {rectangularRules} from './rectangle.mjs';
import {createRules as historicalRules} from '../core/index.js';
import {createRules as visibleRules} from './core/index.js';
import {usesVisibleBonds} from './policy.mjs';
export {VISIBLE_BOND_POLICY,DIAGONAL_BOND_POLICY,usesVisibleBonds,validateDiagonalPresets,canActivateDiagonal,canActivatePositions,validatePresetDistances,syncVisibleBonds,initialQueue} from './policy.mjs';

export function rulesForLevel(level) {
  const createRules=usesVisibleBonds(level.rules.bondPolicy) ? visibleRules : historicalRules;
  const config={size:level.board.width, levelIndex:level.rules.legacyLevelIndex,
    seed:level.generation.seed, bondMilestones:level.rules.bondMilestones, bondPolicy:level.rules.bondPolicy};
  return level.board.width===level.board.height ? createRules(config) : rectangularRules(createRules,config,level.board.width,level.board.height);
}
