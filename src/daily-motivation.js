const motivationMessages = {
  en: {
    daily: [
      'Excellence grows through discipline and consistency. Give today’s learning your focus, and make one meaningful step forward.',
      'Every day you learn is a day you invest in your future. Stay curious, practise consistently, and let steady effort become excellence.',
      'Great results are built one focused lesson at a time. Keep your routine, ask questions, and give today your best.',
    ],
    exam: [
      'Your upcoming assessment is a chance to show what steady preparation can do. Revise consistently, rest well, and take it one question at a time.',
      'An assessment is one step in your learning journey. A calm plan, regular revision, and consistent effort will help you do your best.',
    ],
    achievement: [
      'Your recent practice shows strong progress. Celebrate the effort, keep your discipline, and build on what you have learned.',
      'You have made a strong recent step forward. Keep practising with purpose; consistency turns progress into lasting understanding.',
    ],
    activity: [
      'You have been showing up for your learning. Consistency matters more than a perfect day—take one focused step today.',
      'Your recent effort is building momentum. Keep your routine steady and give yourself time to understand each idea.',
    ],
    returning: [
      'Welcome back. A fresh session is another chance to learn with focus. Small, consistent efforts lead to excellence.',
      'It is good to see you again. Keep your goals clear, your effort steady, and make today’s learning count.',
    ],
  },
  sw: {
    daily: [
      'Ubora hujengwa kwa nidhamu na mwendelezo. Jikite katika somo la leo na upige hatua moja muhimu.',
      'Kila siku unayojifunza ni uwekezaji katika maisha yako ya baadaye. Kuwa mdadisi, fanya mazoezi mara kwa mara, na endelea kujitahidi.',
      'Mafanikio hujengwa kwa kujifunza kwa umakini hatua kwa hatua. Dumisha ratiba yako, uliza maswali, na jitahidi leo.',
    ],
    exam: [
      'Tathmini yako inayokaribia ni nafasi ya kuonyesha maandalizi yako. Rudia masomo mara kwa mara, pumzika vizuri, na jibu swali moja baada ya jingine.',
      'Tathmini ni hatua moja tu katika safari yako ya kujifunza. Mpango mtulivu, marudio ya mara kwa mara, na juhudi thabiti vitakusaidia kufanya vizuri.',
    ],
    achievement: [
      'Mazoezi yako ya hivi karibuni yanaonyesha maendeleo mazuri. Jivunie juhudi zako, dumisha nidhamu, na endelea kujenga juu ya ulichojifunza.',
      'Umefanya hatua nzuri hivi karibuni. Endelea kufanya mazoezi kwa kusudi; mwendelezo hugeuza maendeleo kuwa uelewa wa kudumu.',
    ],
    activity: [
      'Umekuwa ukijitokeza kujifunza. Mwendelezo ni muhimu kuliko siku iliyo kamilifu—chukua hatua moja yenye umakini leo.',
      'Juhudi zako za hivi karibuni zinajenga mwendo mzuri. Dumisha ratiba yako na ujipatie muda wa kuelewa kila wazo.',
    ],
    returning: [
      'Karibu tena. Kipindi kipya ni nafasi nyingine ya kujifunza kwa umakini. Juhudi ndogo za mara kwa mara huleta ubora.',
      'Nafurahi kukuona tena. Weka malengo yako wazi, jitahidi kwa uthabiti, na ufaidike na masomo ya leo.',
    ],
  },
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
const dayStamp = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

function parseActivityDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T12:00:00`
    : /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value)
      ? `${value.replace(' ', 'T')}Z`
      : value
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function hasUpcomingAssessment(tasks, now = new Date()) {
  const today = startOfDay(now)
  return tasks.some((task) => {
    if (task.completed || !task.due_date) return false
    const label = `${task.title || ''} ${task.task_type || ''}`
    if (!/\b(exam|examination|cat|test|assessment|quiz|revision)\b/i.test(label)) return false
    const due = parseActivityDate(task.due_date)
    if (!due) return false
    const daysUntil = Math.floor((startOfDay(due) - today) / 86_400_000)
    return daysUntil >= 0 && daysUntil <= 14
  })
}

function getRecentAttempts(attempts, now) {
  const cutoff = now.getTime() - 7 * 86_400_000
  return attempts.filter((attempt) => {
    const submittedAt = parseActivityDate(attempt.submitted_at)
    return submittedAt && submittedAt.getTime() <= now.getTime() && submittedAt.getTime() >= cutoff
  })
}

export function chooseDailyMotivation({
  displayName = '',
  language = 'en',
  now = new Date(),
  returning = false,
  tasks = [],
  attempts = [],
} = {}) {
  const selectedLanguage = language === 'sw' ? 'sw' : 'en'
  const hour = now.getHours()
  const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const recentAttempts = getRecentAttempts(attempts, now)
  const hasAchievement = recentAttempts.some((attempt) =>
    Number(attempt.total) > 0 && Number(attempt.score) / Number(attempt.total) >= 0.8)
  const context = hasUpcomingAssessment(tasks, now)
    ? 'exam'
    : hasAchievement
      ? 'achievement'
      : recentAttempts.length
        ? 'activity'
        : returning
          ? 'returning'
          : 'daily'
  const options = motivationMessages[selectedLanguage][context]
  const variant = Math.abs(dayStamp(now).split('').reduce((sum, character) => sum + character.charCodeAt(0), 0)) % options.length
  const firstName = typeof displayName === 'string' ? displayName.trim().split(/\s+/)[0] : ''
  const name = firstName || (selectedLanguage === 'sw' ? 'rafiki' : 'learner')
  const greeting = selectedLanguage === 'sw'
    ? ({ morning: 'Habari za asubuhi', afternoon: 'Habari za mchana', evening: 'Habari za jioni' })[period]
    : ({ morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' })[period]
  return {
    text: `${greeting}, ${name}. ${options[variant]}`,
    context,
    period,
  }
}

export function shouldAutoPlayMotivation({
  enabled,
  ready,
  visible,
  canPlay,
  alreadyAttempted,
  otherAudioActive,
}) {
  return Boolean(enabled && ready && visible && canPlay && !alreadyAttempted && !otherAudioActive)
}
