import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import pg from 'pg'

const { Pool } = pg
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envFile = process.env.TUTOR_ENV_FILE || join(root, '.env')
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([\w]+)\s*=(.*)$/)
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2').trim()
    }
  }
}

const sqlitePath = resolve(root, process.env.DATABASE_PATH || './data/tutor.sqlite')
const postgresUrl = process.env.POSTGRES_URL
const verifyOnly = process.argv.includes('--verify')
const rehearseOnly = process.argv.includes('--rehearse')

if (!postgresUrl) {
  console.error('POSTGRES_URL is required.')
  process.exit(1)
}

const source = new DatabaseSync(sqlitePath, { readOnly: true })
const pool = new Pool({
  connectionString: postgresUrl,
  ssl: process.env.POSTGRES_SSL === 'require' ? { rejectUnauthorized: true } : false,
  max: 5,
})

const quote = (value) => `"${String(value).replaceAll('"', '""')}"`
const pgType = (declaredType, notNull) => {
  const type = String(declaredType || '').toUpperCase()
  if (/INT/.test(type)) return 'BIGINT'
  if (/REAL|FLOA|DOUB/.test(type)) return 'DOUBLE PRECISION'
  if (/CHAR|CLOB|TEXT|JSON/.test(type)) return 'TEXT'
  if (/BLOB/.test(type)) return 'BYTEA'
  if (/NUMERIC|DECIMAL/.test(type)) return 'NUMERIC'
  return 'TEXT'
}

const tables = source.prepare(`
  SELECT name, sql
  FROM sqlite_master
  WHERE type = 'table'
    AND name NOT LIKE 'sqlite_%'
    AND COALESCE(sql, '') NOT LIKE 'CREATE VIRTUAL TABLE%'
    AND name NOT LIKE '%_fts%'
    AND name NOT LIKE '%_fts_data'
    AND name NOT LIKE '%_fts_idx'
    AND name NOT LIKE '%_fts_docsize'
    AND name NOT LIKE '%_fts_config'
    AND name NOT LIKE '%_fts_content'
    AND name NOT LIKE '%_fts_segments'
    AND name NOT LIKE '%_fts_segdir'
    AND name NOT LIKE '%_fts_stat'
  ORDER BY name
`).all()

const compare = async (tableName) => {
  const sourceCount = source.prepare(`SELECT COUNT(*) AS count FROM ${quote(tableName)}`).get().count
  const target = await pool.query(`SELECT COUNT(*) AS count FROM ${quote(tableName)}`)
  return { tableName, sourceCount, targetCount: Number(target.rows[0].count) }
}

try {
  await pool.query('SELECT 1')
  if (verifyOnly) {
    const report = []
    for (const table of tables) {
      try {
        report.push(await compare(table.name))
      } catch (error) {
        report.push({ tableName: table.name, error: error.message })
      }
    }
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.every((row) => !row.error && row.sourceCount === row.targetCount) ? 0 : 1
  } else {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      for (const table of tables) {
        const columns = source.prepare(`PRAGMA table_info(${quote(table.name)})`).all()
        if (!columns.length) continue
        const primaryKeys = columns.filter((column) => column.pk).sort((a, b) => a.pk - b.pk)
        const definitions = columns.map((column) =>
          `${quote(column.name)} ${pgType(column.type, column.notnull)}${column.notnull ? ' NOT NULL' : ''}`
        )
        if (primaryKeys.length === 1) {
          definitions.push(`PRIMARY KEY (${quote(primaryKeys[0].name)})`)
        } else if (primaryKeys.length > 1) {
          definitions.push(`PRIMARY KEY (${primaryKeys.map((column) => quote(column.name)).join(', ')})`)
        }
        await client.query(`CREATE TABLE IF NOT EXISTS ${quote(table.name)} (${definitions.join(', ')})`)
      }

      if (!rehearseOnly) {
        for (const table of tables) {
          const columns = source.prepare(`PRAGMA table_info(${quote(table.name)})`).all()
          if (!columns.length) continue
          const rows = source.prepare(`SELECT * FROM ${quote(table.name)}`).all()
          if (!rows.length) continue
          const names = columns.map((column) => quote(column.name)).join(', ')
          for (let index = 0; index < rows.length; index += 500) {
            const batch = rows.slice(index, index + 500)
            const values = []
            const parameters = []
            batch.forEach((row) => {
              const placeholders = columns.map((column) => {
                parameters.push(row[column.name])
                return `$${parameters.length}`
              })
              values.push(`(${placeholders.join(', ')})`)
            })
            await client.query(
              `INSERT INTO ${quote(table.name)} (${names}) VALUES ${values.join(', ')} ON CONFLICT DO NOTHING`,
              parameters,
            )
          }
        }
      }
      await client.query('COMMIT')
      console.log(JSON.stringify({
        mode: rehearseOnly ? 'rehearse' : 'migration',
        source: sqlitePath,
        tablesCreated: tables.length,
        rowsCopied: rehearseOnly ? 0 : 'preserved with ON CONFLICT DO NOTHING',
      }, null, 2))
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
} finally {
  source.close()
  await pool.end()
}
