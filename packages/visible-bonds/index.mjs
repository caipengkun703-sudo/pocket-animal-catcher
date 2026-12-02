import {createRules as historicalRules} from '../core/index.js';
import {createRules as visibleRules} from './core/index.js';
import {VISIBLE_BOND_POLICY} from './policy.mjs';
export {VISIBLE_BOND_POLICY,canActivatePositions,validatePresetDistances,syncVisibleBonds,initialQueue} from './policy.mjs';

export function rulesForLevel(level) {
  const createRules=level.rules.bondPolicy===VISIBLE_BOND_POLICY ? visibleRules : historicalRules;
  return createRules({size:level.board.width, levelIndex:level.rules.legacyLevelIndex,
    seed:level.generation.seed, bondMilestones:level.rules.bondMilestones, bondPolicy:level.rules.bondPolicy});
}
