import { createPool } from './db.js'
import { databaseUrl } from './config.js'
import { migrate } from './migrations.js'

const pool = createPool(databaseUrl(process.env))
try {
  console.log(JSON.stringify(await migrate(pool)))
} catch (error) {
  console.error(error instanceof Error && error.message.startsWith('Recorded migration') ? error.message : 'Migration failed. Check database availability, schema and migration files.')
  process.exitCode = 1
} finally { await pool.end() }
