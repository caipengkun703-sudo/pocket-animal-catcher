import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createPool } from './db.js'
import { databaseUrl } from './config.js'
import { putPng } from './content-assets.js'
import { seedFoundation } from './content-service.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const kinds = ['small','medium','large','collection','silhouette'] as const
type Kind = typeof kinds[number]
type Art = { animalId: string; name: string; categoryId: string; displayNumber: number; files: Record<Kind,string> }
const json = async (name: string) => JSON.parse(await readFile(resolve(root,name),'utf8'))

async function main() {
  const base = await json('public/expert100-v2/release.json')
  if (base.integrity?.digest !== '3ddee4494e3be4b6af2133163e0d5690c26eec7ae8a18c9766f9cfd796c78233') throw Error('基础包与指定 V2 基线不同')
  const {readArchivedPackage} = await import(new URL('../../packages/operations/model.mjs', import.meta.url).href)
  const payload = await readArchivedPackage(base)
  const {readDiagonalEntries,releaseDigest} = await import(new URL('../../scripts/diagonal-bonds/release-entries.mjs', import.meta.url).href)
  payload.entries = await readDiagonalEntries()
  const library = await json('assets/animal-library/manifest.json')
  const source = new Map<string,Art>(library.animals.map((row:Art) => [row.animalId,row]))
  if (source.size !== 100 || library.animals.length !== 100 || payload.entries.length !== 100 ||
      payload.animals.length !== 100 || payload.categories.length !== 4) throw Error('百关基线清单数量错误')
  const pool = createPool(databaseUrl(process.env))
  try {
    const blobs = new Map<string,Awaited<ReturnType<typeof putPng>>>()
    const animals = []
    for (const animal of payload.animals) {
      const art = source.get(animal.animalId)
      if (!art || art.categoryId !== animal.categoryId || art.displayNumber !== animal.displayNumber || art.name !== animal.name)
        throw Error('动物素材映射不匹配：'+animal.animalId)
      const assets = {} as Record<Kind,string>
      for (const kind of kinds) {
        const file = art.files[kind]
        if (!/^[a-z0-9-]+$/.test(art.categoryId) || !/^[a-z0-9-]+$/.test(art.animalId) ||
            file !== [art.categoryId,art.animalId,kind+'.png'].join('/')) throw Error('非法素材映射：'+file)
        const blob = await putPng(await readFile(resolve(root,'assets/animal-library',file)))
        const embedded = kind==='collection' ? animal.image : kind==='silhouette' ? animal.silhouette?.assetId : null
        if (embedded && payload.assets[embedded]?.sha256 !== blob.sha256) throw Error('图鉴素材摘要不匹配：'+file)
        assets[kind]=blob.sha256
        blobs.set(blob.sha256,blob)
      }
      animals.push({...animal,assets})
    }
    const result = await seedFoundation(pool,{categories:payload.categories,animals,entries:payload.entries,blobs:[...blobs.values()]},null)
    console.log(JSON.stringify({...result,baselineSHA256:base.integrity.digest,sourceSHA256:releaseDigest(payload.entries),sourceImages:animals.length*kinds.length,uniqueBlobs:blobs.size}))
  } finally { await pool.end() }
}
main().catch(error => { console.error('初始化失败：'+error.message);process.exitCode=1 })
