import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  ArrowLeft, Brain, CalendarDays, Camera, Check, Mic, MicOff, Send, ShieldCheck, Users, Volume2, X,
} from 'lucide-react'

type AiApi = <T,>(path: string, init?: RequestInit) => Promise<T>
type ClassroomRole = 'student' | 'teacher' | 'lecturer' | 'tutor'
type ClassroomSession = {
  id: string
  classroom_id: string
  class_id: string | null
  created_by: string
  assigned_by: string | null
  title: string
  topic: string
  starts_at: string
  duration_minutes: number
  status: 'scheduled' | 'live' | 'completed' | 'cancelled'
  classroom_status: string
  class_name?: string
  conversation_id?: string | null
  learner_count: number
  learners_joined: number
}
type ClassOption = { id: string; name: string; academic_level: string; institution_name: string }
type TutorMessage = { id: string; role: 'user' | 'assistant'; content: string; imageUrl?: string; created_at?: string }
type SpeechResult = { transcript: string }
type SpeechEvent = { results: ArrayLike<ArrayLike<SpeechResult>> }
type SpeechRecognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognition
  webkitSpeechRecognition?: new () => SpeechRecognition
}

const VirtualWhiteboard = lazy(async () => {
  const module = await import('./VirtualWhiteboard')
  return { default: module.VirtualWhiteboard }
})

const request = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})

const localDateTimeValue = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

const prepareLessonImage = async (file: File) => {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image to share with Vester.')
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser cannot prepare the image.')
    for (const longestEdge of [1400, 1000, 720, 480]) {
      const scale = Math.min(1, longestEdge / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
        if (result) resolve(result)
        else reject(new Error('The image could not be compressed.'))
      }, 'image/jpeg', 0.72))
      if (blob.size <= 512 * 1024) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The image could not be prepared.'))
          reader.onerror = () => reject(new Error('The image could not be prepared.'))
          reader.readAsDataURL(blob)
        })
      }
    }
  } finally {
    bitmap.close()
  }
  throw new Error('This image is too large after compression. Choose a smaller image.')
}

export function AiClassroomPage({
  api,
  userId,
  role,
  onNotify,
}: {
  api: AiApi
  userId: string
  role: ClassroomRole
  onNotify: (message: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const isTeacher = role !== 'student'
  const [sessions, setSessions] = useState<ClassroomSession[]>([])
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [classId, setClassId] = useState('')
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  const [startsAt, setStartsAt] = useState(() => localDateTimeValue(new Date(Date.now() + 60 * 60_000)))
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [activeSession, setActiveSession] = useState<ClassroomSession | null>(null)
  const [conversationId, setConversationId] = useState('')
  const [messages, setMessages] = useState<TutorMessage[]>([])
  const [draft, setDraft] = useState('')
  const [attachedImage, setAttachedImage] = useState('')
  const [busy, setBusy] = useState(false)
  const [imageLoading, setImageLoading] = useState(false)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const imageInput = useRef<HTMLInputElement>(null)
  const messagesContainer = useRef<HTMLDivElement>(null)
  const shouldAutoScroll = useRef(true)
  const recognition = useRef<SpeechRecognition | null>(null)

  const loadSessions = useCallback(async () => {
    try {
      const result = await api<{ sessions: ClassroomSession[] }>('/ai-classrooms')
      setSessions(result.sessions)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load Vester AI classes.')
    } finally {
      setLoading(false)
    }
  }, [api])

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const [sessionResult, classResult] = await Promise.all([
          api<{ sessions: ClassroomSession[] }>('/ai-classrooms'),
          isTeacher ? api<{ classes: ClassOption[] }>('/teacher/classes') : Promise.resolve({ classes: [] }),
        ])
        if (!active) return
        setSessions(sessionResult.sessions)
        setClasses(classResult.classes)
        setClassId((current) => classResult.classes.some((item) => item.id === current)
          ? current
          : classResult.classes[0]?.id || '')
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load Vester AI classes.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [api, isTeacher])

  useEffect(() => {
    const timer = window.setInterval(() => { void loadSessions() }, 20_000)
    return () => window.clearInterval(timer)
  }, [loadSessions])

  useEffect(() => {
    const container = messagesContainer.current
    if (container && shouldAutoScroll.current) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
    }
  }, [messages, busy])

  useEffect(() => () => {
    recognition.current?.stop()
    window.speechSynthesis?.cancel()
  }, [])

  const schedule = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    try {
      await api('/ai-classrooms', request('POST', {
        title,
        topic,
        startsAt: new Date(startsAt).toISOString(),
        durationMinutes,
        ...(isTeacher ? { classId } : {}),
      }))
      setTitle('')
      setTopic('')
      await loadSessions()
      onNotify(isTeacher ? 'Vester AI class scheduled and assigned to your class.' : 'Your Vester AI lesson is scheduled.', 'success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not schedule this Vester AI class.')
    } finally {
      setSubmitting(false)
    }
  }

  const openSession = async (session: ClassroomSession) => {
    setBusy(true)
    setError('')
    try {
      let updated = session
      if (session.status === 'scheduled') {
        const isOwner = session.created_by === userId
        if (!isOwner && !isTeacher) {
          setError('Your teacher needs to start this assigned class before you can join.')
          return
        }
        const result = await api<{ session: ClassroomSession }>(`/ai-classrooms/${session.id}`, request('PATCH', { status: 'live' }))
        updated = { ...session, ...result.session, classroom_status: 'live' }
        setSessions((current) => current.map((item) => item.id === session.id ? updated : item))
      } else if (session.status !== 'live') {
        setError('This Vester AI class has ended.')
        return
      } else if (!isTeacher) {
        await api(`/ai-classrooms/${session.id}`, request('PATCH', { action: 'join' }))
      }
      let currentConversationId = updated.conversation_id || ''
      let currentMessages: TutorMessage[] = []
      if (!currentConversationId) {
        const result = await api<{ conversation: { id: string } }>('/conversations', request('POST'))
        currentConversationId = result.conversation.id
        await api(`/ai-classrooms/${session.id}`, request('PATCH', { conversationId: currentConversationId }))
      } else {
        const result = await api<{ messages: TutorMessage[] }>(`/conversations/${currentConversationId}`)
        currentMessages = result.messages
      }
      setActiveSession(updated)
      setConversationId(currentConversationId)
      setMessages(currentMessages)
      shouldAutoScroll.current = true
      if (!currentMessages.length) {
        const opener = `I am starting my scheduled Vester AI lesson: "${session.title}". Topic: ${session.topic}. Please teach this interactively in short steps, use the classroom whiteboard when helpful, ask me questions and wait for my attempts, then gently correct mistakes. Start by greeting me and checking what I already know.`
        await sendTutorMessage(currentConversationId, opener, '', true)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not open this Vester AI class.')
    } finally {
      setBusy(false)
    }
  }

  const sendTutorMessage = async (targetConversationId: string, content: string, imageDataUrl: string, speakReply: boolean) => {
    setBusy(true)
    try {
      const result = await api<{ userMessage: TutorMessage; assistantMessage: TutorMessage }>(
        `/conversations/${targetConversationId}/messages`,
        request('POST', { content, imageDataUrl: imageDataUrl || undefined }),
      )
      setMessages((current) => [...current.filter((message) => !message.id.startsWith('draft-')), result.userMessage, result.assistantMessage])
      shouldAutoScroll.current = true
      if (speakReply && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(result.assistantMessage.content)
        utterance.onstart = () => setSpeaking(true)
        utterance.onend = () => setSpeaking(false)
        utterance.onerror = () => setSpeaking(false)
        window.speechSynthesis.speak(utterance)
      }
    } catch (reason) {
      setMessages((current) => current.filter((message) => !message.id.startsWith('draft-')))
      throw reason
    } finally {
      setBusy(false)
    }
  }

  const submitMessage = async (event: FormEvent) => {
    event.preventDefault()
    const content = draft.trim() || (attachedImage ? 'Please look at my work and help me find any mistakes.' : '')
    if (!content || !conversationId || busy || imageLoading) return
    const imageDataUrl = attachedImage
    setDraft('')
    setAttachedImage('')
    shouldAutoScroll.current = true
    setMessages((current) => [...current, {
      id: `draft-${Date.now()}`,
      role: 'user',
      content,
      imageUrl: imageDataUrl || undefined,
    }])
    try {
      await sendTutorMessage(conversationId, content, imageDataUrl, true)
    } catch (reason) {
      setDraft(content)
      setAttachedImage(imageDataUrl)
      onNotify(reason instanceof Error ? reason.message : 'Vester could not answer this question.', 'error')
    }
  }

  const chooseImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImageLoading(true)
    try {
      setAttachedImage(await prepareLessonImage(file))
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : 'Could not prepare that image.', 'error')
    } finally {
      setImageLoading(false)
    }
  }

  const toggleMicrophone = () => {
    if (listening) {
      recognition.current?.stop()
      setListening(false)
      return
    }
    const Constructor = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition
    if (!Constructor) {
      onNotify('Speech input is not supported in this browser. You can still type your question.', 'error')
      return
    }
    const instance = new Constructor()
    recognition.current = instance
    instance.lang = navigator.language || 'en-US'
    instance.continuous = false
    instance.interimResults = false
    instance.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript
      if (transcript) {
        void sendLearnerTurn(transcript, attachedImage)
      }
    }
    instance.onerror = (event) => {
      setListening(false)
      if (event.error !== 'no-speech') onNotify(`Microphone issue: ${event.error}. Check browser permissions and try again.`, 'error')
    }
    instance.onend = () => setListening(false)
    try {
      instance.start()
      setListening(true)
    } catch {
      onNotify('The microphone could not be started. Check browser permissions and try again.', 'error')
    }
  }

  const sendLearnerTurn = async (content: string, imageDataUrl: string) => {
    if (!conversationId || busy) return
    setDraft('')
    setAttachedImage('')
    shouldAutoScroll.current = true
    setMessages((current) => [...current, {
      id: `draft-${Date.now()}`,
      role: 'user',
      content,
      imageUrl: imageDataUrl || undefined,
    }])
    try {
      await sendTutorMessage(conversationId, content, imageDataUrl, true)
    } catch (reason) {
      setDraft(content)
      setAttachedImage(imageDataUrl)
      onNotify(reason instanceof Error ? reason.message : 'Vester could not answer this question.', 'error')
    }
  }

  const leaveSession = async () => {
    if (activeSession && !isTeacher) {
      try {
        await api(`/ai-classrooms/${activeSession.id}`, request('PATCH', { action: 'leave' }))
      } catch (reason) {
        onNotify(reason instanceof Error ? reason.message : 'Could not leave the classroom cleanly.', 'error')
      }
    }
    window.speechSynthesis?.cancel()
    setSpeaking(false)
    setActiveSession(null)
    setConversationId('')
    setMessages([])
    void loadSessions()
  }

  const endSession = async () => {
    if (!activeSession) return
    try {
      await api(`/ai-classrooms/${activeSession.id}`, request('PATCH', { status: 'completed' }))
      onNotify('Vester AI class ended.', 'success')
      await loadSessions()
      await leaveSession()
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : 'Could not end the Vester AI class.', 'error')
    }
  }

  const sortedSessions = [...sessions].sort((left, right) => new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime())

  if (activeSession) {
    return <section className="ai-classroom-page">
      <header className="ai-classroom-heading">
        <button className="ai-classroom-back" onClick={() => void leaveSession()}><ArrowLeft size={16} /> Class schedule</button>
        <div><span className="eyebrow">VESTER AI CLASSROOM</span><h1>{activeSession.title}</h1><p>{activeSession.topic}</p></div>
        {(isTeacher && activeSession.class_id && activeSession.assigned_by === userId)
          || (!activeSession.class_id && activeSession.created_by === userId)
          ? <button className="button-secondary" onClick={() => void endSession()}>End class <X size={14} /></button>
          : null}
      </header>
      <div className="ai-classroom-live-grid">
        <section className="panel ai-classroom-teacher">
          <div className={`ai-classroom-avatar ${speaking || busy ? 'ai-classroom-avatar-active' : ''}`}>
            <img src="/robot.svg" alt="Vester AI tutor" />
            <span className="ai-classroom-avatar-orbit" />
          </div>
          <span className="eyebrow">{speaking ? 'VESTER IS SPEAKING' : busy ? 'VESTER IS THINKING' : 'READY TO TEACH'}</span>
          <h2>Vester AI</h2>
          <p>{speaking ? 'Vester is explaining the lesson.' : listening ? 'Listening to your question…' : 'Ask a question, explain your thinking, or show your work for feedback.'}</p>
          <div className="ai-classroom-privacy"><ShieldCheck size={14} /> Images are shared only when you choose to capture or upload them. This lesson is not recorded.</div>
        </section>
        <section className="panel ai-classroom-board">
          <div className="ai-classroom-section-title"><div><span className="eyebrow">SHARED WHITEBOARD</span><h2>Work it out together</h2></div><Brain size={18} /></div>
          <Suspense fallback={<div className="ai-classroom-loading">Opening the lesson board…</div>}>
            <VirtualWhiteboard api={api} classroomId={activeSession.classroom_id} onNotify={onNotify} />
          </Suspense>
        </section>
      </div>
      <section className="panel ai-classroom-conversation">
        <div className="ai-classroom-section-title"><div><span className="eyebrow">YOUR PRIVATE TUTORING CONVERSATION</span><h2>Learn by doing</h2></div><Volume2 size={17} /></div>
        <div
          className="ai-classroom-messages"
          ref={messagesContainer}
          onScroll={(event) => {
            const element = event.currentTarget
            shouldAutoScroll.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
          }}
        >
          {!messages.length && <div className="ai-classroom-empty">Vester is preparing your first lesson prompt…</div>}
          {messages.map((message) => <article key={message.id} className={`ai-classroom-message ${message.role === 'user' ? 'ai-classroom-message-user' : ''}`}>
            <strong>{message.role === 'user' ? 'You' : 'Vester AI'}</strong>
            <p>{message.content}</p>
            {message.imageUrl && <img src={message.imageUrl} alt="Work shared with Vester AI" />}
          </article>)}
          {busy && <div className="ai-classroom-empty" role="status">Vester is preparing a response…</div>}
        </div>
        <form id="ai-classroom-composer" className="ai-classroom-composer" onSubmit={(event) => void submitMessage(event)}>
          <input ref={imageInput} type="file" accept="image/*" capture="environment" hidden onChange={(event) => void chooseImage(event)} />
          {attachedImage && <div className="ai-classroom-image-preview"><img src={attachedImage} alt="Preview of work to share" /><button type="button" onClick={() => setAttachedImage('')} aria-label="Remove image"><X size={14} /></button></div>}
          <button type="button" onClick={() => imageInput.current?.click()} disabled={busy || imageLoading} title="Take or upload a photo of your work"><Camera size={17} /></button>
          <button type="button" onClick={toggleMicrophone} className={listening ? 'ai-classroom-mic-active' : ''} title={listening ? 'Stop listening' : 'Ask Vester by voice'} aria-label={listening ? 'Stop microphone' : 'Ask Vester by voice'}>{listening ? <MicOff size={17} /> : <Mic size={17} />}</button>
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} placeholder="Explain your answer or ask Vester a question…" rows={1} disabled={busy} />
          <button type="submit" className="ai-classroom-send" disabled={busy || imageLoading || (!draft.trim() && !attachedImage)} aria-label="Send to Vester"><Send size={16} /></button>
        </form>
        <div className="ai-classroom-composer-footer"><span>Enter to send · Shift + Enter for a new line</span>{activeSession.class_name && <span><Users size={13} /> {activeSession.class_name}</span>}</div>
      </section>
    </section>
  }

  return <section className="ai-classroom-page">
    <header className="ai-classroom-heading">
      <div><span className="eyebrow">INTERACTIVE VESTER AI LEARNING</span><h1>AI classroom</h1><p>Schedule a guided lesson, talk through your thinking, share a photo of your work, and use a collaborative whiteboard.</p></div>
      <img className="ai-classroom-heading-robot" src="/robot.svg" alt="" />
    </header>
    <section className="panel ai-classroom-notice"><ShieldCheck size={17} /><span>Voice input and speech use your browser. The AI tutor uses the configured Vester/OpenAI service. Camera images are sent only when you capture or upload them; sessions are not recorded.</span></section>
    {error && <div className="form-alert" role="alert">{error}</div>}
    <section className="panel ai-classroom-scheduler">
      <div className="ai-classroom-section-title"><div><span className="eyebrow">{isTeacher ? 'TEACHER CLASS ASSIGNMENT' : 'PLAN A STUDY SESSION'}</span><h2>{isTeacher ? 'Schedule Vester AI for your class' : 'Schedule a lesson with Vester'}</h2></div><CalendarDays size={18} /></div>
      <form className="ai-classroom-form" onSubmit={(event) => void schedule(event)}>
        {isTeacher && <label>Class<select required value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Choose a class</option>{classes.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.institution_name}</option>)}</select></label>}
        <label>Lesson title<input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Understanding quadratic equations" /></label>
        <label className="ai-classroom-topic">Topic or learning goal<textarea required maxLength={1000} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="What should Vester teach? Include the concept, level, or skills to practise." /></label>
        <label>Starts at<input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
        <label>Duration<select value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))}><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={45}>45 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option><option value={120}>120 minutes</option></select></label>
        <button type="submit" disabled={submitting || (isTeacher && !classId)}>{submitting ? 'Scheduling…' : 'Schedule AI class'} <CalendarDays size={15} /></button>
      </form>
      {isTeacher && !classes.length && !loading && <p className="ai-classroom-empty">You need an assigned class before scheduling a class-wide AI lesson.</p>}
    </section>
    <section className="panel ai-classroom-schedule-list">
      <div className="ai-classroom-section-title"><div><span className="eyebrow">{isTeacher ? 'YOUR CLASS SESSIONS' : 'YOUR SCHEDULE'}</span><h2>{isTeacher ? 'Assigned Vester AI classes' : 'Upcoming Vester AI lessons'}</h2></div><CalendarDays size={18} /></div>
      {loading ? <div className="ai-classroom-empty">Loading your AI classroom schedule…</div> : sortedSessions.length ? sortedSessions.map((session) => {
        const canStart = session.status === 'scheduled'
          && (session.created_by === userId || (isTeacher && session.assigned_by === userId))
        const canJoin = session.status === 'live' || canStart
        return <article className="ai-classroom-session-row" key={session.id}>
          <div className="ai-classroom-session-date"><strong>{new Date(session.starts_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</strong><small>{new Date(session.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></div>
          <div className="ai-classroom-session-copy"><strong>{session.title}</strong><span>{session.topic}</span><small>{session.class_name ? `${session.class_name} · ` : ''}{session.duration_minutes} min{isTeacher && session.class_id ? ` · ${session.learners_joined}/${session.learner_count} learners joined` : ''}</small></div>
          <span className={`ai-classroom-status ai-classroom-status-${session.status}`}>{session.status}</span>
          {canJoin
            ? <button className="button-secondary" onClick={() => void openSession(session)} disabled={busy}>{session.status === 'live' ? 'Join class' : 'Start class'} <Check size={14} /></button>
            : <span className="ai-classroom-session-wait">{session.status === 'scheduled' ? 'Waiting for class to open' : 'Session ended'}</span>}
        </article>
      }) : <div className="ai-classroom-empty">{isTeacher ? 'No Vester AI classes scheduled. Schedule one for an assigned class above.' : 'No Vester AI lessons scheduled yet. Create one above to get started.'}</div>}
    </section>
  </section>
}
