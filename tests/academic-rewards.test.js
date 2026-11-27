import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateRewardDistribution, evaluateClassTargets, getWeeklyPeriodBounds, scoreStudentMetrics } from '../server/academic-rewards.js'

test('weekly period boundaries follow the institution timezone and configured week start', () => {
  const monday = getWeeklyPeriodBounds(new Date('2026-11-18T12:00:00.000Z'), 'Africa/Nairobi', 1)
  assert.equal(monday.start, '2026-11-15T21:00:00.000Z')
  assert.equal(monday.end, '2026-11-22T21:00:00.000Z')
  const sunday = getWeeklyPeriodBounds(new Date('2026-11-18T12:00:00.000Z'), 'Africa/Nairobi', 7)
  assert.equal(sunday.start, '2026-11-14T21:00:00.000Z')
  assert.equal(sunday.end, '2026-11-21T21:00:00.000Z')
  assert.throws(() => getWeeklyPeriodBounds(new Date(), 'UTC', 0), RangeError)
})

test('scores the five evidence indicators with the configured weights and marks missing evidence', () => {
  const result = scoreStudentMetrics({
    academicProgress: 80,
    readingConsistency: 60,
    assessmentPerformance: 100,
    academicParticipation: 40,
    attendance: 100,
  })
  assert.equal(result.score, 78)
  assert.equal(result.coverageWeight, 100)
  assert.equal(result.complete, true)
  const partial = scoreStudentMetrics({ academicProgress: 80, assessmentPerformance: 100 })
  assert.equal(partial.score, 90)
  assert.equal(partial.coverageWeight, 50)
  assert.equal(partial.complete, false)
  assert.deepEqual(partial.missingIndicators, ['readingConsistency', 'academicParticipation', 'attendance'])
})

test('class targets require every configured target to be met', () => {
  assert.equal(evaluateClassTargets({ attendance: 90, lessonCompletion: 80 }, { attendance: 85, lessonCompletion: 80 }).achieved, true)
  assert.equal(evaluateClassTargets({ attendance: 84, lessonCompletion: 100 }, { attendance: 85, lessonCompletion: 80 }).achieved, false)
  assert.equal(evaluateClassTargets({ attendance: 100 }, {}).achieved, false)
})

test('successful weeks give contributors full weights and noncontributors half weights', () => {
  const result = calculateRewardDistribution({
    coinTotal: 100,
    targetAchieved: true,
    students: [
      { studentId: 'a', contributedCoins: 50, excellenceScore: 90, excellenceEligible: true, improvementScore: 5, progressEligible: true },
      { studentId: 'b', contributedCoins: 0, excellenceScore: 90, excellenceEligible: true, improvementScore: 20, progressEligible: true },
      { studentId: 'c', contributedCoins: 500, excellenceScore: 80, excellenceEligible: true, improvementScore: 20, progressEligible: true },
    ],
    excellenceWinnerCount: 1,
    progressWinnerCount: 1,
  })
  assert.deepEqual(result.pools, { equalShare: 70, academicExcellence: 15, academicProgress: 15 })
  assert.equal(result.allocations.find((item) => item.studentId === 'a' && item.awardType === 'equal_share').coins, 28)
  assert.equal(result.allocations.find((item) => item.studentId === 'b' && item.awardType === 'equal_share').coins, 14)
  assert.equal(result.allocations.find((item) => item.studentId === 'c' && item.awardType === 'equal_share').coins, 28)
  assert.ok(result.allocations.some((item) => item.studentId === 'b' && item.awardType === 'academic_excellence'))
  assert.deepEqual(result.progressWinners, ['b', 'c'])
  assert.equal(result.allocatedCoins + result.retainedCoins, 100)
})

test('failed targets exclude noncontributors from equal sharing but retain unearned award funds', () => {
  const result = calculateRewardDistribution({
    coinTotal: 101,
    targetAchieved: false,
    students: [
      { studentId: 'contributor', contributedCoins: 1, excellenceEligible: false, progressEligible: false },
      { studentId: 'learner', contributedCoins: 0, excellenceScore: 100, excellenceEligible: true, improvementScore: 0, progressEligible: false },
    ],
  })
  assert.deepEqual(result.pools, { equalShare: 70, academicExcellence: 15, academicProgress: 16 })
  assert.equal(result.allocations.find((item) => item.studentId === 'contributor' && item.awardType === 'equal_share').coins, 70)
  assert.ok(!result.allocations.some((item) => item.studentId === 'learner' && item.awardType === 'equal_share'))
  assert.ok(result.allocations.some((item) => item.studentId === 'learner' && item.awardType === 'academic_excellence'))
  assert.equal(result.retainedCoins, 16)
  assert.equal(result.allocatedCoins + result.retainedCoins, 101)
})

test('ties, zero-contributor weeks, and one-coin remainders are deterministic and conserved', () => {
  const tied = calculateRewardDistribution({
    coinTotal: 11,
    targetAchieved: true,
    students: [
      { studentId: 'z', contributedCoins: 0, excellenceScore: 90, excellenceEligible: true, improvementScore: 10, progressEligible: true },
      { studentId: 'a', contributedCoins: 0, excellenceScore: 90, excellenceEligible: true, improvementScore: 10, progressEligible: true },
    ],
    excellenceWinnerCount: 1,
    progressWinnerCount: 1,
  })
  assert.deepEqual(tied.excellenceWinners, ['a', 'z'])
  assert.deepEqual(tied.progressWinners, ['a', 'z'])
  assert.equal(tied.allocatedCoins + tied.retainedCoins, 11)
  const singleCoin = calculateRewardDistribution({
    coinTotal: 1,
    targetAchieved: true,
    students: [{ studentId: 'student', contributedCoins: 0, excellenceScore: 0, excellenceEligible: false, improvementScore: 0, progressEligible: false }],
  })
  assert.equal(singleCoin.retainedCoins, 1)
  assert.equal(singleCoin.allocatedCoins + singleCoin.retainedCoins, 1)
})

test('distribution rejects invalid coin balances and duplicate students', () => {
  assert.throws(() => calculateRewardDistribution({ coinTotal: -1, targetAchieved: true, students: [] }), RangeError)
  assert.throws(() => calculateRewardDistribution({ coinTotal: 1, targetAchieved: true, students: [
    { studentId: 'same', contributedCoins: 0 }, { studentId: 'same', contributedCoins: 0 },
  ] }), /only once/)
})