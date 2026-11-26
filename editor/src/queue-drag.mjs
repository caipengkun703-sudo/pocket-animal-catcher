// A pointer gesture only becomes a queue edit when released over a valid target.
export function createQueueDrag() {
 let gesture=null;
 return {
  begin(id,pointer,x,y){gesture={id,pointer,x,y,moved:false};},
  move(pointer,x,y){if(!gesture||pointer!==gesture.pointer)return false;gesture.moved ||= Math.hypot(x-gesture.x,y-gesture.y)>=5;return gesture.moved;},
  cancel(){gesture=null;},
  finish(pointer,target){
   if(!gesture||pointer!==gesture.pointer)return null;
   const old=gesture;gesture=null;
   if(!old.moved||!target||!Number.isInteger(target.column)||target.column<0||target.column>3||!Number.isInteger(target.index)||target.index<0)return null;
   return {type:'move',id:old.id,column:target.column,index:target.index};
  }
 };
}
