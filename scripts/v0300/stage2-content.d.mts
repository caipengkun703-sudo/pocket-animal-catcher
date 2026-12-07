import type {Entry} from '../../packages/operations/model.mjs';
type ZooEntry=Pick<Entry,'levelId'|'animalId'|'sortOrder'|'version'|'level'|'proof'>;
interface ZooAnimal {animalId:string;name:string;displayNumber:number;order:number;target:number;width:number;height:number;sample:boolean;caption:string}
export function readZooRelease():Promise<{entry:ZooEntry;animal:ZooAnimal;assetBase:string}[]>;
export function readOfficialEntries():Promise<Entry[]>;
export function officialPlayerFiles():Promise<Map<string,Buffer>>;
export function editorCatalogBytes(summary?:boolean):Promise<Buffer>;
