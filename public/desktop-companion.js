import { answerLocalQuestion, dueTimetableReminders, normalizeDashboardContext } from './desktop-local-tutor.js'

const companion = window.tutorCompanion
const tutorName = document.getElementById('tutor-name')
const studentGreeting = document.getElementById('student-greeting')
const chatButton = document.getElementById('chat')
const askButton = document.getElementById('ask')
const voiceButton = document.getElementById('voice')
const microphoneButton = document.getElementById('microphone')
const pauseButton = document.getElementById('pause')
const widget = document.getElementById('companion')
const robot = document.getElementById('robot')
const robotImage = robot.querySelector('img')
const speechBubble = document.getElementById('speech-bubble')
const askForm = document.getElementById('ask-form')
const askHelp = document.getElementById('ask-help')
const questionInput = document.getElementById('question')
const EAT_ZONE = 'Africa/Nairobi'
let identity = { displayName: '', tutorName: 'Alex', authenticated: false }
let paused = false
let voiceEnabled = localStorage.getItem('tutor-companion-voice') !== 'off'
let timetable = []
let hasNetworkBaseline = false
let wasOnline = navigator.onLine
let batteryAlert = ''
let lastDayPeriod = ''
let pointerHeld = false
let pointerMoved = false
let pointerStart
let hideBubbleTimer
let lastBatteryPoll = 0
let listening = false
let asking = false

const eatParts = (date = new Date()) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: EAT_ZONE,
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
}).formatToParts(date).filter((part) => part.type !== 'literal').map(({ type, value }) => [type, value]))

const dayPeriod = (hour) => hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'

const speak = (message, { duration = 8000, announce = true } = {}) => {
  speechBubble.textContent = message
  speechBubble.hidden = false
  robot.classList.add('robot-speaking')
  window.clearTimeout(hideBubbleTimer)
  hideBubbleTimer = window.setTimeout(() => {
    speechBubble.hidden = true
    robot.classList.remove('robot-speaking')
  }, duration)
  if (!announce || !voiceEnabled || !window.speechSynthesis) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(message)
  utterance.rate = 1.02
  utterance.pitch = 1.12
  window.speechSynthesis.speak(utterance)
}

const renderGreeting = () => {
  const parts = eatParts()
  const greeting = `GOOD ${dayPeriod(Number(parts.hour)).toUpperCase()}`
  const name = identity.displayName.split(/\s+/)[0] || 'THERE'
  studentGreeting.textContent = identity.authenticated
    ? `${greeting}, ${name} · ${parts.hour}:${parts.minute} EAT`
    : `${greeting} · ${parts.hour}:${parts.minute} EAT`
  const currentPeriod = `${new Date().toLocaleDateString('en-CA', { timeZone: EAT_ZONE })}-${dayPeriod(Number(parts.hour))}`
  if (currentPeriod !== lastDayPeriod) {
    lastDayPeriod = currentPeriod
    speak(identity.authenticated ? `${greeting.toLowerCase()}, ${name}! It is ${parts.hour}:${parts.minute} in East Africa.` : `${greeting.toLowerCase()}! It is ${parts.hour}:${parts.minute} in East Africa.`)
  }
}

const renderIdentity = (next = {}) => {
  const wasAuthenticated = identity.authenticated
  identity = {
    displayName: typeof next.displayName === 'string' ? next.displayName : '',
    tutorName: typeof next.tutorName === 'string' && next.tutorName.trim() ? next.tutorName.trim() : 'Alex',
    authenticated: Boolean(next.authenticated),
  }
  tutorName.textContent = identity.tutorName
  chatButton.textContent = identity.authenticated ? `Talk with ${identity.tutorName}` : 'Open Tutor AI'
  renderGreeting()
  if (identity.authenticated && !wasAuthenticated) void getTimetable()
}

const renderPaused = (nextPaused) => {
  paused = Boolean(nextPaused)
  pauseButton.textContent = paused ? 'Resume' : 'Pause'
  pauseButton.setAttribute('aria-label', paused ? 'Resume robot movement' : 'Stop the robot here')
}

const renderVoice = () => {
  voiceButton.textContent = voiceEnabled ? 'Voice on' : 'Voice off'
  voiceButton.setAttribute('aria-pressed', String(voiceEnabled))
}

const getTimetable = async () => {
  try {
    const response = await fetch('/api/timetable', { credentials: 'same-origin', cache: 'no-store' })
    if (response.status === 401) {
      timetable = []
      return
    }
    if (!response.ok) throw new Error(`Timetable request failed with HTTP ${response.status}.`)
    const payload = await response.json()
    if (!Array.isArray(payload.entries)) throw new Error('Timetable response did not contain an entries list.')
    timetable = payload.entries
  } catch (error) {
    console.error('Could not load timetable reminders:', error)
  }
}

const getLocalTutorContext = async () => {
  const response = await fetch('/api/companion/context', { credentials: 'same-origin', cache: 'no-store' })
  if (response.status === 401) return null
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(`The dashboard returned an unreadable response (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    throw new Error(payload.error || `The dashboard request failed (HTTP ${response.status}).`)
  }
  const requiredLists = [
    ['subjects', 'subjects'],
    ['notes', 'notes'],
    ['tasks', 'tasks'],
    ['timetable', 'entries'],
    ['assessments', 'assessments'],
    ['progress', 'attempts'],
    ['conversations', 'conversations'],
  ]
  if (!payload.profile?.user || !payload.dashboard ||
      requiredLists.some(([resource, field]) => !Array.isArray(payload[resource]?.[field]))) {
    throw new Error('The dashboard context response is incomplete. Please restart the desktop tutor and try again.')
  }
  let battery = null
  let batteryError = ''
  try {
    battery = await companion.getBatteryStatus()
  } catch (error) {
    batteryError = error instanceof Error ? error.message : String(error)
    console.error('Could not check the computer battery:', error)
  }
  return {
    ...normalizeDashboardContext(payload),
    dataErrors: [],
    battery,
    batteryError,
    online: navigator.onLine,
  }
}

const askOpenAiTutor = async (question) => {
  speechBubble.textContent = 'I could not find that in your saved data. Let me ask your AI tutor…'
  speechBubble.hidden = false
  const response = await fetch('/api/companion/answer', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  })
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(`The AI tutor returned an unreadable response (HTTP ${response.status}).`)
  }
  if (!response.ok) throw new Error(payload.error || `The AI tutor request failed (HTTP ${response.status}).`)
  if (typeof payload.answer !== 'string' || !payload.answer.trim()) {
    throw new Error('The AI tutor returned an empty answer. Please try again.')
  }
  speak(payload.answer.trim(), { duration: Math.min(20_000, Math.max(8_000, payload.answer.length * 75)) })
}

const askLocalTutor = async (question) => {
  const trimmedQuestion = question.trim()
  if (!trimmedQuestion || asking) return
  asking = true
  askButton.disabled = true
  microphoneButton.disabled = true
  speechBubble.textContent = 'Let me check your saved plan…'
  speechBubble.hidden = false
  try {
    const context = await getLocalTutorContext()
    if (!context) {
      speak(`Please sign in to Tutor AI first, ${identity.displayName.split(/\s+/)[0] || 'friend'}. Then I can check your timetable and plan.`)
      return
    }
    const answer = answerLocalQuestion(trimmedQuestion, {
      ...context,
      name: identity.displayName,
      tutorName: identity.tutorName,
    })
    if (answer === null) {
      await askOpenAiTutor(trimmedQuestion)
      return
    }
    speak(answer, { duration: Math.min(20_000, Math.max(8_000, answer.length * 75)) })
  } catch (error) {
    console.error('Could not answer the desktop tutor question:', error)
    const reason = error instanceof Error ? error.message : 'an unexpected error occurred'
    speak(`I could not answer that just now: ${reason}`)
  } finally {
    asking = false
    askButton.disabled = false
    microphoneButton.disabled = false
    questionInput.value = ''
  }
}

const setListening = (nextListening) => {
  listening = nextListening
  microphoneButton.textContent = listening ? 'Listening…' : 'Mic'
  microphoneButton.setAttribute('aria-label', listening ? 'Stop listening' : 'Ask by voice')
  microphoneButton.setAttribute('aria-pressed', String(listening))
  if (listening) speak('I’m listening. Ask about your subjects, notes, plan, or timetable.', { duration: 30_000, announce: false })
}

const toggleListening = async () => {
  if (listening) {
    companion.stopSpeech()
    setListening(false)
    return
  }
  setListening(true)
  try {
    const transcript = await companion.recognizeSpeech()
    if (!listening) return
    setListening(false)
    questionInput.value = transcript
    await askLocalTutor(transcript)
  } catch (error) {
    if (!listening) return
    setListening(false)
    console.error('Offline voice recognition failed:', error)
    const reason = error instanceof Error ? error.message : 'Please check the microphone and Windows speech recognition settings.'
    speak(reason)
  }
}

const announceLunch = (now, parts) => {
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(parts.weekday)
  const lunchEntry = timetable.find((entry) => Number(entry.weekday) === weekday &&
    (/\blunch\b/i.test(entry.title) || (entry.entry_type === 'rest' && entry.start_time >= '11:00' && entry.start_time < '14:00')))
  const fallback = { id: 'default-lunch', start_time: '12:00', title: 'Lunch break' }
  const entry = lunchEntry || fallback
  const [hour, minute] = entry.start_time.split(':').map(Number)
  if (Number(parts.hour) !== hour || Number(parts.minute) !== minute) return
  const today = now.toLocaleDateString('en-CA', { timeZone: EAT_ZONE })
  const reminderKey = `tutor-lunch-${today}-${entry.id}`
  if (localStorage.getItem(reminderKey)) return
  localStorage.setItem(reminderKey, 'announced')
  speak(`It is lunch time, ${identity.displayName.split(/\s+/)[0] || 'friend'}. Take a break and enjoy your meal!`)
}

const announceStudyTime = (now) => {
  const announcements = []
  for (const reminder of dueTimetableReminders(timetable, now)) {
    const { entry, dateKey, minutes, phase } = reminder
    const key = `tutor-timetable-${dateKey}-${entry.id}-${phase}`
    if (localStorage.getItem(key)) continue
    localStorage.setItem(key, 'announced')
    const label = entry.subject_name || entry.title
    if (phase === 'advance') {
      const starts = minutes <= 1 ? 'starts now' : `starts in ${minutes} minutes`
      announcements.push(entry.entry_type === 'rest'
        ? `${entry.title} ${starts}. Take a moment to recharge.`
        : `Your class ${label} ${starts}. Get ready to learn.`)
    } else if (phase === 'start') {
      announcements.push(entry.entry_type === 'rest'
        ? `Your ${entry.title} starts now. Take a moment to recharge.`
        : `Your class ${label} is starting now.`)
    } else {
      announcements.push(entry.entry_type === 'rest'
        ? `Your ${entry.title} has ended. Your break is over.`
        : `Your class ${label} has ended. The scheduled class time is up.`)
    }
  }
  if (announcements.length) speak(announcements.join(' '))
}

const checkBattery = async () => {
  const now = Date.now()
  if (now - lastBatteryPoll < 150_000) return
  lastBatteryPoll = now
  try {
    const battery = await companion.getBatteryStatus()
    if (!battery || !Number.isFinite(battery.percentage)) {
      batteryAlert = ''
      return
    }
    const nextAlert = battery.percentage <= 20 && !battery.charging
      ? 'low'
      : battery.percentage >= 99
        ? 'full'
        : ''
    if (nextAlert && nextAlert !== batteryAlert) {
      speak(nextAlert === 'low'
        ? `Your battery is low at ${battery.percentage} percent. Please plug in your computer.`
        : `Your battery is full. You can unplug your computer if you like.`)
    }
    batteryAlert = nextAlert
  } catch (error) {
    console.error('Could not check the computer battery:', error)
  }
}

const checkNetwork = async () => {
  const online = navigator.onLine
  if (hasNetworkBaseline && online !== wasOnline) {
    speak(online ? 'The network is back. We are connected again!' : 'Who disconnected the network? I have lost my connection.')
  }
  wasOnline = online
  hasNetworkBaseline = true
}

const checkReminders = () => {
  const now = new Date()
  const parts = eatParts(now)
  announceStudyTime(now)
  announceLunch(now, parts)
  void checkBattery()
}

companion.getIdentity().then(renderIdentity).catch((error) => {
  console.error('Could not load tutor identity:', error)
})
companion.onIdentity(renderIdentity)
companion.onPaused(renderPaused)
window.setInterval(renderGreeting, 60_000)
window.setInterval(checkReminders, 20_000)
window.setInterval(() => { void getTimetable() }, 5 * 60_000)
window.setInterval(() => { void checkNetwork() }, 30_000)
void getTimetable()
void checkNetwork()
void checkBattery()
renderVoice()
renderGreeting()
window.addEventListener('focus', () => {
  void getTimetable()
  checkReminders()
})
window.addEventListener('pageshow', () => {
  void getTimetable()
  checkReminders()
})
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void getTimetable()
    checkReminders()
  }
})
widget.addEventListener('pointerenter', () => companion.setInteractive(true))
widget.addEventListener('pointerleave', () => {
  if (!pointerHeld) companion.setInteractive(false)
})
robot.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return
  pointerHeld = true
  pointerMoved = false
  pointerStart = { x: event.screenX, y: event.screenY }
  robot.classList.add('robot-dragging')
  robot.setPointerCapture(event.pointerId)
  companion.beginDrag(event.screenX, event.screenY)
})
robot.addEventListener('pointermove', (event) => {
  if (!pointerHeld) return
  if (Math.hypot(event.screenX - pointerStart.x, event.screenY - pointerStart.y) > 4) pointerMoved = true
  companion.dragTo(event.screenX, event.screenY)
})
const finishDrag = (event) => {
  if (!pointerHeld) return
  pointerHeld = false
  robot.classList.remove('robot-dragging')
  companion.endDrag()
  if (!widget.matches(':hover')) companion.setInteractive(false)
  if (pointerMoved) event.preventDefault()
}
robot.addEventListener('pointerup', finishDrag)
robot.addEventListener('pointercancel', finishDrag)
chatButton.addEventListener('click', () => companion.openTutor())
askButton.addEventListener('click', () => {
  askForm.hidden = !askForm.hidden
  askHelp.hidden = askForm.hidden
  askButton.setAttribute('aria-expanded', String(!askForm.hidden))
  if (!askForm.hidden) {
    companion.setInteractive(true)
    questionInput.focus()
  }
})
askForm.addEventListener('submit', (event) => {
  event.preventDefault()
  void askLocalTutor(questionInput.value)
})
microphoneButton.addEventListener('click', toggleListening)
voiceButton.addEventListener('click', () => {
  voiceEnabled = !voiceEnabled
  localStorage.setItem('tutor-companion-voice', voiceEnabled ? 'on' : 'off')
  renderVoice()
  if (voiceEnabled) speak('Voice announcements are on.')
  else window.speechSynthesis?.cancel()
})
pauseButton.addEventListener('click', () => companion.setPaused(!paused))
document.getElementById('hide').addEventListener('click', () => companion.hide())
window.addEventListener('offline', () => { void checkNetwork() })
window.addEventListener('online', () => { void checkNetwork() })
