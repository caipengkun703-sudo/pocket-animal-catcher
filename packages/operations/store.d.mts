import type {Library,Player} from './model.mjs';
export const DATABASE:string;
export interface OperationsStore {close():void;readWorkspace():Promise<Library>;readPublished():Promise<Library>;readPlayer():Promise<Player>;saveWorkspace(value:Library,expectedRevision:number):Promise<Library>;publish(expectedRevision:number):Promise<Library>;recordResult(session:{levelId:string;version:number;animalId:string},result:{result:string;scope?:string;usedTools?:boolean}):Promise<{player:Player;newAnimal:boolean;recorded:boolean;animalId?:string}>;importPlayer(p:Player):Promise<Player>}
export function openOperations(options?:{indexedDB?:IDBFactory;name?:string;catalogKey?:string}):Promise<OperationsStore>;
