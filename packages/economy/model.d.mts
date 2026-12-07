import type {EconomyConfig,Reward} from './config.mjs';
import type {Level} from '../level-format/index.js';
import type {Player,Library} from '../operations/model.mjs';
import type {RuntimeState} from '../runtime-rescue/index.mjs';
type Tool=keyof EconomyConfig['initialTools'];
export interface ChallengeRecord {
  id:string;levelId:string;animalId:string;version:number;level:Level;revision:number;
  status:'playing'|'revived'|'rescue-pending'|'won'|'lost'|'exited';
  started:boolean;chargeable:boolean;usedTools:boolean;revives:number;reviveLimit:number;
  createdAt:number;settledAt?:number;energyCharged?:number;runtime:RuntimeState;history:RuntimeState[];
}
export type AdEnvironment = 'develop'|'trial'|'release'|'simulated'|'unknown';
export interface AdReceipt {
  challengeId?:string|null;provider?:'platform'|'simulated';adUnitId?:string;environment?:AdEnvironment;
  id:string;scene:Tool|'energy'|'revive';sessionId:string|null;sessionRevision:number|null;
  state:'loading'|'playing'|'completed'|'closed'|'load-failed'|'play-failed';claimed:boolean;at:number;day:number;claimedAt?:number;
}
export interface Economy {
  format:'animal-catcher-economy';version:1;revision:number;clock:number;
  energy:{value:number;anchor:number};inventory:Record<Tool,number>;signIn:{count:number;lastDay:number};
  milestones:Record<string,{at:number;count:number}>;badges:string[];ads:Record<string,AdReceipt>;
  adDays:Record<string,number>;sessions:Record<string,ChallengeRecord>;activeSessionId:string|null;
  ledger:{id:string;kind:string;at:number;status?:string;sessionId?:string;tool?:Tool;energy?:number}[];
}
export interface EconomyResult {recoveredRewards?:string[];session?:ChallengeRecord;newAnimal?:boolean;recorded?:boolean;status?:string;warning?:string;reward?:Reward;alreadyClaimed?:boolean;receipt?:AdReceipt}
export interface Update {state:Economy;player:Player;result:EconomyResult}
export function dayKey(now:number):number;
export function assertEconomy(s:unknown):Economy;
export function newEconomy(config:EconomyConfig,now:number,legacy?:Record<Tool,number>|null):Economy;
export function energyView(state:Pick<Economy,'energy'|'clock'>,config:EconomyConfig,now:number):{value:number;anchor:number;enabled:boolean;maximum:number;remainingMs:number};
export function milestoneView(s:Economy,c:EconomyConfig,library:Library,player:Player):{id:string;name:string;categoryId:string;count:number;collected:number;reward:Reward;status:'available'|'claimed'|'locked'}[];
export function reduceEconomy(s:Economy|null,a:Record<string,unknown>,context:{config:EconomyConfig;library:Library;player:Player;now:number}):Update;

