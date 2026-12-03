import type {Level,Ball} from '../../packages/level-format/index.js';
export type RulePatch={percentages?:number[];legacyLevelIndex?:number;seed?:number};
export function defaultMilestones(index:number):number[];
export function editRules(level:Level,patch:RulePatch):Level;
export function bondPairs(queue:Ball[][],policy?:import('../../packages/visible-bonds/index.mjs').BondPolicy):{id:number;c:number;r:number;mateId:number;distance:number;visible:boolean;valid:boolean}[];
