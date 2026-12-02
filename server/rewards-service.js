import { calculateRewardDistribution, evaluateClassTargets, scoreStudentMetrics } from './academic-rewards.js'

const parseJson = (value, fallback) => {
  try { return JSON.parse(value) } catch { return fallback }
}
const clampPercent = (value) => Math.round(Math.max(0, Math.min(100, value)))

const averageByStudent = (attempts) => {
  const grouped = new Map()
  for (const attempt of attempts) {
    const list = grouped.get(attempt.student_user_id) || []
    list.push(attempt.total ? attempt.score / attempt.total * 100 : null)
    grouped.set(attempt.student_user_id, list)
  }
  return new Map([...grouped].map(([studentId, values]) => {
    const valid = values.filter(Number.isFinite)
    return [studentId, valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null]
  }))
}

const classAttempts = (db, classId, start, end) => db.prepare(`
  SELECT attempt.student_user_id, attempt.score, attempt.total
  FROM timed_class_attempts attempt
  JOIN timed_class_assessments assessment ON assessment.id = attempt.assessment_id
  WHERE assessment.class_id = ? AND attempt.submitted_at IS NOT NULL
    AND julianday(attempt.submitted_at) >= julianday(?) AND julianday(attempt.submitted_at) < julianday(?)
  UNION ALL
  SELECT submission.student_user_id, submission.score, assignment.max_score AS total
  FROM assignment_submissions submission
  JOIN assignments assignment ON assignment.id = submission.assignment_id
  WHERE assignment.class_id = ? AND submission.score IS NOT NULL
    AND submission.marked_at IS NOT NULL
    AND julianday(submission.marked_at) >= julianday(?) AND julianday(submission.marked_at) < julianday(?)
`).all(classId, start, end, classId, start, end)

const activityEvidenceByStudent = (db, studentIds, start, end) => {
  const evidence = new Map(studentIds.map((id) => [id, {
    trackedActivityCount: 0,
    verifiedActivityCount: 0,
    activitiesByType: {},
    classChatMessages: 0,
    tutorQuestions: 0,
    tutorReplies: 0,
    aiOverview: null,
  }]))
  if (!studentIds.length) return evidence
  const placeholders = studentIds.map(() => '?').join(', ')
  const params = [...studentIds, start, end]
  for (const activity of db.prepare(`
    SELECT user_id, activity_type, verification_status, COUNT(*) AS count
    FROM learner_activity_events
    WHERE user_id IN (${placeholders})
      AND julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?)
    GROUP BY user_id, activity_type, verification_status
  `).all(...params)) {
    const summary = evidence.get(activity.user_id)
    summary.activitiesByType[activity.activity_type] = (summary.activitiesByType[activity.activity_type] || 0) + activity.count
    summary.trackedActivityCount += activity.count
    if (activity.verification_status === 'verified') summary.verifiedActivityCount += activity.count
  }
  for (const chat of db.prepare(`
    SELECT sender_id AS user_id, COUNT(*) AS count
    FROM chat_messages
    WHERE sender_id IN (${placeholders})
      AND julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?)
    GROUP BY sender_id
  `).all(...params)) {
    evidence.get(chat.user_id).classChatMessages = chat.count
  }
  for (const turn of db.prepare(`
    SELECT conversation.user_id, message.role, COUNT(*) AS count
    FROM messages message JOIN conversations conversation ON conversation.id = message.conversation_id
    WHERE conversation.user_id IN (${placeholders})
      AND julianday(message.created_at) >= julianday(?) AND julianday(message.created_at) < julianday(?)
    GROUP BY conversation.user_id, message.role
  `).all(...params)) {
    if (turn.role === 'user') evidence.get(turn.user_id).tutorQuestions = turn.count
    if (turn.role === 'assistant') evidence.get(turn.user_id).tutorReplies = turn.count
  }
  for (const overview of db.prepare(`
    SELECT event.user_id, overview.overview_text
    FROM activity_ai_overviews overview
    JOIN learner_activity_events event ON event.id = overview.activity_event_id
    WHERE event.user_id IN (${placeholders})
      AND julianday(event.created_at) >= julianday(?) AND julianday(event.created_at) < julianday(?)
      AND overview.status = 'ready' AND overview.overview_text != ''
    ORDER BY overview.updated_at DESC, overview.id DESC
  `).all(...params)) {
    const summary = evidence.get(overview.user_id)
    if (!summary.aiOverview) summary.aiOverview = overview.overview_text
  }
  return evidence
}

export function calculateRewardPeriod(db, periodId, now = new Date()) {
  const period = db.prepare('SELECT * FROM reward_periods WHERE id = ?').get(periodId)
  if (!period) throw Object.assign(new Error('Reward period not found.'), { status: 404 })
  if (period.status !== 'collecting') throw Object.assign(new Error('This reward period has already been calculated.'), { status: 409 })
  if (new Date(period.period_end).getTime() > now.getTime()) throw Object.assign(new Error('This reward period is still in progress.'), { status: 409 })

  const targets = parseJson(period.targets_snapshot_json, {})
  const program = db.prepare('SELECT * FROM class_reward_programs WHERE id = ?').get(period.program_id)
  const readingTargetSeconds = Math.max(1, Number(targets.readingMinutesPerStudent) || 60) * 60
  const students = db.prepare(`
    SELECT learner.id AS student_user_id, learner.display_name
    FROM institution_class_students roster
    JOIN users learner ON learner.id = roster.student_user_id
    JOIN institution_memberships membership ON membership.institution_id = ?
      AND membership.user_id = learner.id AND membership.role = 'student'
    WHERE roster.class_id = ? AND (learner.account_status IS NULL OR learner.account_status = 'active')
    ORDER BY learner.id
  `).all(period.institution_id, period.class_id)
  const evidence = db.prepare(`
    SELECT student_user_id, evidence_type, SUM(value) AS total_value, AVG(value) AS average_value, COUNT(*) AS entry_count
    FROM reward_evidence
    WHERE period_id = ? AND status = 'verified'
    GROUP BY student_user_id, evidence_type
  `).all(period.id)
  const evidenceByStudent = new Map()
  for (const item of evidence) {
    const records = evidenceByStudent.get(item.student_user_id) || new Map()
    records.set(item.evidence_type, item)
    evidenceByStudent.set(item.student_user_id, records)
  }

  const periodStartMs = new Date(period.period_start).getTime()
  const periodLengthMs = new Date(period.period_end).getTime() - periodStartMs
  const previousStart = new Date(periodStartMs - periodLengthMs).toISOString()
  const activityEvidence = activityEvidenceByStudent(db, students.map((student) => student.student_user_id), period.period_start, period.period_end)
  const currentAverages = averageByStudent(classAttempts(db, period.class_id, period.period_start, period.period_end))
  const previousAverages = averageByStudent(classAttempts(db, period.class_id, previousStart, period.period_start))
  const attendanceByStudent = new Map()
  const recordAttendance = (studentId, attended, count) => {
    const current = attendanceByStudent.get(studentId) || { attended: 0, count: 0 }
    current.attended += attended
    current.count += count
    attendanceByStudent.set(studentId, current)
  }
  for (const attendance of db.prepare(`
    SELECT record.student_user_id,
      SUM(CASE WHEN record.status IN ('present','late') THEN 1 ELSE 0 END) AS attended,
      COUNT(*) AS session_count
    FROM attendance_records record
    JOIN attendance_sessions session ON session.id = record.session_id
    WHERE session.class_id = ?
      AND julianday(session.session_date) >= julianday(?) AND julianday(session.session_date) < julianday(?)
      AND record.status != 'excused'
    GROUP BY record.student_user_id
  `).all(period.class_id, period.period_start, period.period_end)) {
    recordAttendance(attendance.student_user_id, attendance.attended, attendance.session_count)
  }
  for (const attendance of db.prepare(`
    SELECT user_id AS student_user_id, SUM(CASE WHEN max_score > 0 THEN MIN(1, MAX(0, score / max_score)) ELSE 0 END) AS attended,
      COUNT(*) AS session_count
    FROM learner_activity_events
    WHERE class_id = ? AND activity_type = 'online_class_attendance'
      AND verification_status = 'verified'
      AND julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?)
    GROUP BY student_user_id
  `).all(period.class_id, period.period_start, period.period_end)) {
    recordAttendance(attendance.student_user_id, attendance.attended, attendance.session_count)
  }
  let attendanceNumerator = 0
  let attendanceDenominator = 0
  const scores = students.map((student) => {
    const records = evidenceByStudent.get(student.student_user_id) || new Map()
    const currentAssessment = currentAverages.get(student.student_user_id) ?? null
    const previousAssessment = previousAverages.get(student.student_user_id) ?? null
    const improvement = currentAssessment !== null && previousAssessment !== null ? currentAssessment - previousAssessment : null
    const autoAttendance = attendanceByStudent.get(student.student_user_id)
    const attendancePresent = autoAttendance
      ? autoAttendance.attended
      : records.get('attendance_present')?.total_value || 0
    const attendanceAbsent = autoAttendance
      ? Math.max(0, autoAttendance.count - autoAttendance.attended)
      : records.get('attendance_absent')?.total_value || 0
    const attendanceCount = autoAttendance
      ? autoAttendance.count
      : attendancePresent + attendanceAbsent
    attendanceNumerator += attendancePresent
    attendanceDenominator += attendanceCount
    const readingSeconds = records.get('active_reading_seconds')?.total_value || 0
    const participation = records.get('participation_review')?.average_value ?? null
    const indicators = {
      academicProgress: improvement === null ? null : clampPercent(50 + improvement),
      readingConsistency: readingSeconds ? clampPercent(readingSeconds / readingTargetSeconds * 100) : null,
      assessmentPerformance: currentAssessment === null ? null : clampPercent(currentAssessment),
      academicParticipation: participation === null ? null : clampPercent(participation),
      attendance: attendanceCount ? clampPercent(attendancePresent / attendanceCount * 100) : null,
    }
    const result = scoreStudentMetrics(indicators)
    return {
      ...student,
      ...result,
      indicators: result.indicators,
      improvementScore: improvement,
      excellenceScore: currentAssessment,
      excellenceEligible: currentAssessment !== null,
      progressEligible: improvement !== null && improvement > 0,
      activityEvidence: activityEvidence.get(student.student_user_id),
      contributedCoins: db.prepare(`
        SELECT COALESCE(SUM(coin_units), 0) AS coins FROM reward_contributions
        WHERE period_id = ? AND student_user_id = ? AND status = 'confirmed'
      `).get(period.id, student.student_user_id).coins,
    }
  })

  const rosterCount = students.length
  const completeStudents = scores.filter((student) => student.complete).length
  const currentParticipants = [...currentAverages.values()].filter(Number.isFinite).length
  const readingScores = scores.map((student) => student.indicators.readingConsistency).filter(Number.isFinite)
  const improvements = scores.map((student) => student.improvementScore).filter(Number.isFinite)
  const lessonCompleteStudents = new Set(evidence.filter((item) => item.evidence_type === 'lesson_complete').map((item) => item.student_user_id)).size
  const revisionCompleteStudents = new Set(evidence.filter((item) => item.evidence_type === 'revision_complete').map((item) => item.student_user_id)).size
  const actuals = {
    attendancePct: attendanceDenominator ? attendanceNumerator / attendanceDenominator * 100 : null,
    lessonCompletionPct: rosterCount ? lessonCompleteStudents / rosterCount * 100 : null,
    revisionCompletionPct: rosterCount ? revisionCompleteStudents / rosterCount * 100 : null,
    assessmentParticipationPct: rosterCount ? currentParticipants / rosterCount * 100 : null,
    classImprovementPct: improvements.length ? improvements.reduce((sum, value) => sum + value, 0) / improvements.length : null,
    readingConsistencyPct: readingScores.length ? readingScores.reduce((sum, value) => sum + value, 0) / readingScores.length : null,
  }
  const targetResult = evaluateClassTargets(actuals, targets)
  const complete = rosterCount > 0 && completeStudents === rosterCount && targetResult.checks.every((check) => check.actual !== null)
  const account = db.prepare('SELECT available_coins FROM class_reward_accounts WHERE class_id = ?').get(period.class_id)
  const coinTotal = account?.available_coins || 0
  const distribution = calculateRewardDistribution({
    coinTotal,
    targetAchieved: targetResult.achieved,
    students: scores.map((student) => ({ ...student, studentId: student.student_user_id })),
    excellenceWinnerCount: program?.excellence_winner_count,
    progressWinnerCount: program?.progress_winner_count,
  })
  const report = {
    rosterCount,
    completeStudents,
    complete,
    actuals,
    targetChecks: targetResult.checks,
    indicators: scores.map(({ student_user_id, display_name, score, indicators, coverageWeight, complete: evidenceComplete, missingIndicators, improvementScore, excellenceScore, excellenceEligible, progressEligible, contributedCoins, activityEvidence }) => ({
      studentId: student_user_id, displayName: display_name, score, indicators, coverageWeight, evidenceComplete,
      missingIndicators, improvementScore, excellenceScore, excellenceEligible, progressEligible, contributedCoins, activityEvidence,
    })),
    distribution,
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = db.prepare("SELECT status FROM reward_periods WHERE id = ?").get(period.id)
    if (current.status !== 'collecting') throw Object.assign(new Error('This reward period has already been calculated.'), { status: 409 })
    const upsertScore = db.prepare(`
      INSERT INTO reward_student_scores
        (period_id, student_user_id, indicators_json, total_score, previous_score, improvement_score, excellence_score, evidence_coverage_weight, evidence_complete, flags_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(period_id, student_user_id) DO UPDATE SET
        indicators_json = excluded.indicators_json, total_score = excluded.total_score,
        previous_score = excluded.previous_score, improvement_score = excluded.improvement_score,
        excellence_score = excluded.excellence_score, evidence_coverage_weight = excluded.evidence_coverage_weight,
        evidence_complete = excluded.evidence_complete, flags_json = excluded.flags_json, calculated_at = CURRENT_TIMESTAMP
    `)
    for (const student of scores) {
      const previous = previousAverages.get(student.student_user_id) ?? null
      upsertScore.run(period.id, student.student_user_id, JSON.stringify(student.indicators), student.score, previous, student.improvementScore, student.excellenceScore, student.coverageWeight, Number(student.complete), JSON.stringify(student.missingIndicators))
    }
    db.prepare(`
      UPDATE reward_periods SET status = 'awaiting_approval', targets_met = ?, report_json = ?, coin_total = ?,
        equal_pool_coins = ?, excellence_pool_coins = ?, progress_pool_coins = ?, retained_coins = ?, calculated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(Number(targetResult.achieved), JSON.stringify(report), coinTotal, distribution.pools.equalShare, distribution.pools.academicExcellence, distribution.pools.academicProgress, distribution.retainedCoins, period.id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return { periodId: period.id, status: 'awaiting_approval', ...report, pools: distribution.pools }
}