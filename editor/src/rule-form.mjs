import {editRules} from './rule-edit.mjs';

export function ruleFields(level) {
 return {values:level.rules.bondMilestones.map(x=>Number((x*100).toPrecision(14))),index:level.rules.legacyLevelIndex,seed:level.generation.seed};
}

// Failed submissions restore exactly the committed model, never a rejected input.
export function submitRuleForm(level,patch) {
 try {const next=editRules(level,patch);return {valid:true,level:next,fields:ruleFields(next),error:''};}
 catch(error){return {valid:false,fields:ruleFields(level),error:error instanceof Error?error.message:String(error)};}
}
