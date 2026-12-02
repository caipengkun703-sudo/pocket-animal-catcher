import assert from 'node:assert/strict';
import {seededRandom} from '../../packages/analysis/index.mjs';

export function inspectPairs(queue){
  const positions=new Map();
  for(const [column,q] of queue.entries())for(const [row,ball] of q.entries()){
    assert.ok(!positions.has(ball.id),'duplicate ball '+ball.id);
    positions.set(ball.id,{id:ball.id,row,column,partner:ball.bond});
  }
  const pairs=[];
  for(const p of positions.values()){
    if(p.partner==null)continue;
    const q=positions.get(p.partner);
    assert.ok(q&&p.id!==p.partner&&q.partner===p.id&&q.column!==p.column,'invalid bond '+p.id);
    if(p.id>q.id)continue;
    pairs.push({a:p,b:q,distance:Math.abs(p.row-q.row)+Math.abs(p.column-q.column),visible:p.row<3&&q.row<3});
  }
  return pairs;
}

// Keep each ball in its original column and all unrelated balls in their relative order.
// Assign rows jointly; every change is a shift induced by repositioning a bonded endpoint.
export function candidateQueue(queue,seed){
  const pairs=inspectPairs(queue);
  if(pairs.every(pair=>pair.distance<=3))return queue;
  const random=seededRandom(seed);
  const slots=queue.map(col=>Array(col.length).fill(null));
  const byId=new Map(queue.flat().map(ball=>[ball.id,ball]));
  const linked=new Set(pairs.flatMap(p=>[p.a.id,p.b.id]));
  // Reserve existing legal pairs first so a distant pair does not displace them unnecessarily.
  const order=pairs.map(p=>({p,tie:random()})).sort((a,b)=>Number(a.p.distance>3)-Number(b.p.distance>3)||a.tie-b.tie);
  for(const {p:{a,b}} of order){
    const colDistance=Math.abs(a.column-b.column);
    const options=[];
    for(let r=0;r<slots[a.column].length;r++){
      if(slots[a.column][r])continue;
      for(let s=Math.max(0,r-(3-colDistance));s<=Math.min(slots[b.column].length-1,r+3-colDistance);s++){
        if(slots[b.column][s])continue;
        const shift=Math.abs(a.row-r)+Math.abs(b.row-s);
        const endpointMoves=Number(a.row!==r)+Number(b.row!==s);
        options.push({r,s,shift,endpointMoves,tie:random()});
      }
    }
    if(!options.length)return null;
    const minShift=Math.min(...options.map(o=>o.shift));
    const allowance=seed%8===0?1:0;
    const eligible=options.filter(o=>o.shift<=minShift+allowance);
    eligible.sort((a,b)=>a.shift-b.shift||
      (seed%3===0?a.endpointMoves-b.endpointMoves:0)||a.tie-b.tie);
    const {r,s}=eligible[0];
    slots[a.column][r]=byId.get(a.id);slots[b.column][s]=byId.get(b.id);
  }
  const result=slots.map((col,i)=>{
    const free=queue[i].filter(ball=>!linked.has(ball.id));let k=0;
    return col.map(ball=>ball??free[k++]);
  });
  assert.ok(inspectPairs(result).every(pair=>pair.distance<=3));
  return result;
}

// Some short columns contain only a mate of a very deep ball. If row-only
// placement cannot yield a win, relocate one endpoint into another column.
export function relocateEndpoints(original,seed){
  const random=seededRandom(seed);
  let queue=original.map(col=>col.slice());
  for(let step=0;step<12;step++){
    const invalid=inspectPairs(queue).filter(p=>p.distance>3);
    if(!invalid.length)return queue;
    const pair=invalid[Math.floor(random()*invalid.length)];
    const options=[];
    for(const [a,b] of [[pair.a,pair.b],[pair.b,pair.a]]){
      for(let col=0;col<4;col++){
        if(col===b.column)continue;
        const tolerance=3-Math.abs(col-b.column);
        for(let row=Math.max(0,b.row-tolerance);row<=Math.min(queue[col].length-(a.column===col?1:0),b.row+tolerance);row++){
          const next=queue.map(c=>c.slice());
          const [ball]=next[a.column].splice(a.row,1);
          next[col].splice(row,0,ball);
          const cost=inspectPairs(next).reduce((sum,p)=>sum+Math.max(0,p.distance-3),0);
          const shifts=col===a.column?Math.abs(row-a.row):queue[a.column].length-a.row+queue[col].length-row;
          options.push({next,cost,shifts,tie:random()});
        }
      }
    }
    if(!options.length)return null;
    // Prioritize fewer displaced balls, with seeded alternatives when necessary.
    options.sort((a,b)=>a.cost-b.cost||(seed%4===0?a.shifts-b.shifts:0)||a.tie-b.tie);
    queue=options[0].next;
  }
  return null;
}
