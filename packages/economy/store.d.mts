import type {EconomyConfig} from './config.mjs';

export interface EconomySnapshot {
  config:EconomyConfig;
  state:Record<string,unknown>;
  player:Record<string,unknown>;
  result:Record<string,unknown>;
}
export interface PlaytestProfile {
  revision:number;
  unlimitedEnergy:boolean;
  simulatedAds:boolean;
  tutorial:boolean;
  anyLevel:boolean;
}
export interface EconomyStore {
  read():Promise<EconomySnapshot>;
  readConfig():Promise<{config:EconomyConfig}>;
  dispatch(action:Record<string,unknown>):Promise<EconomySnapshot>;
  saveConfig(value:EconomyConfig,expectedRevision:number):Promise<{config:EconomyConfig}>;
  playtest?:{
    readProfile():Promise<PlaytestProfile>;
    saveProfile(profile:PlaytestProfile):Promise<PlaytestProfile>;
    resetPlayer():Promise<void>;
    backup():Promise<Record<string,unknown>>;
  };
  close():void;
}
export function openEconomy(options?:{
  indexedDB?:IDBFactory;
  name?:string;
  catalogKey?:string;
  otherCatalogKey?:string;
  now?:()=>number;
  legacy?:Record<string,number>|null|(()=>Record<string,number>|null);
  onCommit?:(action:Record<string,unknown>,previous:EconomySnapshot['state']|undefined,result:EconomySnapshot)=>void;
}):Promise<EconomyStore>;
