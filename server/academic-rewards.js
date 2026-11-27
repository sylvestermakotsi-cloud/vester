export const REWARD_WEIGHTS = Object.freeze({
  academicProgress: 25,
  readingConsistency: 20,
  assessmentPerformance: 25,
  academicParticipation: 15,
  attendance: 15,
})

const zonedDateParts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone,
  year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
}).formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
const weekdayNumbers = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const localMidnightToUtc = (year, month, day, timeZone) => {
  const target = Date.UTC(year, month - 1, day)
  let guess = target
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(guess)).filter((part) => part.type !== 'literal')
    const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]))
    const observed = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second)
    guess += target - observed
  }
  return new Date(guess)
}

export function getWeeklyPeriodBounds(now, timeZone = 'Africa/Nairobi', weekStartDay = 1) {
  if (!Number.isInteger(weekStartDay) || weekStartDay < 1 || weekStartDay > 7) throw new RangeError('Week start day must be between 1 (Monday) and 7 (Sunday).')
  const parts = zonedDateParts(now, timeZone)
  const localDay = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))
  const startWeekday = weekStartDay % 7
  const daysSinceStart = (weekdayNumbers[parts.weekday] - startWeekday + 7) % 7
  const startDay = new Date(localDay - daysSinceStart * 86_400_000)
  const endDay = new Date(startDay.getTime() + 7 * 86_400_000)
  const start = localMidnightToUtc(startDay.getUTCFullYear(), startDay.getUTCMonth() + 1, startDay.getUTCDate(), timeZone)
  const end = localMidnightToUtc(endDay.getUTCFullYear(), endDay.getUTCMonth() + 1, endDay.getUTCDate(), timeZone)
  return { start: start.toISOString(), end: end.toISOString() }
}

const metricKeys = Object.keys(REWARD_WEIGHTS)
const boundedScore = (value) => Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null

export function scoreStudentMetrics(metrics) {
  let weightedTotal = 0
  let availableWeight = 0
  const indicators = {}
  for (const [key, weight] of Object.entries(REWARD_WEIGHTS)) {
    const value = boundedScore(metrics[key])
    indicators[key] = value
    if (value !== null) {
      weightedTotal += value * weight
      availableWeight += weight
    }
  }
  return {
    score: availableWeight ? Math.round(weightedTotal / availableWeight) : null,
    indicators,
    coverageWeight: availableWeight,
    complete: availableWeight === 100,
    missingIndicators: metricKeys.filter((key) => indicators[key] === null),
  }
}

export function evaluateClassTargets(actuals, targets) {
  const checks = Object.entries(targets).map(([key, target]) => ({
    key,
    target,
    actual: actuals[key] ?? null,
    met: Number.isFinite(actuals[key]) && Number.isFinite(target) && actuals[key] >= target,
  }))
  return { achieved: checks.length > 0 && checks.every((check) => check.met), checks }
}

const allocateIntegerPool = (pool, weightedRecipients) => {
  if (!pool || !weightedRecipients.length) return []
  const ordered = [...weightedRecipients].sort((left, right) => left.studentId.localeCompare(right.studentId))
  const totalWeight = ordered.reduce((sum, item) => sum + item.weight, 0)
  const allocations = ordered.map((item) => {
    const numerator = pool * item.weight
    return { studentId: item.studentId, coins: Math.floor(numerator / totalWeight), remainder: numerator % totalWeight }
  })
  let left = pool - allocations.reduce((sum, item) => sum + item.coins, 0)
  const remainderOrder = [...allocations].sort((leftItem, rightItem) =>
    rightItem.remainder - leftItem.remainder || leftItem.studentId.localeCompare(rightItem.studentId))
  for (const item of remainderOrder) {
    if (!left) break
    item.coins += 1
    left -= 1
  }
  return allocations.filter((item) => item.coins > 0).map(({ studentId, coins }) => ({ studentId, coins }))
}

const topWinners = (students, valueKey, eligibleKey, count) => {
  const eligible = students
    .filter((student) => student[eligibleKey] && Number.isFinite(student[valueKey]))
    .sort((left, right) => right[valueKey] - left[valueKey] || left.studentId.localeCompare(right.studentId))
  if (!eligible.length || count < 1) return []
  const cutoff = eligible[Math.min(count, eligible.length) - 1][valueKey]
  return eligible.filter((student) => student[valueKey] >= cutoff).map((student) => student.studentId)
}

export function calculateRewardDistribution({ coinTotal, targetAchieved, students, excellenceWinnerCount = 1, progressWinnerCount = 1 }) {
  if (!Number.isSafeInteger(coinTotal) || coinTotal < 0) throw new RangeError('Available coins must be a non-negative safe integer.')
  const ids = students.map((student) => student.studentId)
  if (new Set(ids).size !== ids.length) throw new Error('Each student may appear only once in a reward period.')
  if (students.some((student) => !student.studentId || !Number.isSafeInteger(student.contributedCoins) || student.contributedCoins < 0)) {
    throw new TypeError('Students require an ID and a non-negative integer contribution total.')
  }
  const equalPool = Math.floor(coinTotal * 70 / 100)
  const excellencePool = Math.floor(coinTotal * 15 / 100)
  const progressPool = coinTotal - equalPool - excellencePool
  const contributors = students.filter((student) => student.contributedCoins > 0)
  const equalRecipients = targetAchieved
    ? students.map((student) => ({ studentId: student.studentId, weight: student.contributedCoins > 0 ? 2 : 1 }))
    : contributors.map((student) => ({ studentId: student.studentId, weight: 2 }))
  const equalAllocations = allocateIntegerPool(equalPool, equalRecipients)
    .map((item) => ({ ...item, awardType: 'equal_share' }))
  const excellenceWinners = topWinners(students, 'excellenceScore', 'excellenceEligible', excellenceWinnerCount)
  const progressWinners = topWinners(students, 'improvementScore', 'progressEligible', progressWinnerCount)
  const excellenceAllocations = allocateIntegerPool(excellencePool, excellenceWinners.map((studentId) => ({ studentId, weight: 1 })))
    .map((item) => ({ ...item, awardType: 'academic_excellence' }))
  const progressAllocations = allocateIntegerPool(progressPool, progressWinners.map((studentId) => ({ studentId, weight: 1 })))
    .map((item) => ({ ...item, awardType: 'academic_progress' }))
  const allocations = [...equalAllocations, ...excellenceAllocations, ...progressAllocations]
  const allocatedCoins = allocations.reduce((sum, item) => sum + item.coins, 0)
  return {
    totalCoins: coinTotal,
    pools: { equalShare: equalPool, academicExcellence: excellencePool, academicProgress: progressPool },
    targetAchieved,
    contributors: contributors.length,
    noncontributors: students.length - contributors.length,
    excellenceWinners,
    progressWinners,
    allocations,
    allocatedCoins,
    retainedCoins: coinTotal - allocatedCoins,
  }
}