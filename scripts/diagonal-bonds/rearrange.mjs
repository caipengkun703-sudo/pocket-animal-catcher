import {inspectPairs} from '../visible-bonds/rearrange.mjs';
import {seededRandom} from '../../packages/analysis/index.mjs';

export const diagonal=({a,b})=>Math.abs(a.column-b.column)===1 && Math.abs(a.row-b.row)===1;
export const opening=pair=>diagonal(pair)&&Math.max(pair.a.row,pair.b.row)===1;
const signature=q=>q.map(col=>col.map(b=>b.id).join(',')).join(';');
function movedPositions(original,queue){
  let moved=0;
  for(const [column,balls] of queue.entries())for(const [row,ball] of balls.entries()){
    if(original[column][row]?.id!==ball.id)moved++;
  }
  return moved;
}

// Move only endpoints of illegal pairs. Each proposal places the moved endpoint
// exactly one column and one row away from the original partner. Re-check all
// pairs because insertion/removal may offset later balls in the same column.
export function proposals(original,{width=110,depth=6,limit=160}={}){
  if(inspectPairs(original).every(diagonal))return [{queue:original,moves:[],changed:0,cross:0}];
  const rng=seededRandom(26201177),seen=new Set([signature(original)]),found=[];
  let layer=[{queue:original,moves:[],cross:0}];
  for(let round=0;round<depth&&layer.length;round++){
    const next=[];
    for(const state of layer){
      const invalid=inspectPairs(state.queue).filter(p=>!diagonal(p));
      for(const {a,b} of invalid)for(const [end,mate] of [[a,b],[b,a]]){
        for(const c of [mate.column-1,mate.column+1])for(const r of [mate.row-1,mate.row+1]){
          if(c<0||c>3||r<0||r>state.queue[c].length-(end.column===c?1:0))continue;
          const queue=state.queue.map(col=>col.slice());
          const [ball]=queue[end.column].splice(end.row,1);
          queue[c].splice(r,0,ball);
          const key=signature(queue);
          if(seen.has(key))continue;
          seen.add(key);
          const violations=inspectPairs(queue).filter(p=>!diagonal(p)).length;
          const candidate={queue,moves:[...state.moves,{id:end.id,from:[end.column,end.row],to:[c,r]}],
            changed:movedPositions(original,queue),cross:state.cross+Number(c!==end.column),violations,tie:rng()};
          if(violations===0)found.push(candidate);
          else next.push(candidate);
        }
      }
    }
    if(found.length>=limit)break;
    next.sort((a,b)=>a.violations-b.violations||a.cross-b.cross||a.changed-b.changed||a.tie-b.tie);
    layer=next.slice(0,width);
  }
  found.sort((a,b)=>a.moves.length-b.moves.length||a.cross-b.cross||a.changed-b.changed||a.tie-b.tie);
  return found.slice(0,limit);
}

// When the local corrections all fail proof replay and search, try reconstructing
// one preset at a nearby diagonal. Every unrelated ball keeps its relative order.
export function alternatePlacements(original,initial){
  const seen=new Set(initial.map(p=>signature(p.queue))),found=[];
  for(const seed of initial.slice(0,20)){
    for(const pair of inspectPairs(seed.queue)){
      const {a,b}=pair;
      const free=seed.queue.map(col=>col.filter(ball=>ball.id!==a.id&&ball.id!==b.id));
      const left=seed.queue[a.column][a.row],right=seed.queue[b.column][b.row];
      for(let ca=0;ca<4;ca++)for(const cb of [ca-1,ca+1]){
        if(cb<0||cb>3)continue;
        for(let ra=0;ra<=free[ca].length;ra++)for(const rb of [ra-1,ra+1]){
          if(rb<0||rb>free[cb].length)continue;
          const queue=free.map(col=>col.slice());
          queue[ca].splice(ra,0,left);queue[cb].splice(rb,0,right);
          const key=signature(queue);if(seen.has(key))continue;seen.add(key);
          if(!inspectPairs(queue).every(diagonal))continue;
          const moves=[...seed.moves,...[[a,ca,ra],[b,cb,rb]].filter(([p,c,r])=>p.column!==c||p.row!==r)
            .map(([p,c,r])=>({id:p.id,from:[p.column,p.row],to:[c,r],joint:true}))];
          found.push({queue,moves,cross:seed.cross+Number(ca!==a.column)+Number(cb!==b.column),changed:movedPositions(original,queue)});
        }
      }
    }
  }
  return found.sort((a,b)=>a.changed-b.changed||a.cross-b.cross||a.moves.length-b.moves.length).slice(0,700);
}
