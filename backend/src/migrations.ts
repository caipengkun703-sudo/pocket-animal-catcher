import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Pool } from 'pg'
import { transaction } from './db.js'
import { digest } from './security.js'

export const migrationDir = fileURLToPath(new URL('../../database/migrations/', import.meta.url))
export async function migrationFiles(directory = migrationDir) {
  const names = (await readdir(directory)).filter(s => s.endsWith('.sql')).sort()
  if (!names.length || names.some(s => !/^\d{3}_[a-z0-9_]+\.sql$/.test(s)) || new Set(names.map(s => s.slice(0, 3))).size !== names.length) {
    throw new Error('Invalid migration file sequence')
  }
  return Promise.all(names.map(async name => {
    const sql = (await readFile(join(directory, name), 'utf8')).replace(/\r\n/g, '\n')
    return { name, sql, checksum: digest(sql) }
  }))
}

export async function migrate(pool: Pool, directory = migrationDir) {
  const files = await migrationFiles(directory)
  return transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(240001)')
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
    const applied = (await client.query('SELECT name, checksum FROM schema_migrations ORDER BY name')).rows
    if (applied.some((row, i) => row.name !== files[i]?.name || row.checksum !== files[i]?.checksum)) {
      throw new Error('Recorded migration history differs from this release')
    }
    for (const file of files.slice(applied.length)) {
      await client.query(file.sql)
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1,$2)', [file.name, file.checksum])
    }
    return { applied: files.slice(applied.length).map(file => file.name), current: files.at(-1)!.name }
  })
}

export async function databaseReady(pool: Pool, files: Awaited<ReturnType<typeof migrationFiles>>) {
  const rows = (await pool.query('SELECT name,checksum FROM schema_migrations ORDER BY name')).rows
  if (rows.length !== files.length || rows.some((row, i) => row.name !== files[i].name || row.checksum !== files[i].checksum)) throw new Error('Migrations pending')
}
