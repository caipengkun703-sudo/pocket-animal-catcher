import type {Level} from '../level-format/index.js';
import type {Draft} from '../editor-model/index.js';
export interface Animal {animalId:string;displayNumber:number;name:string;categoryId:string;description:string;image:string|null;silhouette:{mode:'alpha'|'asset';assetId:string|null};sortOrder:number;enabled:boolean}
export interface Category {categoryId:string;name:string;sortOrder:number}
export interface Asset {assetId:string;dataUrl:string;sha256:string}
export interface Proof {fingerprint:string;path:number[];capacity:5;usesTools:false}
export interface Entry {levelId:string;name:string;animalId:string|null;sortOrder:number;enabled:boolean;archived:boolean;version:number;level:Level;proof:Proof|null;analysisSummary:null|{fingerprint:string;score:number|null;coverage:number;version:string}}
export interface Library {format:'animal-catcher-library';version:1;revision:number;categories:Category[];animals:Animal[];entries:Entry[];assets:Record<string,Asset>;retiredLevelIds:string[]}
export interface Player {format:'animal-catcher-player-v2';version:1;completed:Record<string,{animalId:string;version:number;firstAt:string;usedTools?:boolean}>;unlocked:Record<string,{levelId:string;firstAt:string}>}
export function clone<T>(value:T):T;export function uid(prefix:string):string;
export function emptyLibrary():Library;export function emptyPlayer():Player;
export function assertLibrary(value:unknown):Library;export function assertPlayer(value:unknown):Player;
export function sha(value:string|Uint8Array):Promise<string>;
export function createProof(level:Level,path:number[]):Promise<Proof>;
export function verifyProof(entry:Entry):Promise<boolean>;
export function gate(w:Library,e:Entry):Promise<boolean>;
export function createEntry(w:Library,level:Level,options?:{fromDraft?:boolean;animalId?:string|null}):Entry;
export function replaceFromDraft(e:Entry,draft:Draft):Promise<Entry>;
export function removeEntry(w:Library,levelId:string,p:Player):Library;
export function activeEntries(w:Library):Entry[];
export function levelAccess(w:Library,p:Player):(Entry&{completed:boolean;accessible:boolean})[];
export function collection(w:Library,p:Player,categoryId?:string|null):{total:{collected:number;planned:number;opened:number;openedCollected:number};categories:(Category&{collected:number;planned:number;opened:number;openedCollected:number})[];animals:(Animal&{status:'unlocked'|'locked'|'planned';levels:Entry[]})[]};
export function validateRelease(w:Library):Promise<Library>;export function validateAssets(w:Library):Promise<void>;
export function exportPackage(w:Library):Promise<unknown>;export function importPackage(value:unknown):Promise<Library>;
export function verifyArchivedRelease(w:Library):Promise<Library>;
export function readArchivedPackage(value:unknown):Promise<Library>;
export function backupArchivedPackage(w:Library):Promise<unknown>;
export function exportCatalog(w:Library):unknown;export function importCatalog(w:Library,catalog:unknown):Promise<Library>;
