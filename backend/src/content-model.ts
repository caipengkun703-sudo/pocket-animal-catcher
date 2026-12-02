import { createHash } from 'node:crypto'
import type { Level } from '../../packages/visible-bonds/protocol.mjs'

export type { Level }
export const assetKinds = ['small','medium','large','collection','silhouette'] as const
export type AssetMap = Record<typeof assetKinds[number], string>
export interface BlobInfo {sha256:string; bytes:number; width:number; height:number}
export interface Category {categoryId:string; name:string; sortOrder:number}
export interface AnimalProfile {
  animalId:string; categoryId:string; name:string; displayNumber:number
  description:string; enabled:boolean; sortOrder:number
}
export interface Animal extends AnimalProfile {version:number; assets:AssetMap}
export interface Entry {
  levelId:string; name:string; animalId:string; level:Level; proof:unknown
  analysisSummary?:{score?:number|null; rating?:string|null; fingerprint?:string}|null
  expectedVersion?:number
}
export interface LevelRow extends Entry {
  version:number; sortOrder:number; enabled:boolean; sha256:string; fingerprint:string|null
  pixels:number|null; balls:number|null; verified:boolean
}
export interface PublicEntry {levelId:string; version:number; animalId:string; name:string; sortOrder:number; sha256:string}
export interface PublicManifest {
  releaseId:number; levels:PublicEntry[]; animals:Animal[]; categories:Category[]; assets:BlobInfo[]
}
export interface Actor {id:string|null; requestId:string}
export interface SeedData {
  entries:Array<Entry & {version:number;sortOrder:number;enabled:boolean}>
  categories:Category[]
  animals:Array<AnimalProfile & {assets:AssetMap}>
  blobs:BlobInfo[]
}
export class ContentError extends Error {
  constructor(readonly statusCode:number, readonly code:string, message:string) { super(message) }
}
export const noRecord = (what:string) => new ContentError(404,'CONTENT_NOT_FOUND',what+'不存在或未发布')
export const invalid = (message:string) => new ContentError(422,'CONTENT_INVALID',message)
export function denyStale() { throw new ContentError(409,'STALE_REVISION','工作区已变更，请刷新后重试') }
export function canonical(value:unknown):string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string,unknown>
    return '{' + Object.keys(record).sort().map(k=>JSON.stringify(k)+':'+canonical(record[k])).join(',') + '}'
  }
  return JSON.stringify(value)
}
export const dataHash = (value:unknown) => createHash('sha256').update(canonical(value)).digest('hex')

// Only fields used by the public protocol can cross the publication boundary.
// In particular, optional referenceSolution and arbitrary nested metadata stay private.
export function playerLevel(l:Level):Level {
  const {schemaVersion,id,order,name,emoji,palette,board,rules,generation,queue}=l
  const {ruleset,slotCapacity,queueColumns,visibleRows,legacyLevelIndex,bondMilestones,bondPolicy}=rules
  const {algorithm,seed,difficulty}=generation
  return {schemaVersion,id,order,name,emoji,palette,
    board:{width:board.width,height:board.height,cells:board.cells},
    rules:{ruleset,slotCapacity,queueColumns,visibleRows,legacyLevelIndex,bondMilestones,
      ...(bondPolicy===undefined?{}:{bondPolicy})},
    generation:{algorithm,seed,difficulty},
    queue:queue.map(column=>column.map(({id,c,n,bond})=>bond===undefined?{id,c,n}:{id,c,n,bond}))}
}
export function profile(a:AnimalProfile):AnimalProfile {
  const {animalId,name,categoryId,sortOrder,displayNumber,description,enabled}=a
  return {animalId,name,categoryId,sortOrder,displayNumber,description,enabled}
}
