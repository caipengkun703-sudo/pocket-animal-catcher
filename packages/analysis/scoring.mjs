export const SCORE_VERSION='1.0.0';
export const DEFAULT_WEIGHTS=Object.freeze({pressure:30,risk:30,decisions:20,binding:10,length:10});
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
export function validateWeights(weights){const keys=Object.keys(DEFAULT_WEIGHTS);if(Object.keys(weights).length!==keys.length||keys.some(k=>!Number.isFinite(weights[k])||weights[k]<0||weights[k]>100)||Math.abs(keys.reduce((s,k)=>s+weights[k],0)-100)>1e-8)throw Error('五项权重须为非负数且总和为100');return weights;}
export function scoreDifficulty(pressure,branches,weights=DEFAULT_WEIGHTS){
 validateWeights(weights);const steps=pressure.steps,knownRisk=branches.knownOperations?branches.provenWrongRatio:branches.legalOperations?null:0;
 const factors={pressure:clamp(.5*pressure.averageOccupancy+.3*pressure.peakOccupancy+.2*pressure.highPressureRatio),risk:knownRisk===null?null:clamp(knownRisk),decisions:clamp(steps?branches.uniqueCorrectNodes/steps:0),binding:clamp(pressure.doubleSlotLoad),length:clamp(steps/100)};
 const explanations={pressure:'0.5×平均稳定占用率 + 0.3×稳定峰值占用率 + 0.2×稳定占用≥4的步骤比例',risk:'已证明错误操作数 ÷ 已判定操作数；未知单列，并给出最乐观/悲观区间',decisions:'至少两个合法操作且唯一正确的节点数 ÷ 通关步数；单一可选操作不计关键决策',binding:'Σ[本步双槽选取 × (操作前占用+2)/5] ÷ 通关步数',length:'min(通关步数/100, 1)'};
 const components=Object.entries(factors).map(([key,normalized])=>({key,weight:weights[key],normalized,points:normalized===null?null:normalized*weights[key],explanation:explanations[key]}));
 const base=components.filter(c=>!['risk','decisions'].includes(c.key)).reduce((s,c)=>s+(c.points??0),0);
 const lower=base+weights.risk*branches.wrongRatioLower+weights.decisions*factors.decisions;
 const upper=base+weights.risk*branches.wrongRatioUpper+weights.decisions*clamp(steps?(branches.uniqueCorrectNodes+branches.uncertainStates)/steps:0);
 const enough=branches.coverage>=.9;const value=enough?Math.round(components.reduce((s,c)=>s+(c.points??0),0)):null;
 const rating=value===null?null:value<=20?'入门':value<=40?'简单':value<=60?'普通':value<=80?'困难':'专家';
 return {version:SCORE_VERSION,value,rating,confidence:branches.coverage===1?'完整覆盖':enough?'有限置信（仍有未知分支）':'覆盖不足，暂不评级',coverage:branches.coverage,range:[Math.floor(lower),Math.ceil(Math.min(100,upper))],components,weights:{...weights}};
}
