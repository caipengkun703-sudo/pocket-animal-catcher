export interface Reward {energy?:number;tools?:Partial<Record<'undo'|'extra'|'grab'|'net',number>>;badge?:boolean}
export interface EconomyConfig {version:1;revision:number;energy:{enabled:boolean;initial:number;maximum:number;intervalMinutes:number;protectedLevels:number;adAmount:number;adDailyLimit:number};initialTools:Record<'undo'|'extra'|'grab'|'net',number>;reviveLimit:number;simulatedAds:boolean;signIn:Reward[];milestones:{count:number;reward:Reward}[]}
export const TOOLS:('undo'|'extra'|'grab'|'net')[];
export const TOOL_NAMES:Record<'undo'|'extra'|'grab'|'net',string>;
export const DEFAULT_CONFIG:EconomyConfig;
export function copy<T>(value:T):T;
export function assertConfig(value:unknown):EconomyConfig;
export function rewardText(reward:Reward):string;
