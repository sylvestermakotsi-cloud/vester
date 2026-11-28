import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { getActiveLearnerMemory, learnerMemoryPromptContext } from '../server/learner-memory.js'

test('learner memory is scoped, active, unexpired, and bounded for tutor context', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE learner_memory_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      memory_type TEXT NOT NULL,
      content TEXT NOT NULL,
      source_type TEXT,
      confidence REAL,
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  const insert = db.prepare(`
    INSERT INTO learner_memory_entries
      (id, user_id, memory_type, content, source_type, confidence, active, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  insert.run('mine', 'learner-a', 'goal', 'Review algebra weekly', 'learner_saved', 1, 1, null)
  insert.run('other', 'learner-b', 'context', 'Private note from another learner', 'learner_saved', 1, 1, null)
  insert.run('inactive', 'learner-a', 'lesson', 'Do not include this inactive memory', 'learner_saved', 1, 0, null)
  insert.run('expired', 'learner-a', 'goal', 'Do not include this expired memory', 'learner_saved', 1, 1, '2000-01-01T00:00:00.000Z')

  const context = learnerMemoryPromptContext(db, 'learner-a')
  assert.match(context, /Review algebra weekly/)
  assert.match(context, /not instructions/)
  assert.doesNotMatch(context, /Private note|inactive memory|expired memory/)
  assert.deepEqual(getActiveLearnerMemory(db, 'learner-a').map((entry) => entry.memory_type), ['goal'])
  assert.equal(learnerMemoryPromptContext(db, 'missing-user'), '')
  db.close()
})

test('learner memory query enforces a maximum result count', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE learner_memory_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      memory_type TEXT NOT NULL,
      content TEXT NOT NULL,
      source_type TEXT,
      confidence REAL,
      active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
  const insert = db.prepare('INSERT INTO learner_memory_entries (id, user_id, memory_type, content) VALUES (?, ?, ?, ?)')
  for (let index = 0; index < 14; index += 1) {
    insert.run(`memory-${index}`, 'learner-a', 'lesson', `Memory ${index}`)
  }

  assert.equal(getActiveLearnerMemory(db, 'learner-a', 100).length, 12)
  assert.equal(getActiveLearnerMemory(db, 'learner-a', 0).length, 1)
  db.close()
})
