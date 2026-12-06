import type {Ball,Rules,BondResult} from '../core/index.js';
import type {PolicyLevel as Level,QueueBall,rulesForLevel} from '../visible-bonds/index.mjs';

export interface RuntimeState {
  width?:number;
  height?:number;
  grid:number[];
  queue:QueueBall[][];
  slots:(Ball|null)[];
  rescueSlots:[Ball|null,Ball|null];
  completed:number[];
  extraMode:0|1|2;
  bondsActivated:number;
  bondTrySignature:string;
  serial:number;
  done?:boolean;
  active?:number;
  arrivals?:number;
  netBusy?:boolean;
}
export interface CaptureEvent {ballId:number;slot:number;color:number;pixel:number;remaining:number;zone:'normal'|'rescue'}
export interface RescuePlan {ids:[number,number];from:[number,number];signature:string}
export function live(state:Pick<RuntimeState,'slots'|'rescueSlots'>):Ball[];
export function runtimeFor(level:Level):Readonly<ReturnType<typeof rulesForLevel>>;
export function initialRuntime(level:Level):RuntimeState;
export function assertRuntime(state:unknown,options?:{allowCompletedSlots?:boolean}):RuntimeState;
export function confirmRuntime(rules:Rules,state:Pick<RuntimeState,'grid'|'slots'|'rescueSlots'>):CaptureEvent[];
export function settleRuntime(rules:Rules,source:RuntimeState):{state:RuntimeState;events:CaptureEvent[]};
export function runtimeOutcome(rules:Rules,state:RuntimeState):'play'|'win'|'lose';
export function activateRuntimeBonds(rules:Rules,state:RuntimeState,total:number):BondResult&{deferred?:boolean};
export function planRescue(rules:Rules,state:RuntimeState):RescuePlan;
export function applyRescue(rules:Rules,source:RuntimeState,plan:RescuePlan):RuntimeState;
