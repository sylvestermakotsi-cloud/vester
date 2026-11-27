import pg from 'pg'

const { Pool } = pg

export function createPostgresAdapter(url, options = {}) {
  if (!url) throw new Error('A PostgreSQL connection URL is required.')
  const pool = new Pool({
    connectionString: url,
    max: Number(options.maxConnections || 20),
    idleTimeoutMillis: Number(options.idleTimeoutMillis || 30_000),
    connectionTimeoutMillis: Number(options.connectionTimeoutMillis || 10_000),
    ssl: options.ssl ? { rejectUnauthorized: options.rejectUnauthorized !== false } : false,
  })
  return {
    pool,
    async query(text, params = []) {
      return pool.query(text, params)
    },
    async transaction(operation) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await operation(client)
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },
    async health() {
      await pool.query('SELECT 1')
    },
    async close() {
      await pool.end()
    },
  }
}
