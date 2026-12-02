import {checkForPublication} from './content-gate.js'
import type { Pool, PoolClient } from 'pg'
import { transaction } from './db.js'
import { putPng, readPng } from './content-assets.js'
import { type Actor, type AnimalProfile, type AssetMap, type Entry, type SeedData, ContentError, denyStale, invalid, noRecord } from './content-model.js'
import { addLevelVersion, animals, categories, change, checked, head, levels, putBlob, saveAnimal } from './content-store.js'
import { buildManifest, checkSnapshot, publishLocked } from './content-release.js'

export async function seedFoundation(pool:Pool,data:SeedData,adminId:string|null=null) {
  return transaction(pool,async c=>{
    const state=await head(c,'write')
    if ((await c.query("SELECT 1 FROM content_seed_runs WHERE seed_key='expert100-v2'")).rowCount)
      return {initialized:false,releaseId:state.activeReleaseId,levels:data.entries.length,animals:data.animals.length}
    const existing=await c.query(`SELECT EXISTS(SELECT 1 FROM animals) OR EXISTS(SELECT 1 FROM official_levels)
      OR EXISTS(SELECT 1 FROM animal_categories) OR EXISTS(SELECT 1 FROM release_snapshots) AS occupied`)
    if (existing.rows[0].occupied) throw new ContentError(409,'SEED_CONFLICT','已有业务目录且缺少百关初始化回执，请先备份并核对目标数据库')
    if (data.entries.length!==100 || data.animals.length!==100 || data.categories.length!==4)
      throw invalid('初始化目录数量不符')
    const actor={id:adminId,requestId:'seed-expert100-v2'}
    for (const b of data.blobs) await putBlob(c,b)
    for (const a of data.categories) await c.query('INSERT INTO animal_categories(id,name,sort_order) VALUES($1,$2,$3)',[a.categoryId,a.name,a.sortOrder])
    for (const a of data.animals) {
      await c.query('INSERT INTO animals(id,category_id,name,display_number,sort_order) VALUES ($1,$2,$3,$4,$5)',
        [a.animalId,a.categoryId,a.name,a.displayNumber,a.sortOrder])
      await saveAnimal(c,a,a.assets,1)
    }
    for (const e of data.entries) {
      await c.query('INSERT INTO official_levels(id,animal_id,name,sort_order,enabled) VALUES ($1,$2,$3,$4,$5)',
        [e.levelId,e.animalId,e.name,e.sortOrder,e.enabled])
      await addLevelVersion(c,e,e.version)
    }
    const release=await publishLocked(c,actor,state.revision,'V0.26.2.1 可视绑定百关初始目录')
    await c.query("INSERT INTO content_seed_runs(seed_key) VALUES ('expert100-v2')")
    return {initialized:true,releaseId:release.releaseId,levels:data.entries.length,animals:data.animals.length}
  })
}
export async function workspace(pool:Pool) {
  return transaction(pool, async c=>{
    const state=await head(c)
    const released=await c.query('SELECT level_id,version FROM release_levels WHERE release_id=$1',[state.activeReleaseId])
    const active=new Map(released.rows.map(v=>[v.level_id,v.version]))
    const profiles=await animals(c)
    const images=new Map(profiles.map(a=>[a.animalId,a.assets.small]))
    const entries=(await levels(c)).map(r=>({
      levelId:r.levelId,name:r.name,animalId:r.animalId,sortOrder:r.sortOrder,enabled:r.enabled,version:r.version,
      publishedVersion:active.get(r.levelId)??null,pixels:r.pixels,balls:r.balls,score:r.analysisSummary?.score??null,
      rating:r.analysisSummary?.rating??null,verified:r.verified,
      thumbnail:images.get(r.animalId)?'/api/admin/assets/'+images.get(r.animalId):null,
      thumbnailPixels:r.level ? {width:r.level.board.width,height:r.level.board.height,cells:r.level.board.cells,palette:r.level.palette}:null
    }))
    const releases=(await c.query(`SELECT s.id AS "releaseId",s.note,s.published_at AS "publishedAt",
      COALESCE(a.username,'系统初始化') AS "publishedBy",s.sha256 FROM release_snapshots s LEFT JOIN admins a ON a.id=s.published_by ORDER BY s.id DESC`)).rows
    return {...state,categories:await categories(c),animals:profiles,levels:entries,releases}
  })
}
type Work = (c:PoolClient)=>Promise<void>
async function edit(pool:Pool,actor:Actor,revision:number,action:string,work:Work) {
  return transaction(pool,async c=>{
    if ((await head(c,'write')).revision!==revision) denyStale()
    await work(c)
    return change(c,actor,action)
  })
}
export function importEntries(pool:Pool,actor:Actor,revision:number,entries:Entry[]) {
  return edit(pool,actor,revision,'levels.import:'+entries.map(e=>e.levelId).join(','),async c=>{
    const ids=new Set<string>()
    for (const e of entries) {
      if (ids.has(e.levelId)) throw invalid('关卡 '+e.levelId+'：同一批次关卡 ID 重复')
      ids.add(e.levelId)
      try { checkForPublication(e.level) } catch (err) { throw invalid('关卡 '+e.levelId+'：'+(err as Error).message) }
      if (Buffer.byteLength(JSON.stringify(e),'utf8')>256*1024) throw invalid('关卡 '+e.levelId+'：单条导入不得超过 256 KiB')
      if (!(await c.query('SELECT 1 FROM animals WHERE id=$1',[e.animalId])).rowCount)
        throw invalid('关卡 '+e.levelId+'：动物 '+e.animalId+' 不存在')
      const {rows:[current]}=await c.query('SELECT draft_version AS version FROM official_levels WHERE id=$1',[e.levelId])
      if (e.expectedVersion!==undefined && e.expectedVersion!==(current?.version??0))
        throw new ContentError(409,'STALE_REVISION','关卡 '+e.levelId+'：目标版本已变更，请刷新后重试')
      if (!current) await c.query(`INSERT INTO official_levels(id,animal_id,name,sort_order)
        SELECT $1,$2,$3,COALESCE(max(sort_order),0)+1 FROM official_levels`,[e.levelId,e.animalId,e.name])
      await addLevelVersion(c,e,(current?.version??0)+1)
    }
  })
}
export function configureLevel(pool:Pool,actor:Actor,b:{revision:number;levelId:string;enabled?:boolean;name?:string}) {
  return edit(pool,actor,b.revision,'level.configure:'+b.levelId,async c=>{
    const row=(await levels(c)).find(r=>r.levelId===b.levelId)
    if (!row) throw noRecord('关卡')
    if (b.enabled===true && !row.enabled) await checked(row)
    if (b.name!==undefined && b.name!==row.name) await addLevelVersion(c,{...row,name:b.name},row.version+1)
    if (b.enabled!==undefined) await c.query('UPDATE official_levels SET enabled=$2 WHERE id=$1',[b.levelId,b.enabled])
  })
}
export function reorder(pool:Pool,actor:Actor,revision:number,ids:string[]) {
  return edit(pool,actor,revision,'levels.reorder',async c=>{
    const all=(await c.query('SELECT id FROM official_levels')).rows
    const unique=new Set(ids)
    if (unique.size!==ids.length || all.length!==ids.length || !all.every(r=>unique.has(r.id))) throw invalid('排序必须包含每个正式关卡，且仅出现一次')
    await c.query(`UPDATE official_levels l SET sort_order=x.num FROM unnest($1::text[]) WITH ORDINALITY AS x(id,num) WHERE l.id=x.id`,[ids])
  })
}
export function restoreLevel(pool:Pool,actor:Actor,revision:number,levelId:string,version:number) {
  return edit(pool,actor,revision,'level.restore:'+levelId+':'+version,async c=>{
    const {rows:[e]}=await c.query(`SELECT l.id AS "levelId",COALESCE(v.display_name,l.name) AS name,v.animal_id AS "animalId",
      v.level_data AS level,v.proof,v.analysis_summary AS "analysisSummary",l.draft_version AS latest FROM level_versions v
      JOIN official_levels l ON l.id=v.level_id WHERE v.level_id=$1 AND v.version=$2`,[levelId,version])
    if (!e) throw noRecord('关卡版本')
    await addLevelVersion(c,e,e.latest+1)
  })
}
export function editAnimal(pool:Pool,actor:Actor,b:{revision:number;animalId:string;name?:string;description?:string;enabled?:boolean}) {
  return edit(pool,actor,b.revision,'animal.edit:'+b.animalId,async c=>{
    const a=(await animals(c)).find(a=>a.animalId===b.animalId)
    if (!a) throw noRecord('动物')
    const next:AnimalProfile={...a,name:b.name??a.name,description:b.description??a.description,enabled:b.enabled??a.enabled}
    await saveAnimal(c,next,a.assets,a.version+1)
  })
}
export function upload(pool:Pool,actor:Actor,b:{revision:number;animalId:string;kind:'collection'|'silhouette';base64:string}) {
  return edit(pool,actor,b.revision,'animal.upload:'+b.animalId+':'+b.kind,async c=>{
    const a=(await animals(c)).find(a=>a.animalId===b.animalId)
    if (!a) throw noRecord('动物')
    const bytes=Buffer.from(b.base64,'base64')
    if (!bytes.length || bytes.length>2*1024*1024 || bytes.toString('base64')!==b.base64) throw invalid('需要 2 MiB 以内的 PNG 文件')
    let blob
    try { blob=await putPng(bytes) } catch {throw invalid('PNG 实际内容、尺寸或完整性无效')}
    await putBlob(c,blob)
    const assets:AssetMap={...a.assets,[b.kind]:blob.sha256}
    await saveAnimal(c,a,assets,a.version+1)
  })
}
export function preview(pool:Pool,revision:number) {
  return transaction(pool,async c=>{
    if ((await head(c)).revision!==revision) denyStale()
    const m=await buildManifest(c,0)
    return {revision,levels:m.levels,animals:m.animals.length,assets:m.assets.length}
  })
}
export function publish(pool:Pool,actor:Actor,revision:number,note:string) {
  return transaction(pool,async c=>{
    const s=await head(c,'write')
    if (s.revision!==revision) {
      const {rows:[prior]}=await c.query('SELECT id AS "releaseId",sha256 FROM release_snapshots WHERE id=$1 AND revision=$2 AND note=$3 AND published_by=$4',[s.activeReleaseId,revision,note,actor.id])
      if (prior && s.revision===revision+1) return {...prior,revision:s.revision}
      denyStale()
    }
    return publishLocked(c,actor,revision,note)
  })
}
export function rollback(pool:Pool,actor:Actor,revision:number,id:number) {
  return transaction(pool,async c=>{
    const s=await head(c,'write')
    if (s.revision!==revision) denyStale()
    await checkSnapshot(c,id)
    await c.query('UPDATE release_head SET active_id=$1 WHERE singleton',[id])
    const next=await change(c,actor,'release.rollback:'+id)
    return {...next,releaseId:id}
  })
}
export async function assetBytes(pool:Pool,sha:string,releaseId?:number) {
  const allowed=releaseId===undefined
    ? await pool.query('SELECT 1 FROM asset_blobs WHERE sha256=$1',[sha])
    : await pool.query('SELECT 1 FROM release_assets WHERE release_id=$1 AND sha256=$2',[releaseId,sha])
  if (!allowed.rowCount) throw noRecord('素材')
  try {return await readPng(sha)} catch {throw invalid('已登记的素材读取或校验失败')}
}
