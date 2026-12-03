import {context,replayPath} from '../../packages/analysis/index.mjs';
import {validatePresetDistances,validateDiagonalPresets,DIAGONAL_BOND_POLICY} from '../../packages/visible-bonds/policy.mjs';
import {indexQueueBonds} from '../../packages/runtime-rescue/queue-bonds.mjs';

function originalGroups(entry){
  const byId=new Map(entry.level.queue.flat().map(b=>[b.id,b]));
  // For later levels, a dynamic pair on the old path is not a static attachment.
  const ordered=replayPath(entry.level,entry.proof.path).frames.flatMap(f=>f.selected.map(b=>byId.get(b.id)));
  const used=new Set(),groups=[];
  for(const b of ordered)if(!used.has(b.id)){
    const group=b.bond?[b,byId.get(b.bond)]:[b];group.forEach(x=>used.add(x.id));groups.push(group);
  }
  return groups;
}
export function planner(entry){
  const original=originalGroups(entry),{rules,initial}=context(entry.level);
  return function sequence(random,soft){
    if(!soft)return original;
    const groups=original.slice(),result=[];let state=initial;
    while(groups.length){
      let best=-Infinity,selected,nextState;
      const seen=new Set();
      for(let i=0;i<groups.length;i++){
        const group=groups[i],signature=group.map(b=>b.c+'-'+b.n).join('+');
        if(seen.has(signature))continue;seen.add(signature);
        const q=[[group[0]],group[1]?[group[1]]:[],[],[]];
        const next=rules.advanceRuntime({...state,q},0,5);
        if(!next||next.ss.length===5)continue;
        const rank=-next.ss.length*5-next.ss.reduce((n,b)=>n+b.n,0)*.18+random()*2.5;
        if(rank>best){selected=i;best=rank;nextState=next;}
      }
      if(selected===undefined)return original;
      result.push(groups.splice(selected,1)[0]);state=nextState;
    }
    return result;
  };
}
export function deal(groups,random,jitter,policy=DIAGONAL_BOND_POLICY){
  const scheduled=groups.map((balls,i)=>({balls,order:i+random()*jitter})).sort((a,b)=>a.order-b.order);
  const q=[[],[],[],[]];
  for(const {balls} of scheduled){
    const columns=q.map((lane,c)=>({c,cost:lane.length+random()*4})).sort((a,b)=>a.cost-b.cost);
    if(balls.length===2){
      // Keep the scheduler's first choices whenever the two insertion positions fit.
      const feasible=columns.flatMap(left=>columns.filter(right=>right.c!==left.c&&
        (policy===DIAGONAL_BOND_POLICY?
          Math.abs(left.c-right.c)===1&&Math.abs(q[left.c].length-q[right.c].length)===1:
          Math.abs(q[left.c].length-q[right.c].length)+Math.abs(left.c-right.c)<=3))
        .map(right=>[left,right]));
      if(!feasible.length)return null;
      balls.forEach((b,i)=>q[feasible[0][i].c].push(b));
    }else balls.forEach((b,i)=>q[columns[i].c].push(b));
  }
  indexQueueBonds(q);
  return q;
}
export function mutate(queue,random,policy=DIAGONAL_BOND_POLICY){
  const positions=indexQueueBonds(queue);
  const q=queue.map(a=>a.slice()),pick=n=>Math.floor(random()*n),nonempty=q.map((a,i)=>a.length?i:-1).filter(i=>i>=0);
  const a=nonempty[pick(nonempty.length)],i=pick(q[a].length),method=pick(5);
  const others=q.map((_,c)=>c).filter(c=>c!==a);
  if(method<=1){
    const j=method===0?Math.min(q[a].length-1,i+1):pick(q[a].length);
    [q[a][i],q[a][j]]=[q[a][j],q[a][i]];
  }else if(method===2){
    const other=others.filter(c=>q[c].length);if(!other.length)return q;
    const b=other[pick(other.length)],j=pick(q[b].length);
    const left=q[a][i],right=q[b][j];
    // Swapping the two partners together still leaves them in separate columns.
    if(left.bond!==right.id && (positions.get(left.bond)?.column===b || positions.get(right.bond)?.column===a))return queue;
    [q[a][i],q[b][j]]=[right,left];
  }else if(method===3){
    const b=others[pick(others.length)],j=pick(q[b].length+1);
    if(positions.get(q[a][i].bond)?.column===b)return queue;
    q[b].splice(j,0,...q[a].splice(i,1));
  }else{
    const paired=q.flat().filter(b=>b.bond);if(!paired.length)return q;
    const one=paired[pick(paired.length)],pair=[one,q.flat().find(b=>b.id===one.bond)];
    for(const ball of pair){const lane=q.find(l=>l.includes(ball));lane.splice(lane.indexOf(ball),1);}
    const b=others[pick(others.length)];[a,b].forEach((c,k)=>q[c].splice(pick(q[c].length+1),0,pair[k]));
  }
  return (policy===DIAGONAL_BOND_POLICY?validateDiagonalPresets(q):validatePresetDistances(q)).length ? queue : q;
}
