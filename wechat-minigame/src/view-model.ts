import type { Ball } from '../../packages/core/index.js';

export type Screen = 'home' | 'levels' | 'play' | 'album' | 'detail' | 'win' | 'lose' | 'settings' | 'checkin' | 'tutorial' | 'rules' | 'inventory';
export type Tool = 'undo' | 'extra' | 'grab' | 'net';
export interface AnimalCard {
  levelId: string;
  animalId: string;
  name: string;
  category: string;
  description: string;
  displayNumber: number;
  /** Packaged resource paths, relative to game.js. */
  portrait: string;
  silhouette: string;
  level: { order: number; palette: string[]; board: { width: number; height: number; cells: number[] } };
  unlocked: boolean;
  completed: boolean;
  collected: boolean;
}
export interface ViewModel {
  screen: Screen;
  cards: AnimalCard[];
  /** Active level or animal detail ID; the first card is used when absent. */
  selectedId: string;
  runtime: { grid: number[]; queue: Ball[][]; slots: (Ball | null)[]; rescueSlots?: (Ball | null)[] } | null;
  inventory: Record<Tool, number>;
  grabMode: boolean;
  firstCatch: boolean;
  resumable: boolean;
  resumeLevelId?: string;
  lastAnimalId?:string;
  hintColumn?:number|null;
  sound: boolean;
  music?: boolean;
  toast?: string;
}
/** Logical pixels. Inset values are distances from each screen edge. Include the capsule in top. */
export interface Viewport { width: number; height: number; top: number; right: number; bottom: number; left: number; pixelRatio?: number }
export type ViewAction =
  | { type: 'home' | 'levels' | 'album' | 'back' | 'resume' | 'retry' | 'next' | 'sound' | 'settings' | 'checkin' | 'tutorial' | 'music' | 'locate' | 'rules' | 'inventory' | 'hint' }
  | { type: 'start'; levelId: string }
  | { type: 'detail'; animalId: string }
  | { type: 'pick'; column: number; row: number }
  | { type: 'tool'; tool: Tool };
export interface FlightEvent { ballId: number; slot: number; color: number; pixel: number; remaining: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface HitRegion extends Rect { action: ViewAction }
