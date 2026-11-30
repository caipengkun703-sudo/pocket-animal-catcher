import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const usernamePattern = '^[A-Za-z0-9][A-Za-z0-9_.-]{2,63}$'
export const normalized = (username: string) => username.toLowerCase()
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const sessionToken = () => randomBytes(32).toString('hex')
export const csrf = (token: string) => createHmac('sha256', token).update('admin-v1:csrf').digest('hex')
export const validToken = (token: unknown): token is string => typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)
export function validCsrf(token: string, submitted: unknown) {
  return validToken(submitted) && timingSafeEqual(Buffer.from(csrf(token), 'hex'), Buffer.from(submitted,'hex'))
}

const prefix = 'scrypt$32768$8$3$'
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, result) => {
    if (error) reject(error)
    else resolve(result)
  })
})

export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 256) throw new Error('Password must contain 12 to 256 characters')
  const salt = randomBytes(16)
  return prefix + salt.toString('hex') + '$' + (await derive(password, salt)).toString('hex')
}

export async function verifyPassword(password: string, stored?: string) {
  const fields = stored?.split('$')
  const recognized = stored?.startsWith(prefix) && fields?.length === 6 && /^[a-f0-9]{32}$/.test(fields[4]) && validToken(fields[5])
  // An unknown or disabled account takes the same KDF path as an incorrect password.
  const key = await derive(password, recognized ? Buffer.from(fields![4], 'hex') : Buffer.alloc(16))
  return Boolean(recognized && timingSafeEqual(key, Buffer.from(fields![5], 'hex')))
}
