import type {Rect} from './view-model';

export function webBattleLayout(width:number,height:number,slotCount=5,rescueCount=0) {
  const compact=height<=700,tiny=height<=590;
  const side=tiny?41:Math.min(55,Math.max(44,height*.06));
  const ballRadius=side/2,margin=tiny?3:5, padding=tiny?6:9;
  const x=8, w=width-16, inner=x+padding+1, innerWidth=w-2*(padding+1);
  const panelTop=5+(tiny?30:36)+margin, panelPad=tiny?5:7;
  const boardTop=panelTop+panelPad+17+4+4+4;
  const reserve=(tiny?408:compact?426:480)+(rescueCount?compact?52:54:0);
  const boardSide=Math.min(innerWidth,Math.max(tiny?96:136,height-reserve));
  const boardRim={x:(width-boardSide)/2,y:boardTop,w:boardSide,h:boardSide};
  const board={x:boardRim.x+4,y:boardTop+4,w:boardSide-8,h:boardSide-8};
  const slotTop=boardTop+boardSide+4;
  const captureH=side+(compact?14:30);
  const zone={x:inner,y:slotTop,w:innerWidth,h:captureH};
  const slotX=inner+9+(compact?47:0),slotW=innerWidth-18-(compact?47:0);
  const slots=Array.from({length:slotCount},(_,i)=>({x:slotX+(i+.5)*(slotW+4)/slotCount-2,y:slotTop+(compact?7:23)+ballRadius}));
  const rescueTop=slotTop+captureH+3;
  const rescueSlots=Array.from({length:rescueCount},(_,i)=>({x:innerWidth+inner-4-(rescueCount-i-.5)*(side+9),y:rescueTop+ballRadius+4}));
  const panelH=slotTop+captureH+panelPad-panelTop+(rescueCount?side+11:0);
  const field={x,y:panelTop,w,h:panelH};
  const toolTop=panelTop+panelH+margin, toolY=toolTop+panelPad+(compact?0:16);
  const toolPanel={x,y:toolTop,w,h:panelPad*2+(compact?0:16)+43};
  const toolArea=innerWidth-59,toolW=(toolArea-12)/4;
  const tools=Array.from({length:4},(_,i)=>({x:inner+i*(toolW+4),y:toolY,w:toolW,h:43}));
  const inventory={x:inner+toolArea+5,y:toolY,w:54,h:43};
  const qy=toolTop+toolPanel.h+margin,gridY=qy+panelPad+15+(tiny?2:3);
  const qHeight=3*side+8, columnW=(innerWidth-21)/4;
  const queue:Rect[][]=Array.from({length:4},(_,col)=>Array.from({length:3},(_,row)=>({
    x:inner+col*(columnW+7),y:gridY+row*(side+4),w:columnW,h:side
  })));
  const queuePanel={x,y:qy,w,h:gridY+qHeight+panelPad-qy};
  return {board,boardRim,field,zone,slots,rescueSlots,tools,inventory,toolPanel,queuePanel,queue,ballRadius,
    compact,tiny,inner,innerWidth,panelPad,footer:queuePanel.y+queuePanel.h+margin};
}
