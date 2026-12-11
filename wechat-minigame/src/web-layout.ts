import type {Rect} from './view-model';

export type SlotKind='normal'|'extra'|'rescue';
// The extra tool appends normal-zone slot ID 5. Rescue IDs 0 and 1 belong to a separate zone.
const extraSlotId=5;

/** Native safe-page coordinates. Drawing, particles and touch targets use the same rectangles. */
export function webBattleLayout(width:number,height:number,slotCount=5,rescue:number|readonly number[]=0,columns=28,rows=columns){
  const compact=height<=700,tiny=height<=590,inner=10,innerWidth=width-inner*2,panelPad=5;
  const header=tiny?36:45,boardTop=header+22;
  const toolH=Math.max(42,Math.min(77,height*.096)),toolTop=height-toolH-5;
  const rowH=Math.min(width*.158,Math.max(30,height*.077));
  const queueTop=toolTop-3*rowH-6,slotH=Math.min(58,Math.max(33,height*.079));
  const slotTop=queueTop-slotH-5,reserve=Math.max(18,slotTop-boardTop-15);
  const unit=Math.min((innerWidth-20)/columns,reserve/rows),bw=columns*unit,bh=rows*unit;
  const board={x:(width-bw)/2,y:boardTop+(reserve-bh)/2+3,w:bw,h:bh};
  const boardRim={x:board.x-6,y:board.y-6,w:bw+12,h:bh+12};
  const zone={x:inner,y:slotTop,w:innerWidth,h:slotH};
  const widths=typeof rescue==='number'?Array<number>(rescue).fill(1):rescue;
  const step=innerWidth/(slotCount+widths.reduce((sum,w)=>sum+w,0));
  const spot=(slot:number,column:number,kind:SlotKind)=>({slot,kind,x:inner+step*(column+.5),y:slotTop+slotH*.54});
  const slots=Array.from({length:slotCount},(_,slot)=>spot(slot,slot,slot===extraSlotId?'extra':'normal'));
  const rescueSlots:typeof slots=[];
  let column=slotCount;
  widths.forEach((w,slot)=>{
    // A retiring column only contributes its remaining displacement. Emit
    // anchors for visible slots, retaining their original business indices.
    if(w===1)rescueSlots.push(spot(slot,column,'rescue'));
    column+=w;
  });
  const slotRadius=Math.min(step*.43,slotH*.45),ballRadius=Math.min(innerWidth/4*.34,rowH*.41);
  const colWidth=innerWidth/4;
  const queue:Rect[][]=Array.from({length:4},(_,col)=>Array.from({length:3},(_,row)=>({x:inner+col*colWidth,y:queueTop+row*rowH,w:colWidth,h:rowH})));
  const tools=Array.from({length:4},(_,i)=>({x:inner+i*colWidth+2,y:toolTop,w:colWidth-4,h:toolH}));
  return {board,boardRim,slots,rescueSlots,tools,queue,zone,ballRadius,slotRadius,compact,tiny,inner,innerWidth,panelPad,
    field:{x:inner,y:header,w:innerWidth,h:slotTop-header},toolPanel:{x:inner,y:toolTop,w:innerWidth,h:toolH},
    queuePanel:{x:inner,y:queueTop,w:innerWidth,h:3*rowH},footer:toolTop};
}
