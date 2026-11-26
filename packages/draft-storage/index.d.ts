import type {Draft} from '../editor-model/index.js';
export const DATABASE_NAME:string;
export class DraftConflictError extends Error {}
export interface DraftStore {list():Promise<{draft:Draft;version:number}[]>;get(id:string):Promise<{draft:Draft;version:number}|null>;save(draft:Draft,expectedVersion?:number|null):Promise<number>;remove(id:string,expectedVersion:number|null):Promise<void>;close():void;}
export interface SaveState {status:'unsaved'|'saving'|'saved'|'error';error:string;savedRevision:number;version:number|null;}
export function openDraftStore(options?:{indexedDB?:IDBFactory;name?:string;timeoutMs?:number}):Promise<DraftStore>;
export interface SaveCoordinator {register(draft:Draft,version?:number|null):void;changed(draft:Draft):void;flush(id:string):Promise<void>;flushAll():Promise<void>;remove(id:string):Promise<void>;readonly hasUnsaved:boolean;state(id:string):SaveState|null;dispose():void;}
export function createSaveCoordinator(store:DraftStore,onStatus?:(id:string,state:SaveState)=>void,delay?:number):SaveCoordinator;
