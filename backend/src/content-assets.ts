import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, link, unlink, writeFile, lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export interface AssetStore {
  put(bytes: Buffer): Promise<{ sha256: string; bytes: number; width: number; height: number }>
  read(sha256: string): Promise<Buffer>
}
const png = import(new URL('./png/native-png.js', import.meta.url).href) as Promise<{
  decodeNativePng(bytes: Uint8Array, limit: number): Promise<{ width: number; height: number }>
}>
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const maxBytes = 2 * 1024 * 1024

export class FileAssetStore implements AssetStore {
  constructor(readonly directory: string) {}
  private filename(key: string) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw Error('素材摘要格式无效')
    return join(this.directory, key + '.png')
  }
  async read(key: string) {
    const path = this.filename(key)
    const stat = await lstat(path)
    if (!stat.isFile() || stat.size > maxBytes) throw Error('素材文件无效')
    const bytes = await readFile(path)
    if (hash(bytes) !== key) throw Error('素材内容与 SHA-256 不符')
    return bytes
  }
  async put(bytes: Buffer) {
    if (!bytes.length || bytes.length > maxBytes) throw Error('PNG 必须大于零且不超过 2 MiB')
    const {width, height} = await (await png).decodeNativePng(bytes, 1536 * 1536)
    if (width > 1536 || height > 1536) throw Error('素材宽高上限为 1536 像素')
    const sha256 = hash(bytes)
    await mkdir(this.directory, {recursive:true})
    const temp = join(this.directory, '.incoming-' + randomUUID())
    await writeFile(temp, bytes, {flag:'wx',mode:0o600})
    try {
      try { await link(temp, this.filename(sha256)) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        await this.read(sha256)
      }
    } finally { await unlink(temp) }
    return {sha256, bytes:bytes.length, width, height}
  }
}

function store() { return new FileAssetStore(resolve(process.env.ASSET_DIR || './var/assets')) }
export const readPng = (key: string) => store().read(key)
export const putPng = (bytes: Buffer) => store().put(bytes)
