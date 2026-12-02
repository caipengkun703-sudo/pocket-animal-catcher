declare module '*game/tutorial-model.mjs' {
  type Level=import('../../packages/level-format/index.js').Level;
  type RuntimeState=import('../../packages/runtime-rescue/index.mjs').RuntimeState;
  type CaptureEvent=import('../../packages/runtime-rescue/index.mjs').CaptureEvent;
  export const LESSONS:readonly Level[];
  export function createLesson(id:string):{
    level:Level; readonly state:RuntimeState; readonly outcome:'win'|'lose'|'play';
    readonly rescued:boolean; readonly retried:boolean; readonly step:number;
    readonly usedGrab:boolean; readonly grab:boolean;
    select(column:number,row?:number):{events:CaptureEvent[];selected:number[];outcome:'win'|'lose'|'play'}|null;
    allowed(column:number,row?:number):boolean;retry():boolean;rescue():number[]|null;
    armGrab():boolean;hint():string;
  };
  export function tutorialProgress(storage:{getItem(key:string):string|undefined|null;setItem(key:string,value:string):void},scope:string):{
    read():{completed:string[];skipped:boolean};skip():void;complete(id:string):void;
  };
}
