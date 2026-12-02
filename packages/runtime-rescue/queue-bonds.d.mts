import type {Ball,Rules,BondContext,BondResult} from '../core/index.js';
import type {PolicyLevel as Level,QueueBall} from '../visible-bonds/index.mjs';
import type {RuntimeState} from './index.mjs';
export interface QueuePosition { column:number;row:number;ball:QueueBall }
export function indexQueueBonds(queue:Ball[][]):Map<number,QueuePosition>;
export function isNewDiagonal(a:QueuePosition|undefined,b:QueuePosition|undefined):boolean;
export function checkedActivation(rules:Rules,context:BondContext):BondResult;
export function assertQueueLineage(state:RuntimeState,level:Level,source?:Map<number,QueuePosition>):void;
