/** Both renderers project the same queue IDs; columns and rows are freshly read after every move. */
export function queueBondDisplay(queue) {
  const locations=new Map();
  queue.forEach((balls,column)=>balls.forEach((ball,row)=>locations.set(ball.id,{ball,column,row})));
  const pairs=[],hidden=[];
  for(const from of locations.values()){
    if(from.row>=3||from.ball.bond==null)continue;
    const to=locations.get(from.ball.bond);
    if(!to||to.ball.bond!==from.ball.id||to.ball.id===from.ball.id)continue;
    if(to.row>=3)hidden.push({from,to});
    else if(from.ball.id<to.ball.id)pairs.push({from,to});
  }
  return {pairs,hidden};
}
export function partnerMarker(from,to){
  return to.column>from.column?'→'+(to.column+1):(to.column+1)+'←';
}
function point(x,y){return {x,y};}
function crossesBall(a,b,s){
  const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
  const t=len?Math.max(0,Math.min(1,((s.x-a.x)*dx+(s.y-a.y)*dy)/len)):0;
  return Math.hypot(s.x-a.x-t*dx,s.y-a.y-t*dy)<s.r+1;
}

/** Return an axis-aligned path touching the two painted balls. If the ordinary row elbow crosses
 * another ball, use the channel between columns, or join two such channels above the first row. */
function singleRoute(a,b,balls,elbowSameRow){
  const flat=Math.abs(a.y-b.y)<Math.min(a.r,b.r)*.5;
  const [first,last]=flat?(a.x<b.x?[a,b]:[b,a]):(a.y<b.y?[a,b]:[b,a]);
  const u=point(first.x+(flat ? .72*first.r:0),first.y+(flat?0:.72*first.r));
  const v=point(last.x-(flat ? .72*last.r:0),last.y-(flat?0:.72*last.r));
  const mid=(u.y+v.y)/2;
  let ordinary=flat?[u,v]:[u,point(u.x,mid),point(v.x,mid),v];
  if(flat&&elbowSameRow){
    const start=point(first.x+first.r*.55,first.y-first.r*.53),end=point(last.x-last.r*.55,last.y-last.r*.53);
    const channel=Math.min(first.y-first.r*.94,last.y-last.r*.94);
    ordinary=[start,point(start.x,channel),point(end.x,channel),end];
  }
  const others=balls.filter(s=>s.id!==a.id&&s.id!==b.id);
  if(!others.some(s=>ordinary.slice(1).some((p,i)=>crossesBall(ordinary[i],p,s))))return ordinary;
  const [left,right]=a.x<b.x?[a,b]:[b,a];
  const begin=point(left.x+.72*left.r,left.y),end=point(right.x-.72*right.r,right.y);
  const between=[...new Set(others.map(s=>s.x).filter(x=>x>left.x&&x<right.x))].sort((x,y)=>x-y);
  const firstX=(left.x+(between[0]??right.x))/2,lastX=((between[between.length-1]??left.x)+right.x)/2;
  if(!between.length)return [begin,point(firstX,begin.y),point(firstX,end.y),end];
  const above=Math.min(...balls.map(s=>s.y-s.r))-2;
  return [begin,point(firstX,begin.y),point(firstX,above),point(lastX,above),point(lastX,end.y),end];
}

// Compare complete polylines, including collinear overlaps. All segments are axis-aligned.
function intersections(points,routes){
  let count=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(a.x===b.x&&a.y===b.y)continue;
    for(const line of routes)for(let j=1;j<line.length;j++){
      const p=line[j-1],q=line[j];
      if(p.x===q.x&&p.y===q.y)continue;
      if(Math.max(Math.min(a.x,b.x),Math.min(p.x,q.x))<=Math.min(Math.max(a.x,b.x),Math.max(p.x,q.x))&&
         Math.max(Math.min(a.y,b.y),Math.min(p.y,q.y))<=Math.min(Math.max(a.y,b.y),Math.max(p.y,q.y)))count++;
    }
  }
  return count;
}

export function bondRoute(a,b,balls,previous=[],elbowSameRow=false){
  const direct=singleRoute(a,b,balls,elbowSameRow);
  let best=direct,least=intersections(direct,previous);
  if(!least)return direct;
  const [left,right]=a.x<b.x?[a,b]:[b,a];
  const columns=[...new Set(balls.map(o=>o.x).filter(x=>x>left.x&&x<right.x))].sort((x,y)=>x-y);
  const firstX=(left.x+(columns[0]??right.x))/2,lastX=((columns[columns.length-1]??left.x)+right.x)/2;
  const u=point(left.x+.72*left.r,left.y),v=point(right.x-.72*right.r,right.y);
  const others=balls.filter(o=>o.id!==a.id&&o.id!==b.id);
  const lanes=[(u.y+v.y)/2,...balls.map(o=>o.y-o.r-2),...balls.map(o=>o.y+o.r+2)];
  for(const y of lanes){
    // Separate the two stems even for neighbouring columns so opposite diagonals can pass.
    for(const offset of [0,Math.min(left.r,right.r)*.30]){
      const x1=firstX-offset,x2=lastX+offset;
      const route=[u,point(x1,u.y),point(x1,y),point(x2,y),point(x2,v.y),v];
      if(others.some(o=>route.slice(1).some((p,i)=>crossesBall(route[i],p,o))))continue;
      const count=intersections(route,previous);
      if(count<least){best=route;least=count;if(!count)return best;}
    }
  }
  return best;
}

/** Generate matching rounded Canvas and SVG commands, including end-cap positions. */
export function roundedBond(points){
  const commands=[['M',points[0].x,points[0].y]];
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    const l1=Math.hypot(a.x-b.x,a.y-b.y),l2=Math.hypot(c.x-b.x,c.y-b.y);
    if(!l1||!l2)continue;
    const k=Math.min(5,l1/2,l2/2);
    commands.push(['L',b.x+(a.x-b.x)*k/l1,b.y+(a.y-b.y)*k/l1]);
    commands.push(['Q',b.x,b.y,b.x+(c.x-b.x)*k/l2,b.y+(c.y-b.y)*k/l2]);
  }
  const last=points[points.length-1];commands.push(['L',last.x,last.y]);
  return commands;
}
