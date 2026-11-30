import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { stdin, stderr } from 'node:process'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import { databaseUrl } from './config.js'
import { createPool } from './db.js'
import { provision } from './accounts.js'

async function readPassword() {
  if (process.env.ADMIN_PASSWORD) {
    const password = process.env.ADMIN_PASSWORD
    delete process.env.ADMIN_PASSWORD
    return password
  }
  if (!stdin.isTTY) throw new Error('Set ADMIN_PASSWORD or run from an interactive terminal')
  stderr.write('New password (hidden): ')
  const silent = new Writable({ write(_data, _encoding, done) { done() } })
  const prompt = createInterface({ input: stdin, output: silent, terminal: true })
  try { return await prompt.question('') }
  finally { prompt.close(); stderr.write('\n') }
}

const pool = createPool(databaseUrl(process.env))
try {
  const { values } = parseArgs({ options: { username: {type:'string'}, role: {type:'string',default:'admin'} } })
  if (!values.username || (values.role !== 'admin' && values.role !== 'viewer')) throw new Error('Use --username NAME --role admin|viewer')
  const admin = await provision(pool, values.username, await readPassword(), values.role, randomUUID())
  console.log(JSON.stringify(admin))
} catch (error) {
  const message = error instanceof Error ? error.message : ''
  console.error(['Invalid username or role','Password must contain 12 to 256 characters','Use --username NAME --role admin|viewer','Set ADMIN_PASSWORD or run from an interactive terminal'].includes(message)
    ? message : 'Administrator creation failed. Check migration status, connectivity and username uniqueness.')
  process.exitCode = 1
} finally { await pool.end() }
