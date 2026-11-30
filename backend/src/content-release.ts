import type { PoolClient } from 'pg'
import { readPng } from './content-assets.js'
import { type Actor, type Animal, type BlobInfo, type Level, type PublicEntry, type PublicManifest,
  assetKinds, dataHash, invalid, noRecord, playerLevel } from './content-model.js'
import { animals, categories, change, checked, levels, snapshot } from './content-store.js'

async function verifiedFiles(c:PoolClient,profiles:Animal[],entries:PublicEntry[]) {
  function owner(animal:Animal,kind:string) {
    const ids=entries.filter(e=>e.animalId===animal.animalId).map(e=>e.levelId)
    return (ids.length?'关卡 '+ids.join('、')+' 的':'')+'动物 '+animal.animalId+'/'+kind
  }
  const required=new Map<string,string>()
  for (const animal of profiles) for (const kind of assetKinds) {
    const sha=animal.assets[kind]
    if (typeof sha!=='string' || !/^[0-9a-f]{64}$/.test(sha)) throw invalid(owner(animal,kind)+' 缺少有效素材')
    if (!required.has(sha)) required.set(sha,owner(animal,kind))
  }
  const rows=(await c.query<BlobInfo>('SELECT sha256,bytes,width,height FROM asset_blobs WHERE sha256=ANY($1::text[]) ORDER BY sha256',[[...required.keys()]])).rows
  const byHash=new Map(rows.map(b=>[b.sha256,b]))
  const hashes=[...required.keys()]
  let index=0
  await Promise.all(Array.from({length:Math.min(hashes.length,8)},async()=>{
    while (index<hashes.length) {
      const sha=hashes[index++]
      const info=byHash.get(sha)
      try {
        if (!info || (await readPng(sha)).length!==info.bytes) throw Error()
      } catch {
        throw invalid('素材缺失或完整性校验失败：'+required.get(sha)+' ('+sha+')')
      }
    }
  }))
  return rows
}
export async function buildManifest(c:PoolClient,releaseId:number):Promise<PublicManifest> {
  const profiles=(await animals(c)).filter(a=>a.enabled)
  const enabledAnimals=new Set(profiles.map(a=>a.animalId))
  const entries:PublicEntry[]=[]
  for (const row of (await levels(c)).filter(e=>e.enabled)) {
    if (!enabledAnimals.has(row.animalId)) throw invalid('关卡 '+row.levelId+'：关联动物 '+row.animalId+' 已停用或不存在')
    const proof=await checked(row)
    if (row.fingerprint!==proof.fingerprint || dataHash(row.level)!==row.sha256)
      throw invalid('关卡 '+row.levelId+'：数据库版本指纹不一致，请重新导入')
    entries.push({levelId:row.levelId,animalId:row.animalId,name:row.name,version:row.version,
      sortOrder:row.sortOrder,sha256:dataHash(playerLevel(row.level))})
  }
  return {releaseId,levels:entries,animals:profiles,categories:await categories(c),assets:await verifiedFiles(c,profiles,entries)}
}
export async function publishLocked(c:PoolClient,actor:Actor,revision:number,note:string) {
  const {rows:[{id}]}=await c.query<{id:number}>("SELECT nextval(pg_get_serial_sequence('release_snapshots','id'))::int AS id")
  const manifest=await buildManifest(c,id)
  const sha256=dataHash(manifest)
  await c.query('INSERT INTO release_snapshots(id,revision,manifest,sha256,note,published_by) VALUES ($1,$2,$3,$4,$5,$6)',
    [id,revision,manifest,sha256,note,actor.id])
  await c.query(`INSERT INTO release_levels(release_id,level_id,version,sha256)
    SELECT $1,x."levelId",x.version,x.sha256 FROM jsonb_to_recordset($2::jsonb) AS x("levelId" text,version int,sha256 text)`,
    [id,JSON.stringify(manifest.levels)])
  await c.query('INSERT INTO release_assets(release_id,sha256) SELECT $1,unnest($2::text[])',[id,manifest.assets.map(a=>a.sha256)])
  if (actor.id) await c.query(`INSERT INTO publication_records(level_id,version,published_by)
    SELECT level_id,version,$2 FROM release_levels WHERE release_id=$1`,[id,actor.id])
  await c.query('UPDATE release_head SET active_id=$1 WHERE singleton',[id])
  const next=await change(c,actor,'release.publish:'+id)
  return {...next,releaseId:id,sha256}
}
export async function checkSnapshot(c:PoolClient,id:number) {
  const record=await snapshot(c,id)
  const files=await verifiedFiles(c,record.manifest.animals,record.manifest.levels)
  const frozen=(await c.query('SELECT sha256 FROM release_assets WHERE release_id=$1 ORDER BY sha256',[id])).rows.map(a=>a.sha256)
  if (dataHash(frozen)!==dataHash(files.map(f=>f.sha256))) throw invalid('历史发布素材成员不一致')
  if (dataHash(files)!==dataHash(record.manifest.assets)) throw invalid('历史素材索引校验失败')
  const rows=(await c.query(`SELECT v.level_id AS "levelId",v.animal_id AS "animalId",v.version,v.level_data AS level,v.proof,
    v.fingerprint,v.data_sha256 AS raw,r.sha256 FROM release_levels r JOIN level_versions v ON (v.level_id,v.version)=(r.level_id,r.version)
    WHERE r.release_id=$1`,[id])).rows
  const mapping=new Map(record.manifest.levels.map(e=>[e.levelId,e]))
  if (mapping.size!==rows.length) throw invalid('历史关卡索引数量不一致')
  for (const row of rows) {
    const entry=mapping.get(row.levelId)
    const g=await checked(row)
    if (!entry || entry.version!==row.version || entry.animalId!==row.animalId || row.fingerprint!==g.fingerprint ||
        row.raw!==dataHash(row.level) || row.sha256!==entry.sha256 || dataHash(playerLevel(row.level))!==entry.sha256)
      throw invalid('关卡 '+row.levelId+'：历史发布完整性校验失败')
  }
}
export async function publicLevel(c:PoolClient,id:number,levelId:string,version:number) {
  const {rows:[row]}=await c.query<{level:Level;sha256:string}>(`SELECT v.level_data AS level,r.sha256
    FROM release_levels r JOIN level_versions v ON (v.level_id,v.version)=(r.level_id,r.version)
    WHERE r.release_id=$1 AND r.level_id=$2 AND r.version=$3`,[id,levelId,version])
  if (!row) throw noRecord('关卡版本')
  const level=playerLevel(row.level)
  if (dataHash(level)!==row.sha256) throw invalid('关卡 '+levelId+'：完整性校验失败')
  return {levelId,version,level,sha256:row.sha256}
}
