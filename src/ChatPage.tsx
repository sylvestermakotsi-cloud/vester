import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDown, Bell, Brain, Check, CheckCheck, FilePlus2, Headphones, MessageCircle, Mic, MicOff, MoreHorizontal,
  Phone, Plus, Search, Send, Trash2, UserPlus, Users, Video, VideoOff, Volume2, VolumeX, X,
} from 'lucide-react'

type ChatApi = <T,>(path: string, init?: RequestInit) => Promise<T>
type ChatPerson = { id: string; display_name: string; role: string; institution_name: string }
type ChatMessage = {
  sequence: number; id: string; sender_id: string; sender_name: string; content: string; created_at: string
  attachment_id?: string; attachment_name?: string; attachment_type?: string; attachment_size?: number
  read_count?: number; recipient_count?: number
}
type ChatParticipant = { id: string; display_name: string; role?: string }
type ChatRoom = {
  id: string; title: string; room_type: 'direct' | 'group'; ai_enabled?: number; preview?: string; last_message_at?: string
  last_message_id?: string; last_sender_id?: string; last_sender_name?: string
  unread: number; call_active: number; participants: ChatParticipant[]
}
type CallSignal = { id: number; sender_id: string; type: 'offer' | 'answer' | 'candidate' | 'hangup'; payload: RTCSessionDescriptionInit | RTCIceCandidateInit }

const roleName = (role?: string) => ['teacher', 'lecturer', 'tutor'].includes(role || '') ? 'Teacher' : 'Classmate'
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'S'
const clockTime = (date: string) => new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function ChatPage({ api, userId, onError, showNotification }: { api: ChatApi; userId: string; onError: (message: string) => void; showNotification: (title: string, options: NotificationOptions) => Promise<void> }) {
  const [rooms, setRooms] = useState<ChatRoom[]>([])
  const [people, setPeople] = useState<ChatPerson[]>([])
  const [activeRoomId, setActiveRoomId] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState('')
  const [roomFilter, setRoomFilter] = useState<'all' | 'unread'>('all')
  const [error, setError] = useState('')
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [chatModalMode, setChatModalMode] = useState<'new' | 'add' | null>(null)
  const [selectedPeople, setSelectedPeople] = useState<string[]>([])
  const [groupTitle, setGroupTitle] = useState('')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    'Notification' in window ? Notification.permission : 'unsupported')
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [callRoomId, setCallRoomId] = useState('')
  const [callParticipants, setCallParticipants] = useState<ChatParticipant[]>([])
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({})
  const [micEnabled, setMicEnabled] = useState(true)
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const [callRelayAvailable, setCallRelayAvailable] = useState(true)
  const messageList = useRef<HTMLDivElement>(null)
  const shouldAutoScroll = useRef(true)
  const messageCursor = useRef(0)
  const seenMessageIds = useRef(new Set<string>())
  const initializedRooms = useRef(false)
  const seenRoomMessageIds = useRef(new Set<string>())
  const messagePollActive = useRef(false)
  const signalCursor = useRef(0)
  const signalPollActive = useRef(false)
  const localStream = useRef<MediaStream | null>(null)
  const audioContext = useRef<AudioContext | null>(null)
  const iceConfiguration = useRef<RTCConfiguration>({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
  const callRoom = useRef('')
  const peerConnections = useRef(new Map<string, RTCPeerConnection>())
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>())
  const recorder = useRef<MediaRecorder | null>(null)
  const recorderStream = useRef<MediaStream | null>(null)
  const recordChunks = useRef<BlobPart[]>([])
  const discardRecording = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const activeRoom = rooms.find((room) => room.id === activeRoomId)
  callRoom.current = callRoomId
  const playNotificationSound = useCallback(() => {
    if (!soundEnabled || !window.AudioContext) return
    try {
      const context = audioContext.current || new window.AudioContext()
      audioContext.current = context
      const play = () => {
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.frequency.setValueAtTime(740, context.currentTime)
        gain.gain.setValueAtTime(0.055, context.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
        oscillator.start()
        oscillator.stop(context.currentTime + 0.12)
      }
      if (context.state === 'suspended') {
        void context.resume().then(play).catch(() => onError('Chat notification audio is blocked. Use the sound control to allow it.'))
      } else {
        play()
      }
    } catch {
      onError('Chat notification audio could not be started in this browser.')
    }
  }, [onError, soundEnabled])

  const toggleChatSound = () => {
    const enabled = !soundEnabled
    setSoundEnabled(enabled)
    if (!enabled || !window.AudioContext) return
    try {
      const context = audioContext.current || new window.AudioContext()
      audioContext.current = context
      void context.resume().catch(() => onError('Chat notification audio is blocked by this browser.'))
    } catch {
      onError('Chat notification audio could not be started in this browser.')
    }
  }

  const prepareChatSound = () => {
    if (!soundEnabled || audioContext.current || !window.AudioContext) return
    try {
      const context = new window.AudioContext()
      audioContext.current = context
      if (context.state === 'suspended') {
        void context.resume().catch(() => onError('Chat notification audio is blocked by this browser.'))
      }
    } catch {
      onError('Chat notification audio could not be started in this browser.')
    }
  }

  const loadRooms = useCallback(async () => {
    try {
      const result = await api<{ rooms: ChatRoom[] }>('/chat/rooms')
      if (initializedRooms.current) {
        const incomingRooms = result.rooms.filter((room) =>
          room.last_message_id
            && !seenRoomMessageIds.current.has(room.last_message_id)
            && room.last_sender_id !== userId)
        if (incomingRooms.length) {
          playNotificationSound()
          if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
            incomingRooms.forEach((room) => {
                void showNotification(room.last_sender_name || 'New message', {
                  body: room.preview || 'You have a new chat message.',
                  tag: `chat-${room.id}`,
                  data: { page: 'chats', roomId: room.id },
                }).catch((reason) => onError(reason instanceof Error ? reason.message : 'Could not show a chat notification.'))
            })
          }
        }
      }
      result.rooms.forEach((room) => {
        if (room.last_message_id) seenRoomMessageIds.current.add(room.last_message_id)
      })
      initializedRooms.current = true
      setRooms(result.rooms)
      setActiveRoomId((current) => current || result.rooms[0]?.id || '')
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your class chats.')
    } finally {
      setLoadingRooms(false)
    }
  }, [api, onError, playNotificationSound, userId])

  useEffect(() => {
    let active = true
    let serviceReady = false
    const initialize = async () => {
      try {
        const health = await api<{ features?: { communityChat?: boolean } }>('/health')
        if (health.features?.communityChat !== true) {
          throw new Error('The chat service is out of date. Restart the app server with “npm run dev” to apply the chat update, then reload this page.')
        }
        serviceReady = true
        const [roomResult, peopleResult] = await Promise.all([
          api<{ rooms: ChatRoom[] }>('/chat/rooms'),
          api<{ people: ChatPerson[] }>('/chat/people'),
        ])
        if (!active) return
        roomResult.rooms.forEach((room) => {
          if (room.last_message_id) seenRoomMessageIds.current.add(room.last_message_id)
        })
        initializedRooms.current = true
        setRooms(roomResult.rooms)
        setActiveRoomId((current) => current || roomResult.rooms[0]?.id || '')
        setPeople(peopleResult.people)
        setError('')
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not connect to the chat service.')
      } finally {
        if (active) setLoadingRooms(false)
      }
    }
    void initialize()
    const timer = window.setInterval(() => { if (serviceReady) void loadRooms() }, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [api, loadRooms])

  useEffect(() => {
    setMessages([])
    messageCursor.current = 0
    seenMessageIds.current.clear()
    shouldAutoScroll.current = true
    if (!activeRoomId) return
    let active = true
    const poll = async () => {
      if (messagePollActive.current) return
      messagePollActive.current = true
      try {
        const result = await api<{
          messages: ChatMessage[]
          receiptUpdates?: { message_id: string; read_count: number; recipient_count: number }[]
        }>(`/chat/rooms/${activeRoomId}/messages?after=${messageCursor.current}`)
        if (!active) return
        if (result.receiptUpdates?.length) {
          const receipts = new Map(result.receiptUpdates.map((receipt) => [receipt.message_id, receipt]))
          setMessages((current) => current.map((message) => {
            const receipt = receipts.get(message.id)
            return receipt ? { ...message, read_count: receipt.read_count, recipient_count: receipt.recipient_count } : message
          }))
        }
        if (result.messages.length) {
          messageCursor.current = Math.max(messageCursor.current, ...result.messages.map((message) => message.sequence))
          const additions = result.messages.filter((message) => !seenMessageIds.current.has(message.id))
          additions.forEach((message) => seenMessageIds.current.add(message.id))
          setMessages((current) => {
            const knownIds = new Set(current.map((message) => message.id))
            const unseen = result.messages.filter((message) => !knownIds.has(message.id))
            return unseen.length ? [...current, ...unseen] : current
          })
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not refresh chat messages.')
      } finally {
        messagePollActive.current = false
      }
    }
    void poll()
    const timer = window.setInterval(poll, 1800)
    return () => { active = false; window.clearInterval(timer) }
  }, [api, activeRoomId, userId])

  useEffect(() => {
    const list = messageList.current
    if (list && shouldAutoScroll.current) {
      list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
    }
  }, [messages])

  const requestDesktopNotifications = async () => {
    if (!('Notification' in window)) {
      setNotificationPermission('unsupported')
      onError('This browser does not support desktop notifications. In-app unread counts are still available.')
      return
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission
      setNotificationPermission(permission)
      if (permission !== 'granted') {
        onError(permission === 'denied'
          ? 'Desktop notifications are blocked. Allow them for this site in your browser settings.'
          : 'Desktop notifications were not enabled.')
        return
      }
      new Notification('Vester chat notifications are on', { body: 'You will be notified when a new chat message arrives.' })
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not enable desktop notifications.')
    }
  }

  const submitMessage = async () => {
    const content = draft.trim()
    if (!content || !activeRoomId || sending) return
    setSending(true)
    try {
      const result = await api<{ message: ChatMessage; aiMessage?: ChatMessage }>(`/chat/rooms/${activeRoomId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      })
      shouldAutoScroll.current = true
      setMessages((current) => current.some((message) => message.id === result.message.id)
        ? current.map((message) => message.id === result.message.id ? result.message : message)
        : [...current, result.message])
      if ('aiMessage' in result && result.aiMessage) {
        setMessages((current) => [...current, result.aiMessage as ChatMessage])
      }
      seenMessageIds.current.add(result.message.id)
      messageCursor.current = Math.max(messageCursor.current, result.message.sequence)
      setDraft('')
      void loadRooms()
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Your message could not be sent.')
    } finally {
      setSending(false)
    }
  }
  const sendMessage = (event: FormEvent) => {
    event.preventDefault()
    void submitMessage()
  }
  const deleteMessage = async (message: ChatMessage) => {
    try {
      await api(`/chat/rooms/${activeRoomId}/messages/${message.id}`, { method: 'DELETE' })
      setMessages((current) => current.filter((item) => item.id !== message.id))
      void loadRooms()
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not remove this message.')
    }
  }

  const addPeopleToChat = async () => {
    if (!activeRoomId || !selectedPeople.length || chatModalMode !== 'add') return
    try {
      await api(`/chat/rooms/${activeRoomId}/members`, {
        method: 'POST',
        body: JSON.stringify({ memberIds: selectedPeople }),
      })
      setChatModalMode(null)
      setSelectedPeople([])
      await loadRooms()
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not add people to this chat.')
    }
  }

  const uploadFile = async (file: File) => {
    if (!activeRoomId) return
    setSending(true)
    try {
      await api(`/chat/rooms/${activeRoomId}/attachments`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': file.name.replace(/[^\w .()\-]/g, '_'),
        },
        body: file,
      })
      messageCursor.current = 0
      await loadRooms()
      const result = await api<{ messages: ChatMessage[] }>(`/chat/rooms/${activeRoomId}/messages?after=0`)
      setMessages(result.messages)
      seenMessageIds.current = new Set(result.messages.map((message) => message.id))
      messageCursor.current = Math.max(0, ...result.messages.map((message) => message.sequence))
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'The attachment could not be shared.')
    } finally {
      setSending(false)
    }
  }

  const startNewChat = async () => {
    if (!selectedPeople.length || chatModalMode !== 'new') return
    try {
      const result = await api<{ room: ChatRoom }>('/chat/rooms', {
        method: 'POST',
        body: JSON.stringify({ memberIds: selectedPeople, title: groupTitle }),
      })
      setChatModalMode(null)
      setSelectedPeople([])
      setGroupTitle('')
      await loadRooms()
      setActiveRoomId(result.room.id)
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not start this chat.')
    }
  }

  const signal = useCallback(async (roomId: string, targetId: string, type: CallSignal['type'], payload: object) => {
    await api(`/chat/rooms/${roomId}/signals`, {
      method: 'POST',
      body: JSON.stringify({ targetId, type, payload }),
    })
  }, [api])

  const setupPeer = useCallback((roomId: string, peerId: string, offer: boolean) => {
    const existing = peerConnections.current.get(peerId)
    if (existing) return existing
    const connection = new RTCPeerConnection(iceConfiguration.current)
    const stream = localStream.current
    stream?.getTracks().forEach((track) => connection.addTrack(track, stream))
    connection.onicecandidate = (event) => {
      if (event.candidate) void signal(roomId, peerId, 'candidate', event.candidate.toJSON()).catch((reason) => onError(reason instanceof Error ? reason.message : 'Could not connect call media.'))
    }
    connection.ontrack = (event) => {
      const stream = event.streams[0]
      if (stream) setRemoteStreams((current) => ({ ...current, [peerId]: stream }))
    }
    connection.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(connection.connectionState)) {
        connection.close()
        peerConnections.current.delete(peerId)
        setRemoteStreams((current) => { const next = { ...current }; delete next[peerId]; return next })
      }
    }
    peerConnections.current.set(peerId, connection)
    if (offer) {
      void (async () => {
        try {
          const description = await connection.createOffer()
          await connection.setLocalDescription(description)
          await signal(roomId, peerId, 'offer', description)
        } catch (reason) {
          onError(reason instanceof Error ? reason.message : 'Could not start the group call.')
        }
      })()
    }
    return connection
  }, [onError, signal])

  useEffect(() => {
    if (!callRoomId) return
    let active = true
    const syncParticipants = async () => {
      try {
        const result = await api<{ participants: ChatParticipant[] }>(`/chat/rooms/${callRoomId}/call`, { method: 'POST' })
        if (!active) return
        setCallParticipants(result.participants)
        result.participants.forEach((participant) => {
          if (participant.id !== userId && userId.localeCompare(participant.id) < 0) setupPeer(callRoomId, participant.id, true)
        })
      } catch (reason) {
        if (active) onError(reason instanceof Error ? reason.message : 'Could not refresh group call participants.')
      }
    }
    const pollSignals = async () => {
      if (signalPollActive.current) return
      signalPollActive.current = true
      try {
        const result = await api<{ signals: CallSignal[] }>(`/chat/rooms/${callRoomId}/signals?after=${signalCursor.current}`)
        for (const item of result.signals) {
          const connection = setupPeer(callRoomId, item.sender_id, false)
          if (item.type === 'offer') {
            await connection.setRemoteDescription(item.payload as RTCSessionDescriptionInit)
            for (const candidate of pendingCandidates.current.get(item.sender_id) || []) await connection.addIceCandidate(candidate)
            pendingCandidates.current.delete(item.sender_id)
            const answer = await connection.createAnswer()
            await connection.setLocalDescription(answer)
            await signal(callRoomId, item.sender_id, 'answer', answer)
          } else if (item.type === 'answer') {
            await connection.setRemoteDescription(item.payload as RTCSessionDescriptionInit)
            for (const candidate of pendingCandidates.current.get(item.sender_id) || []) await connection.addIceCandidate(candidate)
            pendingCandidates.current.delete(item.sender_id)
          } else if (item.type === 'candidate') {
            const candidate = item.payload as RTCIceCandidateInit
            if (connection.remoteDescription) await connection.addIceCandidate(candidate)
            else pendingCandidates.current.set(item.sender_id, [...(pendingCandidates.current.get(item.sender_id) || []), candidate])
          } else if (item.type === 'hangup') {
            connection.close()
            peerConnections.current.delete(item.sender_id)
            setRemoteStreams((current) => { const next = { ...current }; delete next[item.sender_id]; return next })
          }
          signalCursor.current = Math.max(signalCursor.current, item.id)
        }
      } catch (reason) {
        if (active) onError(reason instanceof Error ? reason.message : 'The group call connection was interrupted.')
      } finally {
        signalPollActive.current = false
      }
    }
    signalCursor.current = 0
    void syncParticipants()
    void pollSignals()
    const participantTimer = window.setInterval(syncParticipants, 5000)
    const signalTimer = window.setInterval(pollSignals, 900)
    return () => {
      active = false
      window.clearInterval(participantTimer)
      window.clearInterval(signalTimer)
    }
  }, [api, callRoomId, onError, setupPeer, signal, userId])

  const startCall = async () => {
    if (!activeRoomId) return
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
        throw new Error('Group calling requires a supported browser and a secure connection (HTTPS or localhost).')
      }
      const ice = await api<{ iceServers: RTCIceServer[] }>('/chat/ice-config')
      iceConfiguration.current = { iceServers: ice.iceServers }
      setCallRelayAvailable(ice.iceServers.some((server) => {
        const urls = Array.isArray(server.urls) ? server.urls : [server.urls]
        return urls.some((url) => url.startsWith('turn:') || url.startsWith('turns:'))
      }))
      try {
        localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
        setCameraEnabled(true)
      } catch {
        localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
        setCameraEnabled(false)
      }
      setMicEnabled(true)
      const result = await api<{ active: boolean }>(`/chat/rooms/${activeRoomId}/call`, { method: 'POST' })
      if (!result.active) throw new Error('The group call could not be started.')
      setCallRoomId(activeRoomId)
    } catch (reason) {
      localStream.current?.getTracks().forEach((track) => track.stop())
      localStream.current = null
      onError(reason instanceof Error ? reason.message : 'Allow camera and microphone access to start a group call.')
    }
  }

  const leaveCall = async () => {
    const roomId = callRoomId
    peerConnections.current.forEach((connection, peerId) => {
      void signal(roomId, peerId, 'hangup', {}).catch((reason) => console.error('Could not notify a call participant:', reason))
      connection.close()
    })
    peerConnections.current.clear()
    pendingCandidates.current.clear()
    localStream.current?.getTracks().forEach((track) => track.stop())
    localStream.current = null
    setRemoteStreams({})
    setCallParticipants([])
    setCallRoomId('')
    try {
      await api(`/chat/rooms/${roomId}/call`, { method: 'DELETE' })
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : 'Could not leave the group call cleanly.')
    }
  }

  const toggleMic = () => {
    const enabled = !micEnabled
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = enabled })
    setMicEnabled(enabled)
  }
  const toggleCamera = () => {
    const enabled = !cameraEnabled
    localStream.current?.getVideoTracks().forEach((track) => { track.enabled = enabled })
    setCameraEnabled(enabled)
  }
  const toggleRecording = async () => {
    if (recording && recorder.current) {
      recorder.current.stop()
      setRecording(false)
      return
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Voice notes require a supported browser and microphone access.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recorderStream.current = stream
      recordChunks.current = []
      discardRecording.current = false
      const voiceRecorder = new MediaRecorder(stream)
      recorder.current = voiceRecorder
      voiceRecorder.ondataavailable = (event) => { if (event.data.size) recordChunks.current.push(event.data) }
      voiceRecorder.onstop = () => {
        recorderStream.current?.getTracks().forEach((track) => track.stop())
        recorderStream.current = null
        if (discardRecording.current) {
          discardRecording.current = false
          return
        }
        const file = new File(recordChunks.current, `Voice note ${new Date().toLocaleString()}.webm`, { type: voiceRecorder.mimeType || 'audio/webm' })
        void uploadFile(file)
      }
      voiceRecorder.start()
      setRecording(true)
    } catch (reason) {
      recorderStream.current?.getTracks().forEach((track) => track.stop())
      recorderStream.current = null
      onError(reason instanceof Error ? reason.message : 'Allow microphone access to record a voice note.')
    }
  }

  useEffect(() => () => {
    discardRecording.current = true
    recorder.current?.stop()
    recorderStream.current?.getTracks().forEach((track) => track.stop())
    localStream.current?.getTracks().forEach((track) => track.stop())
    peerConnections.current.forEach((connection) => connection.close())
    if (audioContext.current) {
      void audioContext.current.close().catch((reason) => console.error('Could not close chat notification audio:', reason))
      audioContext.current = null
    }
    if (callRoom.current) {
      void api(`/chat/rooms/${callRoom.current}/call`, { method: 'DELETE' })
        .catch((reason) => console.error('Could not end the study call during navigation:', reason))
    }
  }, [api])

  const visibleRooms = rooms.filter((room) => {
    const title = room.room_type === 'group'
      ? room.title
      : room.participants.find((participant) => participant.id !== userId)?.display_name || ''
    return (roomFilter === 'all' || room.unread > 0) && `${title} ${room.preview || ''}`.toLowerCase().includes(filter.toLowerCase())
  })
  const activeTitle = activeRoom
    ? activeRoom.room_type === 'group'
      ? activeRoom.title
      : activeRoom.participants.find((participant) => participant.id !== userId)?.display_name || 'Classmate'
    : 'Your study chats'
  const existingMemberIds = new Set(activeRoom?.participants.map((participant) => participant.id) || [])
  const selectionLimit = chatModalMode === 'add' ? Math.min(19, 20 - (activeRoom?.participants.length || 20)) : 19
  const eligiblePeople = people.filter((person) =>
    (chatModalMode !== 'add' || !existingMemberIds.has(person.id))
      && `${person.display_name} ${person.institution_name}`.toLowerCase().includes(filter.toLowerCase()))

  return <section className="chat-workspace" onPointerDownCapture={prepareChatSound}>
    <aside className="chat-sidebar panel">
      <div className="chat-sidebar-heading"><div><span className="eyebrow">YOUR LEARNING COMMUNITY</span><h2>Class chats</h2></div><button className="chat-new-button" onClick={() => { setFilter(''); setSelectedPeople([]); setChatModalMode('new') }} aria-label="Start a new chat" title="Start a new chat"><Plus size={18} /></button></div>
      <label className="chat-search"><Search size={16} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search chats or classmates" /></label>
      <div className="chat-filter-tabs"><button className={roomFilter === 'all' ? 'chat-filter-active' : ''} onClick={() => setRoomFilter('all')}>All chats</button><button className={roomFilter === 'unread' ? 'chat-filter-active' : ''} onClick={() => setRoomFilter('unread')}>Unread</button></div>
      <div className="chat-room-list">
        {loadingRooms && <div className="chat-empty">Loading your chats…</div>}
        {!loadingRooms && visibleRooms.map((room) => {
          const peer = room.participants.find((participant) => participant.id !== userId)
          const title = room.room_type === 'group' ? room.title : peer?.display_name || 'Classmate'
          return <button key={room.id} className={`chat-room-row ${room.id === activeRoomId ? 'chat-room-selected' : ''}`} onClick={() => setActiveRoomId(room.id)}>
            <span className={`chat-avatar ${room.call_active ? 'chat-avatar-live' : ''}`}>{room.room_type === 'group' ? <Users size={18} /> : initials(title)}{room.call_active ? <i /> : null}</span>
            <span className="chat-room-copy"><strong>{title}</strong><small>{room.call_active ? 'Group call in progress' : room.preview || (room.room_type === 'group' ? `${room.participants.length} people · Start a conversation` : roleName(peer?.role))}</small></span>
            <span className="chat-room-meta">{room.unread > 0 && <b>{room.unread > 99 ? '99+' : room.unread}</b>}{room.last_message_at && <small>{clockTime(room.last_message_at)}</small>}</span>
          </button>
        })}
        {!loadingRooms && !visibleRooms.length && <div className="chat-empty"><span className="chat-empty-icon"><MessageCircle size={21} /></span><strong>{roomFilter === 'unread' ? 'All caught up' : 'Your chats start here'}</strong><span>Find a classmate or teacher and start learning together.</span></div>}
      </div>
      <div className="chat-presence-note"><span className="chat-online-dot" /> Classmates and teachers in your learning community</div>
    </aside>

    <section className="chat-main panel">
      {callRoomId && callRoomId !== activeRoomId && <div className="chat-call-return"><span><span className="chat-online-dot" /> Your study call is still active</span><button onClick={() => setActiveRoomId(callRoomId)}>Return to call</button><button onClick={() => void leaveCall()} aria-label="Leave call"><X size={15} /></button></div>}
      {error && <div className="form-alert chat-error" role="alert">{error}</div>}
      {activeRoom ? <>
        <header className="chat-header">
          <div className="chat-header-person"><span className="chat-avatar">{activeRoom.room_type === 'group' ? <Users size={18} /> : initials(activeTitle)}</span><span><strong>{activeTitle}</strong><small>{activeRoom.call_active ? 'Group call in progress' : `${activeRoom.participants.length} ${activeRoom.participants.length === 1 ? 'participant' : 'participants'} · Messages update live`}</small></span></div>
          <div className="chat-header-actions">
            <button className="chat-header-button" onClick={() => setDraft((current) => current.includes('@Vester') ? current : `${current}${current ? ' ' : ''}@Vester `)} title="Invite Vester AI into this chat">
              <Brain size={16} /><span>Ask Vester</span>
            </button>
            <button className="chat-header-button" onClick={() => { setFilter(''); setSelectedPeople([]); setChatModalMode('add') }} disabled={activeRoom.participants.length >= 20} title="Add classmates or teachers to this chat">
              <UserPlus size={16} /><span>Add people</span>
            </button>
            <button className="chat-icon-button" onClick={toggleChatSound} aria-label={soundEnabled ? 'Mute chat notifications' : 'Turn on chat notifications'} aria-pressed={soundEnabled} title={soundEnabled ? 'Mute chat notifications' : 'Turn on chat notifications'}>
              {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </button>
            <button
              className="chat-icon-button"
              onClick={() => void requestDesktopNotifications()}
              aria-label={notificationPermission === 'granted' ? 'Desktop notifications enabled' : 'Enable desktop notifications'}
              aria-pressed={notificationPermission === 'granted'}
              title={notificationPermission === 'granted' ? 'Desktop notifications enabled' : 'Enable desktop notifications'}
            >
              <Bell size={17} />
            </button>
            {activeRoom.call_active && !callRoomId && <button className="chat-header-button chat-join-call" onClick={() => void startCall()}><Phone size={16} /> Join call</button>}
            <button className="chat-header-button" onClick={() => void startCall()} disabled={Boolean(callRoomId)} title="Start an in-app group call"><Video size={17} /><span>Group call</span></button>
            <button className="chat-icon-button" onClick={() => onError('Your chats are visible only to members of the same class or institution.')} aria-label="Chat details"><MoreHorizontal size={19} /></button>
          </div>
        </header>
        <div
          className="chat-message-list"
          ref={messageList}
          onScroll={(event) => {
            const element = event.currentTarget
            shouldAutoScroll.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
          }}
        >
          {messages.length === 0 && <div className="chat-welcome"><span><MessageCircle size={26} /></span><strong>Say hello to {activeTitle}</strong><p>Share a question, helpful notes, or a study resource with your class.</p></div>}
          {messages.map((message) => {
            const mine = message.sender_id === userId
            return <article key={message.id} className={`chat-message ${mine ? 'chat-message-mine' : ''}`}>
              {!mine && <span className="chat-message-avatar">{initials(message.sender_name)}</span>}
              <div className="chat-message-content">
                {!mine && <strong className="chat-sender-name">{message.sender_name}</strong>}
                <div className="chat-bubble">
                  {message.content && <p>{message.content}</p>}
                  {message.attachment_id && <ChatAttachment message={message} />}
                  <small>{clockTime(message.created_at)} {mine && <button className="chat-message-delete" onClick={() => void deleteMessage(message)} aria-label="Delete message" title="Delete message"><Trash2 size={12} /></button>} {mine && (() => {
                    const readCount = message.read_count || 0
                    const recipientCount = message.recipient_count || 0
                    const allRead = recipientCount > 0 && readCount >= recipientCount
                    const receiptLabel = allRead
                      ? `Read by ${readCount} ${readCount === 1 ? 'recipient' : 'recipients'}`
                      : recipientCount ? `Read by ${readCount} of ${recipientCount} recipients` : 'Sent'
                    return <span className={`chat-message-receipt ${allRead ? 'chat-message-read' : ''}`} role="img" aria-label={receiptLabel} title={receiptLabel}>
                      {allRead ? <CheckCheck size={14} /> : <Check size={12} />}
                    </span>
                  })()}</small>
                </div>
              </div>
            </article>
          })}
        </div>
        {callRoomId === activeRoomId && <div className="chat-call-panel">
          <div className="chat-call-top"><span><span className="chat-online-dot" /> Live study call · {callParticipants.length} online</span><button className="chat-icon-button" onClick={() => void leaveCall()} aria-label="Leave call"><X size={17} /></button></div>
            {!callRelayAvailable && <p className="chat-call-network-note">Some networks require a TURN relay. Ask your administrator to configure the chat TURN server if participants cannot connect.</p>}
          <div className="chat-call-videos">
            <video className="chat-local-video" ref={(element) => { if (element && localStream.current && element.srcObject !== localStream.current) element.srcObject = localStream.current }} autoPlay muted playsInline />
            {Object.entries(remoteStreams).map(([peerId, stream]) => <video key={peerId} ref={(element) => { if (element && element.srcObject !== stream) element.srcObject = stream }} autoPlay playsInline aria-label={`${callParticipants.find((person) => person.id === peerId)?.display_name || 'Participant'} video`} />)}
            {!Object.keys(remoteStreams).length && <div className="chat-call-waiting"><Users size={20} /><span>Invite your classmates to join this room’s call.</span></div>}
          </div>
          <div className="chat-call-controls"><button onClick={toggleMic} aria-label={micEnabled ? 'Mute microphone' : 'Turn microphone on'}>{micEnabled ? <Mic size={17} /> : <MicOff size={17} />}</button><button onClick={toggleCamera} aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}>{cameraEnabled ? <Video size={17} /> : <VideoOff size={17} />}</button><button className="chat-call-leave" onClick={() => void leaveCall()}><Phone size={16} /> Leave call</button></div>
        </div>}
        <form className="chat-composer" onSubmit={sendMessage}>
          <input ref={fileInput} className="sr-only" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,image/*,video/mp4,video/webm,audio/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadFile(file); event.currentTarget.value = '' }} />
          <button type="button" className={`chat-composer-tool ${recording ? 'chat-recording' : ''}`} onClick={() => void toggleRecording()} title={recording ? 'Stop voice note' : 'Record voice note'} disabled={sending}>{recording ? <span className="chat-record-dot" /> : <Mic size={18} />}</button>
          <button type="button" className="chat-composer-tool" onClick={() => fileInput.current?.click()} title="Share a document, video, image, or audio (up to 25 MB)" disabled={sending}><FilePlus2 size={18} /></button>
          <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submitMessage() } }} placeholder={recording ? 'Recording voice note… click the red dot to finish' : `Message ${activeTitle}`} rows={1} disabled={recording} />
          <button className="chat-send-button" type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><Send size={17} /></button>
        </form>
        <div className="chat-composer-hint"><span>Enter to send · Shift + Enter for a new line</span><span><Headphones size={13} /> Keep conversations kind and study-focused</span></div>
      </> : <div className="chat-start-state"><span><MessageCircle size={28} /></span><h2>Your study community</h2><p>Chat one-to-one, share study materials, or start a group call with your classmates and teachers.</p><button className="chat-header-button" onClick={() => { setFilter(''); setSelectedPeople([]); setChatModalMode('new') }}><Plus size={16} /> Start a chat</button></div>}
    </section>

    {chatModalMode && <div className="chat-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setChatModalMode(null) }}>
      <section className="chat-new-modal panel" role="dialog" aria-modal="true" aria-labelledby="new-chat-title">
        <header><span><span className="eyebrow">{chatModalMode === 'add' ? 'GROW YOUR STUDY GROUP' : 'LEARN TOGETHER'}</span><h2 id="new-chat-title">{chatModalMode === 'add' ? 'Add people to chat' : 'Start a conversation'}</h2></span><button className="chat-icon-button" onClick={() => setChatModalMode(null)} aria-label="Close"><X size={18} /></button></header>
        {chatModalMode === 'new' && selectedPeople.length > 1 && <label className="chat-group-title">Group name<input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} placeholder="e.g. Biology study group" maxLength={80} /></label>}
        <div className="chat-new-people">
          {eligiblePeople.map((person) => <button key={person.id} className="chat-person-row" onClick={() => setSelectedPeople((current) => {
            if (current.includes(person.id)) return current.filter((id) => id !== person.id)
            if (current.length >= selectionLimit) {
              onError(`A study chat can have up to 20 participants.`)
              return current
            }
            return [...current, person.id]
          })}>
            <span className="chat-avatar">{initials(person.display_name || 'Classmate')}</span><span><strong>{person.display_name || 'Classmate'}</strong><small>{roleName(person.role)} · {person.institution_name}</small></span><span className={`chat-person-check ${selectedPeople.includes(person.id) ? 'chat-person-checked' : ''}`}>{selectedPeople.includes(person.id) ? <Check size={14} /> : null}</span>
          </button>)}
          {!eligiblePeople.length && <div className="chat-empty">{chatModalMode === 'add' ? 'No additional classmates or teachers are available to add.' : 'No classmates or teachers found. You can chat with people linked to your class or institution.'}</div>}
        </div>
        <footer><span>{selectedPeople.length ? `${selectedPeople.length} selected` : chatModalMode === 'add' ? 'Choose people to add' : 'Choose one person or start a group'}</span><button className="chat-send-button chat-create-button" disabled={!selectedPeople.length} onClick={() => void (chatModalMode === 'add' ? addPeopleToChat() : startNewChat())}>{chatModalMode === 'add' ? 'Add to chat' : selectedPeople.length > 1 ? 'Create group' : 'Open chat'} <ArrowDown size={15} /></button></footer>
      </section>
    </div>}
  </section>
}

function ChatAttachment({ message }: { message: ChatMessage }) {
  if (!message.attachment_id) return null
  const url = `/api/chat/attachments/${message.attachment_id}`
  const type = message.attachment_type || ''
  if (type.startsWith('image/')) return <a className="chat-attachment-image" href={url} target="_blank" rel="noreferrer"><img src={url} alt={message.attachment_name || 'Shared image'} /></a>
  if (type.startsWith('audio/')) return <div className="chat-attachment"><span><Headphones size={17} />{message.attachment_name || 'Voice note'}</span><audio controls preload="metadata" src={url} /></div>
  if (type.startsWith('video/')) return <div className="chat-attachment"><span><Video size={17} />{message.attachment_name || 'Shared video'}</span><video controls preload="metadata" src={url} /></div>
  return <a className="chat-document-link" href={url} target="_blank" rel="noreferrer" download={message.attachment_name}><FilePlus2 size={18} /><span><strong>{message.attachment_name || 'Shared document'}</strong><small>{message.attachment_size ? `${Math.max(1, Math.round(message.attachment_size / 1024))} KB` : 'Open shared file'}</small></span></a>
}
