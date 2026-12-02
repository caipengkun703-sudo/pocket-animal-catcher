import type {PolicyLevel} from './index.mjs';
export type {PolicyLevel as Level} from './index.mjs';
export type {Ball} from '../level-format/index.js';
export const SCHEMA_VERSION:'1.0.0';
export function validateLevel(value:unknown):{valid:boolean;errors:string[];warnings:string[]};
export function assertLevel(value:unknown):PolicyLevel;
export function loadLevel(url:string|URL):Promise<PolicyLevel>;
export function loadCatalog(url:string|URL):Promise<PolicyLevel[]>;
