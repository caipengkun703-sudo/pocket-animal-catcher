import type {QueueAction} from './queue-edit.mjs';
export function createQueueDrag():{begin(id:number,pointer:number,x:number,y:number):void;move(pointer:number,x:number,y:number):boolean;cancel():void;finish(pointer:number,target:{column:number;index:number}|null):QueueAction|null};
