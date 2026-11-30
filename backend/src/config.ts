export interface Settings {
  databaseUrl: string
  host: string
  port: number
  origins: string[]
  secureCookie: boolean
  sessionHours: number
  rateMax: number
  loginMax: number
  loginWindowMinutes: number
  logLevel: string
}

function integer(raw: string | undefined, fallback: number, max: number, name: string) {
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`Invalid ${name}`)
  }
  return value
}

export function databaseUrl(env: NodeJS.ProcessEnv) {
  try {
    const url = new URL(env.DATABASE_URL ?? '')
    if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) throw Error()
    return url.href
  } catch {
    throw new Error('Set DATABASE_URL to a PostgreSQL URL including a database name')
  }
}

export function settings(env: NodeJS.ProcessEnv): Settings {
  const production = env.NODE_ENV === 'production'
  if (env.NODE_ENV && !['development','test','production'].includes(env.NODE_ENV)) throw new Error('Invalid NODE_ENV')
  const cookie = env.COOKIE_SECURE ?? String(production)
  if (!['true', 'false'].includes(cookie) || (production && cookie !== 'true')) throw new Error('Invalid COOKIE_SECURE')
  const origins = (env.CORS_ORIGINS ?? (production ? '' : 'http://127.0.0.1:5174')).split(',').map(s => s.trim())
  if (!origins.length || origins.some(s => {
    try {
      const url = new URL(s)
      return url.origin !== s || !['http:', 'https:'].includes(url.protocol) || (production && url.protocol !== 'https:')
    } catch { return true }
  })) throw new Error('CORS_ORIGINS must list exact browser origins (HTTPS in production)')
  const logLevel = env.LOG_LEVEL ?? 'info'
  if (!['fatal','error','warn','info','debug','trace','silent'].includes(logLevel)) throw new Error('Invalid LOG_LEVEL')
  return {
    databaseUrl: databaseUrl(env), host: env.HOST || '127.0.0.1',
    port: integer(env.PORT, 4100, 65535, 'PORT'), origins: [...new Set(origins)],
    secureCookie: cookie === 'true', sessionHours: integer(env.SESSION_HOURS, 8, 168, 'SESSION_HOURS'),
    rateMax: integer(env.RATE_MAX, 240, 10000, 'RATE_MAX'),
    loginMax: integer(env.LOGIN_MAX, 5, 100, 'LOGIN_MAX'),
    loginWindowMinutes: integer(env.LOGIN_WINDOW_MINUTES, 15, 1440, 'LOGIN_WINDOW_MINUTES'), logLevel
  }
}
