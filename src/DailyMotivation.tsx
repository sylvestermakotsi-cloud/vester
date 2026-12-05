import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Settings2, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { chooseDailyMotivation, shouldAutoPlayMotivation } from './daily-motivation'

type MotivationLanguage = 'en' | 'sw'
type MotivationPreferences = {
  autoPlay: boolean
  muted: boolean
  language: MotivationLanguage
  voiceURI: string
  volume: number
}
type MotivationTask = { title?: string; task_type?: string; due_date?: string; completed?: number | boolean }
type MotivationAttempt = { score: number; total: number; submitted_at: string }
type MotivationUser = { id: string; displayName: string }

const defaultPreferences: MotivationPreferences = {
  autoPlay: true,
  muted: false,
  language: 'en',
  voiceURI: '',
  volume: 0.8,
}
const attemptedAutoPlayback = new Set<string>()

function preferenceKey(userId: string) {
  return `vester-daily-motivation-preferences:${userId}`
}

function readPreferences(userId: string): { preferences: MotivationPreferences; error: string } {
  try {
    const stored = localStorage.getItem(preferenceKey(userId))
    if (!stored) return { preferences: defaultPreferences, error: '' }
    const value = JSON.parse(stored) as Partial<MotivationPreferences>
    return {
      preferences: {
        autoPlay: typeof value.autoPlay === 'boolean' ? value.autoPlay : defaultPreferences.autoPlay,
        muted: typeof value.muted === 'boolean' ? value.muted : defaultPreferences.muted,
        language: value.language === 'sw' ? 'sw' : 'en',
        voiceURI: typeof value.voiceURI === 'string' ? value.voiceURI : '',
        volume: typeof value.volume === 'number' && Number.isFinite(value.volume)
          ? Math.min(1, Math.max(0, value.volume))
          : defaultPreferences.volume,
      },
      error: '',
    }
  } catch {
    return { preferences: defaultPreferences, error: 'Saved voice settings could not be read. Defaults are being used.' }
  }
}

function claimAutomaticPlayback(userId: string) {
  const key = `vester-daily-motivation-played:${userId}`
  if (attemptedAutoPlayback.has(key)) return false
  try {
    if (sessionStorage.getItem(key) === '1') {
      attemptedAutoPlayback.add(key)
      return false
    }
    sessionStorage.setItem(key, '1')
  } catch {
    // Keep once-per-tab behavior in memory when session storage is unavailable.
  }
  attemptedAutoPlayback.add(key)
  return true
}

export function DailyMotivation({
  user,
  tasks,
  attempts,
  ready,
  canAutoPlay,
}: {
  user: MotivationUser
  tasks: MotivationTask[]
  attempts: MotivationAttempt[]
  ready: boolean
  canAutoPlay: boolean
}) {
  const initialPreferences = useMemo(() => readPreferences(user.id), [user.id])
  const [preferences, setPreferences] = useState(initialPreferences.preferences)
  const [status, setStatus] = useState(initialPreferences.error)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voicesLoaded, setVoicesLoaded] = useState(false)
  const [returning, setReturning] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [visible, setVisible] = useState(document.visibilityState === 'visible')
  const activeUtterance = useRef<SpeechSynthesisUtterance | null>(null)
  const playbackTimer = useRef<number | null>(null)
  const stopSpeechRef = useRef<() => void>(() => {})
  const sessionReturnChecked = useRef(false)
  const message = chooseDailyMotivation({
    displayName: user.displayName,
    language: preferences.language,
    tasks,
    attempts,
    returning,
  })
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window
  const languageVoices = voices.filter((voice) =>
    voice.lang.toLowerCase().startsWith(preferences.language === 'sw' ? 'sw' : 'en'))
  const selectedVoice = languageVoices.find((voice) => voice.voiceURI === preferences.voiceURI)
    || languageVoices.find((voice) => voice.localService)
    || languageVoices.find((voice) => voice.default)
    || languageVoices[0]
  const selectedVoiceUnavailable = Boolean(preferences.voiceURI)
    && !languageVoices.some((voice) => voice.voiceURI === preferences.voiceURI)
  const missingSwahiliVoice = preferences.language === 'sw' && voicesLoaded && voices.length > 0 && !languageVoices.length

  useEffect(() => {
    setPreferences(initialPreferences.preferences)
    if (initialPreferences.error) setStatus(initialPreferences.error)
  }, [initialPreferences])

  useEffect(() => {
    if (sessionReturnChecked.current) return
    sessionReturnChecked.current = true
    let isReturning = false
    const sessionKey = `vester-daily-motivation-session:${user.id}`
    const lastVisitKey = `vester-daily-motivation-last-visit:${user.id}`
    try {
      const sessionValue = sessionStorage.getItem(sessionKey)
      if (sessionValue !== null) {
        isReturning = sessionValue === 'returning'
      } else {
        isReturning = Boolean(localStorage.getItem(lastVisitKey))
        sessionStorage.setItem(sessionKey, isReturning ? 'returning' : 'new')
        localStorage.setItem(lastVisitKey, new Date().toISOString())
      }
    } catch (error) {
      console.error('Could not save the daily motivation session marker:', error)
      setStatus('This browser could not save session preferences. Your message is still available.')
    }
    setReturning(isReturning)
  }, [user.id])

  useEffect(() => {
    if (!speechSupported) return
    const synthesis = window.speechSynthesis
    const updateVoices = () => {
      setVoices(synthesis.getVoices())
      setVoicesLoaded(true)
    }
    updateVoices()
    synthesis.addEventListener('voiceschanged', updateVoices)
    return () => synthesis.removeEventListener('voiceschanged', updateVoices)
  }, [speechSupported])

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine)
    const updateVisibility = () => {
      const isVisible = document.visibilityState === 'visible'
      setVisible(isVisible)
      if (!isVisible) stopSpeechRef.current()
    }
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  const stopSpeech = () => {
    const utterance = activeUtterance.current
    if (!utterance) return
    activeUtterance.current = null
    if (playbackTimer.current !== null) window.clearTimeout(playbackTimer.current)
    playbackTimer.current = null
    window.speechSynthesis.cancel()
    setIsPlaying(false)
  }
  stopSpeechRef.current = stopSpeech

  useEffect(() => {
    return () => stopSpeechRef.current()
  }, [])

  const updatePreferences = (updates: Partial<MotivationPreferences>) => {
    const next = { ...preferences, ...updates }
    setPreferences(next)
    try {
      localStorage.setItem(preferenceKey(user.id), JSON.stringify(next))
      setStatus('')
    } catch (error) {
      console.error('Could not save daily motivation preferences:', error)
      setStatus('Your browser could not save this voice setting. It will reset when you reopen Vester.')
    }
  }

  const playMessage = () => {
    if (!speechSupported) {
      setStatus('Audio playback is not supported in this browser. You can still read your message above.')
      return
    }
    if (preferences.muted) {
      setStatus('Motivation audio is muted. Unmute it to listen.')
      return
    }
    const synthesis = window.speechSynthesis
    if (synthesis.speaking || synthesis.pending) {
      if (!activeUtterance.current) {
        setStatus('Another voice message is active. Try again when it has finished.')
        return
      }
      synthesis.cancel()
      activeUtterance.current = null
      if (playbackTimer.current !== null) window.clearTimeout(playbackTimer.current)
      playbackTimer.current = null
    }
    if (missingSwahiliVoice) {
      setStatus('A Kiswahili voice is not installed on this device. The Kiswahili message is available as text.')
      return
    }
    if (!online && (!selectedVoice || !selectedVoice.localService)) {
      setStatus('This voice may need internet. Choose an on-device voice or read the message offline.')
      return
    }

    const utterance = new SpeechSynthesisUtterance(message.text)
    utterance.lang = selectedVoice?.lang || (preferences.language === 'sw' ? 'sw-KE' : 'en-US')
    utterance.rate = 0.96
    utterance.pitch = 1.04
    utterance.volume = preferences.volume
    if (selectedVoice) utterance.voice = selectedVoice
    activeUtterance.current = utterance
    setStatus('Starting your Vester message…')
    const started = { value: false }
    utterance.onstart = () => {
      if (activeUtterance.current !== utterance) return
      started.value = true
      if (playbackTimer.current !== null) window.clearTimeout(playbackTimer.current)
      playbackTimer.current = null
      setIsPlaying(true)
      setHasPlayed(true)
      setStatus('Vester is speaking.')
    }
    utterance.onend = () => {
      if (activeUtterance.current !== utterance) return
      activeUtterance.current = null
      if (playbackTimer.current !== null) window.clearTimeout(playbackTimer.current)
      playbackTimer.current = null
      setIsPlaying(false)
      setStatus('Your message has finished.')
    }
    utterance.onerror = (event) => {
      if (activeUtterance.current !== utterance) return
      activeUtterance.current = null
      if (playbackTimer.current !== null) window.clearTimeout(playbackTimer.current)
      playbackTimer.current = null
      setIsPlaying(false)
      if (event.error !== 'canceled') {
        setStatus('Audio could not start. Press Play to try again, or read the message above.')
      }
    }
    try {
      if (synthesis.paused) synthesis.resume()
      synthesis.speak(utterance)
      playbackTimer.current = window.setTimeout(() => {
        if (activeUtterance.current !== utterance || started.value) return
        activeUtterance.current = null
        synthesis.cancel()
        setIsPlaying(false)
        setStatus('Audio did not start. Press Play to listen, or read the message above.')
      }, 8000)
    } catch (error) {
      activeUtterance.current = null
      console.error('Could not start daily motivation audio:', error)
      setIsPlaying(false)
      setStatus('Audio could not start. Press Play to try again, or read the message above.')
    }
  }

  useEffect(() => {
    if (!shouldAutoPlayMotivation({
      enabled: preferences.autoPlay,
      ready: ready && canAutoPlay,
      visible,
      canPlay: speechSupported,
      alreadyAttempted: false,
      otherAudioActive: speechSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending),
    })) {
      return
    }
    if (!claimAutomaticPlayback(user.id)) return
    if (preferences.muted) {
      setStatus('Automatic motivation is muted. Press Unmute and Play whenever you are ready.')
      return
    }
    playMessage()
  }, [preferences.autoPlay, preferences.muted, ready, canAutoPlay, speechSupported, visible, user.id, message.text])

  const toggleMute = () => {
    const muted = !preferences.muted
    if (muted) stopSpeech()
    updatePreferences({ muted })
  }
  const changeLanguage = (language: MotivationLanguage) => {
    stopSpeech()
    updatePreferences({ language, voiceURI: '' })
  }
  const voiceOptions = languageVoices.map((voice) => ({
    value: voice.voiceURI,
    label: `${voice.name} (${voice.lang}) · ${voice.localService ? 'on-device' : 'may use internet'}`,
  }))

  return <section className="daily-motivation panel" aria-labelledby="daily-motivation-title">
    <div className="daily-motivation-icon" aria-hidden="true"><Sparkles size={18} /></div>
    <div className="daily-motivation-main">
      <div className="daily-motivation-heading">
        <div><span className="eyebrow">VESTER DAILY MOTIVATION · THE VOICE OF EXCELLENCE</span><h2 id="daily-motivation-title">A thought for your learning day</h2></div>
      </div>
      <p className="daily-motivation-message">{message.text}</p>
      <div className="daily-motivation-actions">
        <button type="button" className="daily-motivation-play" onClick={isPlaying ? stopSpeech : playMessage} disabled={!speechSupported || preferences.muted || missingSwahiliVoice}>
          {isPlaying ? <><Pause size={15} /> Stop speaking</> : hasPlayed ? <><RotateCcw size={15} /> Replay message</> : <><Play size={15} /> Play message</>}
        </button>
        <button type="button" className="daily-motivation-toggle" onClick={toggleMute} aria-pressed={preferences.muted} aria-label={preferences.muted ? 'Unmute motivation voice' : 'Mute motivation voice'}>
          {preferences.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          {preferences.muted ? 'Unmute' : 'Mute'}
        </button>
        <details className="daily-motivation-settings">
          <summary><Settings2 size={14} /> Voice settings</summary>
          <div className="daily-motivation-settings-panel">
            <label className="daily-motivation-autoplay"><span><strong>Automatic playback</strong><small>Speak once when you open your dashboard in a new session.</small></span><input type="checkbox" checked={preferences.autoPlay} onChange={(event) => updatePreferences({ autoPlay: event.target.checked })} /></label>
            <label>Language<select value={preferences.language} onChange={(event) => changeLanguage(event.target.value as MotivationLanguage)}><option value="en">English</option><option value="sw">Kiswahili</option></select></label>
            <label>Voice<select value={selectedVoice?.voiceURI || ''} onChange={(event) => updatePreferences({ voiceURI: event.target.value })}>
              <option value="">Automatic device voice</option>
              {selectedVoiceUnavailable && <option value={preferences.voiceURI}>Saved voice unavailable</option>}
              {voiceOptions.map((voice) => <option value={voice.value} key={voice.value}>{voice.label}</option>)}
            </select></label>
            <label className="daily-motivation-volume">Volume <span>{Math.round(preferences.volume * 100)}%</span><input type="range" min="0" max="1" step="0.05" value={preferences.volume} onChange={(event) => updatePreferences({ volume: Number(event.target.value) })} /></label>
            <small className="daily-motivation-offline-note">The message text is part of Vester’s offline app bundle. Audio uses your device’s speech voice; it works offline when that voice is installed on-device.</small>
          </div>
        </details>
      </div>
      <p className="daily-motivation-status" aria-live="polite">{status || (!speechSupported
        ? 'Audio is unavailable in this browser; your message is here to read.'
        : missingSwahiliVoice
          ? 'No Kiswahili voice is installed on this device; the message remains available as text.'
          : !online && (!selectedVoice || !selectedVoice.localService)
            ? 'The selected voice may need internet. Choose an on-device voice for offline listening.'
            : selectedVoice
              ? `Voice: ${selectedVoice.name}${selectedVoice.localService ? ' · on-device' : ' · may need internet'}`
              : 'Uses a voice available on your device. If autoplay is blocked, press Play.')}</p>
    </div>
  </section>
}
