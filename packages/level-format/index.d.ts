export interface Ball { id:number; c:number; n:number; bond?:number; }
export interface Level {
 schemaVersion:'1.0.0'; id:string; order:number; name:string; emoji:string;
 board:{width:number;height:number;cells:number[]}; palette:string[]; queue:Ball[][];
 rules:{ruleset:'animal-catcher-v0229';slotCapacity:5;queueColumns:4;visibleRows:3;legacyLevelIndex:number;bondMilestones:number[]};
 generation:{algorithm:'legacy-v0229';seed:number;difficulty:2};
 referenceSolution?:{path:number[];scope:'initial-queue-only'};
}
export const SCHEMA_VERSION:'1.0.0';
export function validateLevel(value:unknown):{valid:boolean;errors:string[];warnings:string[]};
export function assertLevel(value:unknown):Level;
export function loadLevel(url:string|URL):Promise<Level>;
export function loadCatalog(url:string|URL):Promise<Level[]>;
