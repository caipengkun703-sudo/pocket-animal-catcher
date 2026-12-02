import type {Ball,Rules,BondContext,BondResult} from '../core/index.js';
import type {Level} from '../level-format/index.js';
import type {RuntimeState} from './index.mjs';
export interface QueuePosition { column:number;row:number;ball:Ball }
export function indexQueueBonds(queue:Ball[][]):Map<number,QueuePosition>;
export function isNewDiagonal(a:QueuePosition|undefined,b:QueuePosition|undefined):boolean;
export function checkedActivation(rules:Rules,context:BondContext):BondResult;
export function assertQueueLineage(state:RuntimeState,level:Level,source?:Map<number,QueuePosition>):void;
