import type {Level} from '../../packages/level-format/index.js';
import type {RulePatch} from './rule-edit.mjs';
export interface RuleFields {values:number[];index:number;seed:number}
export function ruleFields(level:Level):RuleFields;
export function submitRuleForm(level:Level,patch:RulePatch):{valid:true;level:Level;fields:RuleFields;error:string}|{valid:false;fields:RuleFields;error:string};
