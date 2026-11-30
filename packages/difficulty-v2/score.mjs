// Frozen before evaluation of the 100-level campaign. Measures are probability,
// evidence or normalized structural constraints; absolute solution length has no weight.
export const SCORE_VERSION = '2.0.0';
export const WEIGHTS = Object.freeze({
  error:14, unique:12, pressure:14, random:5, greedy:7, lookahead:14,
  irreversibility:10, color:8, queue:8, diversity:8,
});
export const MIN_COVERAGE = .90;
const clamp = x => Math.max(0,Math.min(1,x));
function count(n,name){
  if(!Number.isSafeInteger(n)||n<0)throw new RangeError('Invalid count: '+name);
  return n;
}
function unit(x,name){
  if(!Number.isFinite(x)||x < -1e-10||x > 1+1e-10)throw new RangeError('Expected ratio in [0,1]: '+name);
  return clamp(x);
}
function bounded(n,d,name){
  if(n>d)throw new RangeError(name+' exceeds denominator');
  return d?n/d:0;
}
function finite(x,name){
  if(!Number.isFinite(x)||x<0)throw new RangeError('Expected finite nonnegative '+name);
  return x;
}
// Four strategy rates. Two-sided alpha = .05/4 per rate (Bonferroni).
// Score intervals describe finite algorithm trials, never a player population.
export function winInterval(wins,runs){
  count(wins,'wins');count(runs,'runs');
  if(runs===0||wins>runs)throw new RangeError('Expected positive completed trials and wins <= runs');
  const z=2.497705474412374,p=wins/runs,z2=z*z,divisor=1+z2/runs;
  const center=(p+z2/(2*runs))/divisor;
  const radius=z*Math.sqrt((p*(1-p)+z2/(4*runs))/runs)/divisor;
  return [wins===0?0:clamp(center-radius),wins===runs?1:clamp(center+radius)];
}
const band = (low,high=low,estimate=(low+high)/2) => {
  for(const v of [low,high,estimate])unit(v,'component');
  if(low>estimate+1e-10||estimate>high+1e-10)throw new RangeError('Misordered evidence interval');
  return {estimate:clamp(estimate),low:clamp(low),high:clamp(high)};
};
function strategyBand(...rows){
  if(rows.some(row=>!row))throw Error('Missing strategy trials');
  const intervals=rows.map(row=>winInterval(row.wins,row.runs));
  const rate=Math.max(...rows.map(row=>row.wins/row.runs));
  const low=Math.max(...intervals.map(x=>x[0])),high=Math.max(...intervals.map(x=>x[1]));
  const difficulty=p=>1-Math.sqrt(p);
  return band(difficulty(high),difficulty(low),difficulty(rate));
}
export function tier(value){
  if(value===null)return null;
  return value<=20?'入门':value<=40?'简单':value<=60?'普通':value<=80?'困难':'专家';
}

export function scoreV2(evidence){
  const {decisions:d,pressure:p,color:c,queue:q,irreversibility:i,diversity:v}=evidence;
  const coverage=unit(d.coverage,'coverage'),steps=count(p.steps,'steps');
  if(!steps)throw Error('Expected at least one certified winning move');
  const choices=count(d.choiceNodes,'choiceNodes');
  const error=band(...d.wrongExposure),unique=band(
    bounded(count(d.uniqueCorrect,'confirmed unique'),choices,'unique'),
    bounded(count(d.possibleUnique,'possible unique'),choices,'possible unique'));
  const high=bounded(count(p.highSteps,'highSteps'),steps,'highSteps');
  const consecutive=bounded(count(p.adjacentHighPairs,'adjacentHighPairs'),steps-1,'adjacentHighPairs');
  const pressure=band(.6*high+.4*consecutive);
  const byName=Object.fromEntries(evidence.simulations.map(row=>[row.strategy,row]));
  const random=strategyBand(byName.random);
  const greedy=strategyBand(byName['release-slots'],byName['remove-pixels']);
  const lookahead=strategyBand(evidence.lookahead);

  const wrong=count(i.wrong,'wrong'),unknown=count(i.unknown,'unknown'),maxDepth=count(i.maxDepth,'maxDepth');
  if(!maxDepth)throw Error('Wrong continuation horizon must be positive');
  const depth=count(i.tailDepthSum,'tailDepthSum')/maxDepth;
  if(depth>wrong)throw Error('Depth exceeds the number of confirmed wrong branches');
  // Confirmed wrong branches cannot recover. Longer legal (but doomed) continuation
  // makes the consequence harder to see. Unknown branches may contribute either extreme.
  const total=wrong+unknown;
  const irreversibleLow=total?error.low*(.4+.6*depth/total):0;
  const irreversibleHigh=total?error.high*(.4+.6*(depth+unknown)/total):0;
  const irreversibility=band(irreversibleLow,irreversibleHigh);

  const selections=count(c.selections,'selected balls');
  if(!selections||q.steps!==steps)throw Error('Inconsistent evidence horizons');
  const layered=bounded(count(c.layered,'layered'),selections,'layered selections');
  const color=band(.65*clamp(finite(c.depthSum,'color depths')/(2*selections))+.35*layered);
  const blocked=bounded(count(q.blockedSteps,'blockedSteps'),steps,'blockedSteps');
  const queue=band(.75*clamp(finite(q.depthSum,'queue depths')/(3*steps))+.25*blocked);
  const logs=finite(v.logLegalSum,'legal log choices');
  const freedom=x=>logs?unit(finite(x,'winning log choices')/logs,'winning fraction'):0;
  const diversity=logs?band(1-freedom(v.logChoiceUpperSum),1-freedom(v.logChoiceSum)):band(0);
  const components={error,unique,pressure,random,greedy,lookahead,irreversibility,color,queue,diversity};
  const sum=field=>Object.entries(components).reduce((s,[key,b])=>s+WEIGHTS[key]*b[field],0);
  const unrounded=sum('estimate'),range=[sum('low'),sum('high')];
  const value=coverage>=MIN_COVERAGE?Math.round(unrounded):null;
  const provisionalRating=tier(value);
  const expertUnconfirmed=provisionalRating==='专家'&&range[0]<81;
  const rating=expertUnconfirmed?null:provisionalRating;
  const confidence=value===null?'分支覆盖不足，暂不评级':expertUnconfirmed?'专家证据区间跨线，待确认':
    coverage<1?'部分分支未知':'路径分支全覆盖，策略表现为有限样本';
  return {version:SCORE_VERSION,value,unrounded,rating,provisionalRating,coverage,range,confidence,
    components:Object.fromEntries(Object.entries(components).map(([key,b])=>[key,{...b,weight:WEIGHTS[key],points:b.estimate*WEIGHTS[key]}])),
    weights:{...WEIGHTS}};
}

