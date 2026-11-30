import { Pool, type PoolClient } from 'pg'

export const createPool = (connectionString: string) => new Pool({
  connectionString, max: 10, connectionTimeoutMillis: 4000, idleTimeoutMillis: 30000,
  statement_timeout: 15000, application_name: 'animal-catcher-api'
})

export async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  let discard = false
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { discard = true }
    throw error
  } finally { client.release(discard) }
}
