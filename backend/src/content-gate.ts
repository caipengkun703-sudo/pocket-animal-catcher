import { assertLevel } from '../../packages/visible-bonds/protocol.mjs'

// These JS modules are also used by the offline editor and its proof verifier.
const model = import(new URL('../../packages/operations/model.mjs', import.meta.url).href) as Promise<{
  verifyProof(entry: { level: unknown; proof: unknown }): Promise<boolean>
}>

import {assertPublicationBonds} from '../../packages/visible-bonds/authoring.mjs'

export function checkForPublication(value:unknown){
  assertPublicationBonds(assertLevel(value))
}

export async function verifyLevel(value: unknown, proof: unknown) {
  const level = assertLevel(value)
  const balls = level.queue.reduce((total, column) => total + column.length, 0)
  const p = proof as { path?: unknown; fingerprint?: unknown } | null
  if (!p || !Array.isArray(p.path) || !p.path.length || p.path.length > balls ||
      !p.path.every(column => Number.isInteger(column) && column >= 0 && column < 4) ||
      typeof p.fingerprint !== 'string') {
    throw Error('需要与当前关卡匹配的五槽、无道具完整列选取路径')
  }
  await (await model).verifyProof({level, proof})
  return { fingerprint: p.fingerprint, pixels: level.board.cells.filter(index => index >= 0).length, balls }
}
