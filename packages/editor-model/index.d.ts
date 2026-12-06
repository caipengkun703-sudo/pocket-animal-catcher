import type {Level} from '../level-format/index.js';
export interface Draft {format:'animal-catcher-editor-draft';draftVersion:1;id:string;createdAt:string;updatedAt:string;revision:number;animalId?:string|null;source:{kind:'official'|'draft'|'import';id:string;name:string;order:number}|null;targetPixels:{min:number;max:number};queueBasis:string|null;pendingJson:string|null;level:Level;}
export type Point={x:number;y:number};
export const DRAFT_FORMAT:'animal-catcher-editor-draft';
export function clone<T>(value:T):T;
export function validateDraftLevel(value:unknown):{valid:boolean;errors:string[]};
export function assertDraftLevel(value:unknown):Level;
export function assertDraft(value:unknown):Draft;
export function nextOrder(orders:number[]):number;
export function ruleFingerprint(level:Level):string;
export function createDraft(options?:{order?:number;size?:number;name?:string;animalId?:string|null;level?:Level;source?:Draft['source'];id?:string;now?:string}):Draft;
export function changeDraft(draft:Draft,patch:Partial<Draft>,now?:string):Draft;
export function queueNeedsUpdate(draft:Draft):boolean;
export function parseDraftJson(draft:Draft,text:string,occupiedOrders?:number[]):Level;
export function playableLevel(value:Draft|Level|null):Level;
export function importAsDraft(value:unknown,orders:number[],options?:{id?:string;now?:string}):Draft;
export function pixelStats(level:Level):{colors:number[];capacity:number[];total:number;balls:number;balanced:boolean};
export function resizeBoard(board:Level['board'],size:number,height?:number):Level['board'];
export function paintLine(cells:number[],size:number,from:Point,to:Point,color:number,mirror?:boolean):number[];
export function floodFill(cells:number[],size:number,point:Point,color:number,mirror?:boolean):number[];
export function pointInCanvas(x:number,y:number,rect:{left:number;top:number;width:number;height:number},size:number,height?:number):Point|null;
export interface History<T> {push(before:T,after:T):void;undo(current:T):T|null;redo(current:T):T|null;readonly canUndo:boolean;readonly canRedo:boolean;clear():void;}
export function createHistory<T>(limit?:number):History<T>;
