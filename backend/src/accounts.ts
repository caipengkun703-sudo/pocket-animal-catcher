import type { Pool, PoolClient } from 'pg'
import { transaction } from './db.js'
import { csrf, digest, hashPassword, normalized, sessionToken, usernamePattern, validToken, verifyPassword } from './security.js'
import type { Settings } from './config.js'

export type Role = 'admin' | 'viewer'
export type Admin = { id: string, username: string, role: Role }
export async function audit(client: Pick<PoolClient, 'query'>, action: string, adminId: string | null, requestId: string) {
  await client.query('INSERT INTO admin_audit_logs (action, admin_id, request_id) VALUES ($1,$2,$3)', [action, adminId, requestId])
}

export async function provision(pool: Pool, username: string, password: string, role: Role, requestId: string) {
  if (!new RegExp(usernamePattern).test(username) || !['admin', 'viewer'].includes(role)) throw new Error('Invalid username or role')
  const hashed = await hashPassword(password)
  return transaction(pool, async client => {
    const { rows } = await client.query<Admin>(
      'INSERT INTO admins(username,password_hash,role) VALUES ($1,$2,$3) RETURNING id, username, role',
      [normalized(username), hashed, role]
    )
    await audit(client, 'admin.provisioned', rows[0].id, requestId)
    return rows[0]
  })
}

async function bucket(client: PoolClient, key: string, minutes: number) {
  // Reserve both buckets in the same order, and keep them locked until the result is committed.
  const { rows } = await client.query(`
    INSERT INTO admin_login_limits (key_hash, attempts, window_start) VALUES ($1, 0, now())
    ON CONFLICT (key_hash) DO UPDATE SET
      attempts=CASE WHEN admin_login_limits.window_start <= now()-$2*interval '1 minute' THEN 0 ELSE admin_login_limits.attempts END,
      window_start=CASE WHEN admin_login_limits.window_start <= now()-$2*interval '1 minute' THEN now() ELSE admin_login_limits.window_start END
    RETURNING attempts, GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_start + $2*interval '1 minute' - now())))::int AS retry
  `, [key, minutes])
  return rows[0] as { attempts: number, retry: number }
}

type LoginOutcome = { status: 'limited', retry: number } | { status: 'invalid' } | {status:'ok', token:string, admin:Admin, csrfToken:string}
export async function authenticate(pool: Pool, config: Settings, username: string, password: string, ip: string, requestId: string, previous?: string): Promise<LoginOutcome> {
  const name = normalized(username)
  const ipKey = digest('ip:' + ip)
  const nameKey = digest('name:' + name)
  return transaction<LoginOutcome>(pool, async client => {
    const ipLimit = await bucket(client, ipKey, config.loginWindowMinutes)
    const accountLimit = await bucket(client, nameKey, config.loginWindowMinutes)
    const exhausted = ipLimit.attempts >= config.loginMax * 5 ? ipLimit : accountLimit.attempts >= config.loginMax ? accountLimit : null
    if (exhausted) {
      await audit(client, 'auth.limited', null, requestId)
      return { status: 'limited', retry: exhausted.retry }
    }
    const { rows } = await client.query('SELECT id, username, password_hash, role, enabled FROM admins WHERE username=$1', [name])
    const row = rows[0]
    if (!await verifyPassword(password, row?.enabled ? row.password_hash : undefined)) {
      await client.query('UPDATE admin_login_limits SET attempts=attempts+1 WHERE key_hash=ANY($1::text[])', [[ipKey,nameKey]])
      await audit(client, 'auth.denied', null, requestId)
      return { status: 'invalid' }
    }
    const token = sessionToken()
    await client.query('DELETE FROM admin_login_limits WHERE key_hash=$1', [nameKey])
    if (validToken(previous)) await client.query('DELETE FROM admin_sessions WHERE token_hash=$1', [digest(previous)])
    await client.query("INSERT INTO admin_sessions (token_hash,admin_id,expires_at) VALUES ($1,$2,now()+$3*interval '1 hour')", [digest(token), row.id, config.sessionHours])
    await audit(client, 'auth.login', row.id, requestId)
    return { status: 'ok', token, csrfToken: csrf(token), admin: { id: row.id, username: row.username, role: row.role } }
  })
}

export async function currentAdmin(pool: Pool, token: unknown) {
  if (!validToken(token)) return null
  const { rows } = await pool.query<Admin>(`SELECT a.id, a.username, a.role FROM admins a JOIN admin_sessions s ON a.id=s.admin_id
    WHERE s.token_hash=$1 AND s.expires_at > now() AND a.enabled`, [digest(token)])
  return rows[0] ?? null
}

export async function revoke(pool: Pool, token: string, requestId: string) {
  return transaction(pool, async client => {
    const { rows } = await client.query('DELETE FROM admin_sessions WHERE token_hash=$1 RETURNING admin_id', [digest(token)])
    if (!rows.length) return false
    await audit(client, 'auth.logout', rows[0].admin_id, requestId)
    return true
  })
}

export async function listAudit(pool: Pool, adminId: string, requestId: string) {
  return transaction(pool, async client => {
    await audit(client, 'audit.viewed', adminId, requestId)
    return (await client.query(`SELECT id::text,admin_id AS "adminId",action,request_id AS "requestId",created_at AS "createdAt"
      FROM admin_audit_logs ORDER BY admin_audit_logs.id DESC LIMIT 50`)).rows
  })
}
