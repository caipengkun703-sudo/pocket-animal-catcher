import type {EconomyConfig} from './config.mjs';
export interface EconomySnapshot {config:EconomyConfig;state:Record<string,unknown>;player:Record<string,unknown>;result:Record<string,unknown>}
export interface EconomyStore {read():Promise<EconomySnapshot>;readConfig():Promise<{config:EconomyConfig}>;dispatch(action:Record<string,unknown>):Promise<EconomySnapshot>;saveConfig(value:EconomyConfig,expectedRevision:number):Promise<{config:EconomyConfig}>;close():void}
export function openEconomy(options?:{indexedDB?:IDBFactory;name?:string;catalogKey?:string;otherCatalogKey?:string;now?:()=>number;legacy?:Record<string,number>|null|(()=>Record<string,number>|null)}):Promise<EconomyStore>;
