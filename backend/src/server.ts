import { settings } from './config.js'
import { createPool } from './db.js'
import { createApp } from './app.js'

const config = settings(process.env)
const pool = createPool(config.databaseUrl)
const app = await createApp(config,pool)
pool.on('error',() => app.log.error('idle database connection interrupted'))

// Cleanup is independent of request success and handles expired, high-cardinality login keys.
const cleanup = setInterval(async () => {
  try {
    await pool.query('DELETE FROM admin_sessions WHERE expires_at <= now()')
    await pool.query("DELETE FROM admin_login_limits WHERE window_start < now()-$1*interval '1 minute'",[config.loginWindowMinutes * 2])
  } catch { app.log.warn('database cleanup postponed') }
}, 60*60*1000)
cleanup.unref()
app.addHook('onClose', async () => { clearInterval(cleanup); await pool.end() })
const close = () => { app.close().catch(() => { process.exitCode = 1 }) }
process.once('SIGTERM',close)
process.once('SIGINT',close)
try { await app.listen({host:config.host,port:config.port}) }
catch {
  app.log.error('API startup failed. Check HOST and PORT.')
  await app.close()
  process.exitCode = 1
}
