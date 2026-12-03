import type {Ball,Level} from '../../packages/level-format/index.js';
export type QueueAction = {type:'clearBonds'}|{type:'bind';id:number;other:number}|{type:'unbind';id:number}| {type:'add';column:number;color:number;capacity:number}|{type:'move';id:number;column:number;index:number}|{type:'delete'|'copy';id:number}|{type:'update';id:number;color:number;capacity:number}|{type:'split';id:number;parts:number[]}|{type:'merge';id:number;other:number};
export function editQueue(queue:Ball[][],action:QueueAction,policy?:import('../../packages/visible-bonds/index.mjs').BondPolicy):Ball[][];
export function editLevelQueue(level:Level,action:QueueAction):Ball[][];
