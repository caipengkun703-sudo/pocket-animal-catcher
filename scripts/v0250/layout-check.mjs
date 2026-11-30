import assert from 'node:assert/strict';
export async function bounds(page){
 return page.evaluate(()=>{
  const groups=['#slots > div','#queue > button,.queue .empty','.tool-row button,.economy-gamebar button'];
  const rect=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
  const touchTargets=groups.map(g=>[...document.querySelectorAll(g)].map(rect));
  const covered=[];
  for(const node of document.querySelectorAll('#queue button,.tool-row button,.economy-gamebar button')){
   const b=rect(node),top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
   if(!node.contains(top))covered.push(node.getAttribute('aria-label')??node.id);
  }
  const overlaps=[];
  touchTargets.forEach((group,index)=>group.forEach((a,i)=>group.slice(i+1).forEach(b=>{
   if(a.x<b.right-.6&&a.right>b.x+.6&&a.y<b.bottom-.6&&a.bottom>b.y+.6)overlaps.push(index);
  })));
  return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
   board:rect(document.querySelector('#board')),slots:rect(document.querySelector('#slots')),tools:rect(document.querySelector('.tool-panel')),
   queue:rect(document.querySelector('#queue')),foot:rect(document.querySelector('.game-foot')),
   horizontalOverflow:document.documentElement.scrollWidth>innerWidth,overlaps,covered,
   viewportScale:visualViewport.scale,maxTouchPoints:navigator.maxTouchPoints,buttonTouchAction:getComputedStyle(document.querySelector('#queue button')).touchAction,
   waitingLabels:[...document.querySelectorAll('#slots .crate,#rescueSlots .crate')].filter(el=>/等待/.test(el.textContent)||/等待/.test(getComputedStyle(el,'::after').content)).length};
 });
}
export function assertLayout(b){
 assert.equal(b.horizontalOverflow,false);assert.deepEqual(b.overlaps,[]);assert.deepEqual(b.covered,[]);
 for(const area of [b.board,b.tools,b.queue,b.slots]){assert.ok(area.y>=-.5&&area.bottom<=b.height+.5,JSON.stringify(b));}
 assert.equal(b.waitingLabels,0);assert.equal(b.viewportScale,1);assert.ok(b.maxTouchPoints>0);assert.equal(b.buttonTouchAction,'manipulation');
}
