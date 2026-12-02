import type { PoolClient } from 'pg'
import { audit } from './accounts.js'
import { type Actor, type Animal, type AssetMap, type AnimalProfile, type BlobInfo, type Category, type Entry,
  type LevelRow, type PublicManifest, dataHash, invalid, noRecord, profile } from './content-model.js'
import { checkForPublication, verifyLevel } from './content-gate.js'
export async function head(c:PoolClient, mode:'read'|'write'='read') {
  return (await c.query<{revision:number; activeReleaseId:number|null}>(
    'SELECT draft_revision AS revision,active_id AS "activeReleaseId" FROM release_head WHERE singleton FOR '+(mode==='write'?'UPDATE':'SHARE'))).rows[0]
}
export async function change(c:PoolClient,actor:Actor,action:string) {
  const r=await c.query('UPDATE release_head SET draft_revision=draft_revision+1 WHERE singleton RETURNING draft_revision AS revision')
  await audit(c,action,actor.id,actor.requestId)
  return r.rows[0] as {revision:number}
}
export async function levels(c:PoolClient) {
  return (await c.query<LevelRow>(`SELECT l.id AS "levelId", l.sort_order AS "sortOrder",l.enabled,l.name,l.animal_id AS "animalId",
    l.draft_version AS version,v.level_data AS level,v.proof,v.data_sha256 AS sha256,v.fingerprint,v.balls,v.pixels,
    v.analysis_summary AS "analysisSummary",v.verified_at IS NOT NULL AS verified
    FROM official_levels l LEFT JOIN level_versions v ON (v.level_id,v.version)=(l.id,l.draft_version)
    ORDER BY l.sort_order,l.id`)).rows
}
export async function animals(c:PoolClient):Promise<Animal[]> {
  return (await c.query(`SELECT a.id AS "animalId",a.category_id AS "categoryId",a.name,a.description,
    a.display_number AS "displayNumber",a.sort_order AS "sortOrder",a.enabled,COALESCE(v.version,0) AS version,
    COALESCE(v.assets,'{}'::jsonb) AS assets FROM animals a
    LEFT JOIN LATERAL (SELECT version,assets FROM animal_versions WHERE animal_id=a.id ORDER BY version DESC LIMIT 1) v ON true
    ORDER BY a.sort_order,a.display_number,a.id`)).rows
}
export async function categories(c:PoolClient):Promise<Category[]> {
  return (await c.query('SELECT id AS "categoryId",name,sort_order AS "sortOrder" FROM animal_categories ORDER BY sort_order,id')).rows
}
export async function putBlob(c:PoolClient,b:BlobInfo) {
  const existing=await c.query<BlobInfo>('SELECT sha256,bytes,width,height FROM asset_blobs WHERE sha256=$1',[b.sha256])
  if (existing.rowCount) {
    if (dataHash(existing.rows[0])!==dataHash({sha256:b.sha256,bytes:b.bytes,width:b.width,height:b.height}))
      throw invalid('素材登记信息不一致：'+b.sha256)
    return
  }
  await c.query('INSERT INTO asset_blobs(sha256,bytes,width,height) VALUES ($1,$2,$3,$4)',[b.sha256,b.bytes,b.width,b.height])
}
export async function saveAnimal(c:PoolClient,a:AnimalProfile,assets:AssetMap,version:number) {
  await c.query(`UPDATE animals SET name=$2,description=$3,enabled=$4,image_ref=$5,silhouette_ref=$6 WHERE id=$1`,
    [a.animalId,a.name,a.description,a.enabled,assets.collection,assets.silhouette])
  await c.query('INSERT INTO animal_versions(animal_id,version,profile,assets) VALUES ($1,$2,$3,$4)',
    [a.animalId,version,profile(a),assets])
}
export async function checked(e:Entry) {
  if (e.level?.id!==e.levelId) throw invalid('关卡 '+e.levelId+'：目录 levelId 必须与内部 level.id 一致')
  try {
    checkForPublication(e.level)
    return await verifyLevel(e.level,e.proof)
  }
  catch(error) {
    throw invalid('关卡 '+e.levelId+'：'+(error instanceof Error ? error.message : '关卡证明或数据非法'))
  }
}
export async function addLevelVersion(c:PoolClient,e:Entry,version:number) {
  const g=await checked(e)
  if (!(await c.query('SELECT 1 FROM animals WHERE id=$1',[e.animalId])).rowCount)
    throw invalid('关卡 '+e.levelId+'：动物 '+e.animalId+' 不存在')
  const summary=e.analysisSummary?.fingerprint===g.fingerprint?e.analysisSummary:null
  await c.query(`INSERT INTO level_versions(level_id,version,display_name,animal_id,level_data,proof,data_sha256,
    fingerprint,pixels,balls,analysis_summary,verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())`,
    [e.levelId,version,e.name,e.animalId,e.level,JSON.stringify(e.proof),dataHash(e.level),g.fingerprint,g.pixels,g.balls,summary])
  await c.query('UPDATE official_levels SET draft_version=$2,name=$3,animal_id=$4 WHERE id=$1',[e.levelId,version,e.name,e.animalId])
}
export async function snapshot(c:PoolClient,id:number) {
  const r=await c.query<{releaseId:number;sha256:string;manifest:PublicManifest}>(
    'SELECT id AS "releaseId",sha256,manifest FROM release_snapshots WHERE id=$1',[id])
  if (!r.rowCount) throw noRecord('发布版本')
  if (dataHash(r.rows[0].manifest)!==r.rows[0].sha256) throw invalid('历史发布清单摘要不匹配')
  return r.rows[0]
}
