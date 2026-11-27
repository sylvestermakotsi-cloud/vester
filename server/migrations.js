import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function applyMigrations(db, migrationsPath) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)

  const files = (await readdir(migrationsPath))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()

  for (const file of files) {
    const version = file.slice(0, file.indexOf('_'))
    const applied = db.prepare('SELECT version FROM schema_migrations WHERE version = ?').get(version)
    if (applied) continue

    const sql = await readFile(join(migrationsPath, file), 'utf8')
    db.exec('BEGIN')
    try {
      db.exec(sql)
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(version)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw new Error(`Migration ${file} failed: ${error.message}`, { cause: error })
    }
  }
}
