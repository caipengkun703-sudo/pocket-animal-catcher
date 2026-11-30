interface Pointer { releaseId: number; sha256: string }
interface LevelRow { levelId: string; version: number; sha256: string }
interface AssetRow { sha256: string }
interface Source {
  manifest(pin: Pointer): Promise<Pointer & {manifest: unknown}>;
  board(pin: Pointer, row: LevelRow): Promise<LevelRow & {level: unknown}>;
  image(pin: Pointer, row: AssetRow): Promise<ArrayBuffer>;
}
export function contentFiles(pin: Pointer, source: Source, onProgress?: (done: number, total: number) => void): Promise<Map<string, Uint8Array>>;
