import type { Ball } from '../../packages/core/index.js';

export type Screen = 'home' | 'levels' | 'play' | 'album' | 'detail' | 'win' | 'lose' | 'settings' | 'rules' | 'energy' | 'rewards' | 'rescue' | 'advert' | 'exit-confirm';
export type Tool = 'undo' | 'extra' | 'grab' | 'net';
export interface AnimalCard {
  fingerprint?:string;
  levelId: string;
  animalId: string;
  name: string;
  category: string;
  categoryId?:string;
  description: string;
  displayNumber: number;
  sortOrder?: number;
  categoryOrder?: number;
  V2?: number;
  label?: string;
  /** Packaged resource paths, relative to game.js. */
  portrait: string;
  silhouette: string;
  level: { order: number; palette: string[]; board: { width: number; height: number; cells: number[] } };
  unlocked: boolean;
  completed: boolean;
  collected: boolean;
}
export type AdScene = Tool | 'energy' | 'revive';
export type AdState = 'loading'|'playing'|'rewarded'|'closed'|'load-failed'|'play-failed'|'unavailable';
export interface EconomyPresentation {
  energy:{enabled:boolean;value:number;maximum:number;remainingMs:number;adAmount:number;adDailyLimit:number;adUsed:number};
  milestones:{id:string;categoryId:string;name:string;count:number;collected:number;reward:string;status:'locked'|'available'|'claimed'}[];
  rescue:{used:number;limit:number;chargeable:boolean;chargeOnExit:boolean;available:boolean;reason:string};
  simulatedAds:boolean;
}
export interface ViewModel {
  screen: Screen;
  gameClubShown?:boolean;
  practice?:{card:AnimalCard;step:number;book:boolean;resumeOther:boolean};
  cards: AnimalCard[];
  /** Active levelId, or the exact animalId while an album detail is open. */
  selectedId: string;
  runtime: { grid: number[]; queue: Ball[][]; slots: (Ball | null)[]; rescueSlots?: (Ball | null)[] } | null;
  /** True only for a producer that replaces its runtime on every committed change. */
  immutableRuntime?:boolean;
  inventory: Record<Tool, number>;
  categoryId?:string;
  modalBase?:'home'|'album'|'play'|'rescue'|'levels';
  toolEnabled?:(tool:Tool)=>boolean;
  adReturn?:'energy'|'play'|'rescue';
  economy?:EconomyPresentation;
  adScene?:AdScene;
  adState?:AdState;
  adReady?:boolean;
  canExportAds?:boolean;
  visibleBondPolicy?:boolean;
  canSelect?:(column:number,row:number)=>boolean;
  grabMode: boolean;
  firstCatch: boolean;
  resumable: boolean;
  resumeLevelId?: string;
  lastAnimalId?:string;
  hintColumn?:number|null;
  sound: boolean;
  haptics?: boolean;
  music?: boolean;
  toast?: string;
}
/** Logical pixels. Inset values are distances from each screen edge. Include the capsule in top. */
export interface Viewport { width: number; height: number; top: number; right: number; bottom: number; left: number; pixelRatio?: number }
export type ViewAction =
  | {type:'rescue-exit';destination:'home'|'retry'}
  | {type:'cycle-animal';direction:1|-1}
  | {type:'pet'|'export-ad-events'|'practice-book'|'practice-skip'|'practice-formal'|'practice-home'}
  | { type: 'home' | 'levels' | 'album' | 'back' | 'resume' | 'retry' | 'next' | 'haptics' | 'sound' | 'settings' | 'music' | 'locate' | 'rules' | 'hint' | 'energy' | 'rewards' | 'abandon' | 'confirm-exit' | 'cancel-exit' | 'close-ad' | 'sim-complete' | 'sim-close' | 'sim-fail' }
  | { type: 'start'; levelId: string }
  | { type: 'detail'; animalId: string }
  | { type: 'ad'; scene:AdScene }
  | { type: 'chapter';categoryId:string }
  | { type: 'category';categoryId:string }
  | { type: 'claim-milestone';id:string }
  | { type: 'pick'; column: number; row: number }
  | { type: 'tool'; tool: Tool; watch?:true };
export interface FlightEvent { ballId: number; slot: number; color: number; pixel: number; remaining: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface HitRegion extends Rect { action: ViewAction }
