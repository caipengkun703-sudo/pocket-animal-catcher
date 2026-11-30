import { request, type Session } from './api';

export interface Pixels { width:number; height:number; cells:number[]; palette:string[] }
export type AssetKind = 'small'|'medium'|'large'|'collection'|'silhouette';
export type AssetIndex = Record<AssetKind,string>;
export interface Animal {
  animalId:string; displayNumber:number; name:string; categoryId:string; description:string;
  sortOrder:number; enabled:boolean; version:number; assets:AssetIndex;
}
export interface LevelRow {
  levelId:string; name:string; animalId:string; sortOrder:number; enabled:boolean;
  version:number; publishedVersion:number|null; pixels:number; balls:number; score:number|null;
  rating:string|null; verified:boolean; thumbnailPixels:Pixels;
}
export interface LevelData {
  id:string; name:string; board:{width:number;height:number;cells:number[]}; palette:string[];
  queue:{id:number;c:number;n:number;bond?:number}[][]; rules:Record<string,unknown>; generation:Record<string,unknown>;
  [key:string]:unknown;
}
export interface LevelVersion {
  version:number; name:string; animalId:string; fingerprint:string; createdAt:string;
  level:LevelData; proof:Record<string,unknown>; analysisSummary:Record<string,unknown>|null;
}
export interface AnimalVersion { version:number; profile:{name:string;description:string;enabled:boolean}; assets:AssetIndex; createdAt:string }
export interface Release { releaseId:number; note:string; publishedAt:string; publishedBy:string; sha256:string }
export interface Catalog {
  revision:number; activeReleaseId:number|null; categories:{categoryId:string;name:string;sortOrder:number}[];
  animals:Animal[]; levels:LevelRow[]; releases:Release[];
}
export interface Manifest {
  releaseId:number; levels:{levelId:string;version:number;animalId:string;sortOrder:number;name:string;sha256:string}[];
  animals:Animal[]; categories:Catalog['categories']; assets:{sha256:string;bytes:number;width:number;height:number}[];
}
export interface Preview { revision:number; levels:{levelId:string;version:number}[]; animals:number; assets:number }
export type Save = <T=unknown>(path:string, body:Record<string,unknown>, revision:number)=>Promise<T>;
export function post<T>(path:string,body:Record<string,unknown>,session:Session):Promise<T> {
  return request<T>('admin/'+path,{
    method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},
    body:JSON.stringify(body),signal:AbortSignal.timeout(120000)
  });
}
export function stateLabel(row:LevelRow) {
  if (row.publishedVersion == null) return row.enabled ? '待发布' : '未上架';
  if (!row.enabled) return '待停用';
  return row.version===row.publishedVersion ? '已发布' : '待更新';
}
export function sortedLevels(catalog:Catalog) {
  return [...catalog.levels].sort((a,b)=>a.sortOrder-b.sortOrder || a.levelId.localeCompare(b.levelId));
}
export const assetUrl=(sha:string)=>'/api/admin/assets/'+encodeURIComponent(sha);
export const localDate=(iso:string)=>new Date(iso).toLocaleString('zh-CN',{hour12:false});
export const errorText=(e:unknown)=>e instanceof Error?e.message:'请求失败，请重试。';
export function downloadJson(data:unknown, filename:string) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export const versionPixels=(v:LevelVersion):Pixels=>({...v.level.board,palette:v.level.palette});
export const assetNames:Record<AssetKind,string>={small:'S 原生',medium:'M 原生',large:'L 原生',collection:'图鉴图片',silhouette:'剪影'};
