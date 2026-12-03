#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { applyMigrations } from '../server/migrations.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const migrationsPath = join(root, 'server', 'migrations')
const quoteIdentifier = (value) => `"${String(value).replaceAll('"', '""')}"`

function assertHealthy(database, label) {
  const integrity = database.prepare('PRAGMA integrity_check').all()
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
    throw new Error(`${label} failed SQLite integrity_check`)
  }
  if (database.prepare('PRAGMA foreign_key_check').all().length !== 0) {
    throw new Error(`${label} failed SQLite foreign_key_check`)
  }
}

function contentDigest(database) {
  const tables = database.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
      AND sql IS NOT NULL
      AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'
    ORDER BY name
  `).all()

  return tables.map(({ name }) => {
    const table = quoteIdentifier(name)
    const columns = database.prepare(`PRAGMA table_info(${table})`).all()
    const primaryKey = columns.filter((column) => column.pk).sort((a, b) => a.pk - b.pk)
    const order = primaryKey.length ? primaryKey : columns
    const orderBy = order.length
      ? ` ORDER BY ${order.map((column) => quoteIdentifier(column.name)).join(', ')}`
      : ''
    const rows = database.prepare(`SELECT * FROM ${table}${orderBy}`).all()
    const hash = createHash('sha256')
    for (const row of rows) hash.update(JSON.stringify(row)).update('\n')
    return { name, rows: rows.length, sha256: hash.digest('hex') }
  })
}

function seedLegacySchema(database) {
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      university TEXT NOT NULL DEFAULT '',
      programme TEXT NOT NULL DEFAULT '',
      year_of_study TEXT NOT NULL DEFAULT '',
      tutor_name TEXT NOT NULL DEFAULT 'Alex',
      personality TEXT NOT NULL DEFAULT 'Encouraging',
      teaching_mode TEXT NOT NULL DEFAULT 'University lecturer',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT,
      title TEXT NOT NULL,
      task_type TEXT NOT NULL DEFAULT 'Study session',
      due_date TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO users (id, email, password_hash)
    VALUES ('drill-owner', 'drill-owner@example.test', 'isolated-test-hash');
    INSERT INTO tasks (id, user_id, title)
    VALUES ('drill-task', 'drill-owner', 'Reliability drill sentinel');
  `)
}

export async function runReliabilityDrills() {
  const directory = await mkdtemp(join(tmpdir(), 'ai-tutor-reliability-'))
  const sourcePath = join(directory, 'source.sqlite')
  const backupPath = join(directory, 'backup.sqlite')
  const restoredPath = join(directory, 'restored.sqlite')
  let source
  let restored

  try {
    source = new DatabaseSync(sourcePath)
    seedLegacySchema(source)
    await applyMigrations(source, migrationsPath)
    const appliedVersions = source.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
      .map(({ version }) => version)
    const firstMigrationCount = appliedVersions.length
    await applyMigrations(source, migrationsPath)
    const reapplyCount = source.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count
    if (firstMigrationCount === 0 || reapplyCount !== firstMigrationCount) {
      throw new Error('Migration rehearsal was not idempotent')
    }

    const preservedTask = source.prepare('SELECT title FROM tasks WHERE id = ?').get('drill-task')
    if (preservedTask?.title !== 'Reliability drill sentinel') {
      throw new Error('Migration rehearsal did not preserve the legacy task')
    }
    assertHealthy(source, 'Migrated database')
    const sourceDigest = contentDigest(source)
    source.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`)
    source.close()
    source = undefined

    restored = new DatabaseSync(backupPath)
    assertHealthy(restored, 'Backup database')
    const backupDigest = contentDigest(restored)
    restored.close()
    restored = undefined

    await copyFile(backupPath, restoredPath)
    restored = new DatabaseSync(restoredPath)
    assertHealthy(restored, 'Restored database')
    const restoredDigest = contentDigest(restored)
    if (JSON.stringify(sourceDigest) !== JSON.stringify(backupDigest)
      || JSON.stringify(sourceDigest) !== JSON.stringify(restoredDigest)) {
      throw new Error('Backup/restore content verification failed')
    }

    return {
      status: 'passed',
      isolated: true,
      migrationsApplied: firstMigrationCount,
      migrationReapplyStable: true,
      backupRestoreVerified: true,
      integrityChecks: ['migrated', 'backup', 'restored'],
      foreignKeyChecks: ['migrated', 'backup', 'restored'],
    }
  } finally {
    if (source) source.close()
    if (restored) restored.close()
    await rm(directory, { recursive: true, force: true })
  }
}

const invokedPath = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href
if (invokedPath === import.meta.url) {
  try {
    console.log(JSON.stringify(await runReliabilityDrills(), null, 2))
  } catch (error) {
    console.error(`Reliability drills failed: ${error.message}`)
    process.exitCode = 1
  }
}
