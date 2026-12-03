import test from 'node:test'
import assert from 'node:assert/strict'
import { runReliabilityDrills } from '../scripts/reliability-drills.js'

test('runs isolated migration and backup/restore reliability drills', async () => {
  const report = await runReliabilityDrills()

  assert.equal(report.status, 'passed')
  assert.equal(report.isolated, true)
  assert.ok(report.migrationsApplied > 0)
  assert.equal(report.migrationReapplyStable, true)
  assert.equal(report.backupRestoreVerified, true)
  assert.deepEqual(report.integrityChecks, ['migrated', 'backup', 'restored'])
  assert.deepEqual(report.foreignKeyChecks, ['migrated', 'backup', 'restored'])
})
