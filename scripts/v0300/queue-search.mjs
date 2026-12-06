// Zoo review boards have single balls and four visible lanes. Walks are generated
// independently per run so an early failure does not shift the next run's choices.
import {context} from '../../packages/analysis/index.mjs';

function samplePaths(level, seed, runs) {
  const rules=context(level).rules;
  const paths=[];
  for(let run=0;run<runs;run++){
    const random=rules.rng(seed+run*1013);
    const left=level.queue.map(lane=>lane.length),path=[];
    while(left.some(n=>n>0)){
      const open=[0,1,2,3].filter(i=>left[i]>0);
      const lane=open[Math.floor(random()*open.length)];
      path.push(lane);left[lane]--;
    }
    paths.push(path);
  }
  return paths;
}

function evaluate(level, paths) {
  const ctx=context(level);
  let wins=0,steps=0,solution=null;
  for(const path of paths){
    let state=ctx.initial;
    for(const column of path){
      if(ctx.rules.outcome(state)!=='play')break;
      state=ctx.rules.advanceRuntime(state,column);
      steps++;
    }
    if(ctx.rules.outcome(state)==='win'){
      wins++;
      solution??=path;
    }
  }
  return {score:wins/paths.length+.35*steps/(paths.length*paths[0].length),solution};
}

export function improveQueue(level, originalPath) {
  const random=context(level).rules.rng(level.generation.seed+51533);
  const pick=count=>Math.floor(random()*count);
  const check=samplePaths(level,level.order+921403,128);
  let selected=level.queue,proof=originalPath,quality=evaluate(level,check).score;
  for(let round=0;round<10;round++){
    const walks=samplePaths(level,level.order+529857+22980*round,28);
    let current=selected,currentScore=evaluate({...level,queue:current},walks).score;
    for(let trial=0;trial<100;trial++){
      const queue=current.map(lane=>lane.slice());
      const a=pick(4),b=pick(4),x=pick(queue[a].length);
      const y=pick(queue[b].length);
      if(queue[a][x].c===queue[b][y].c && queue[a][x].n===queue[b][y].n)continue;
      [queue[a][x],queue[b][y]]=[queue[b][y],queue[a][x]];
      const result=evaluate({...level,queue},walks);
      if(result.score>currentScore){
        current=queue;currentScore=result.score;
      }
    }
    const result=evaluate({...level,queue:current},check);
    if(result.solution && result.score>quality){
      selected=current;quality=result.score;proof=result.solution;
    }
  }
  return {queue:selected,path:proof};
}
