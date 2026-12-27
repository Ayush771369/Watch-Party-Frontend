'use client'

import './room.css'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'

// API/WebSocket base URL - match backend config
const API_BASE_URL = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000')
  : 'http://localhost:8000'

// WebSocket reconnect backoff: 1s, 2s, 4s, 8s, then hold at 10s.
const RECONNECT_BASE_DELAY_MS = 1000
const RECONNECT_MAX_DELAY_MS = 10000

// Nickname validation constants (V2 Phase 1: min 1, max 24)
const NICKNAME_MIN = 1
const NICKNAME_MAX = 24

// --------------------------------------------------------------------

interface Participant {
  nickname: string
  role: 'host' | 'viewer'
  initial: string
  color: string
  connected_at: Date
}

interface ChatMessage {
  id: string
  nickname: string
  role: 'host' | 'viewer' | 'system'
  name: string
  time: string
  text: string
  color: string
  isSystemNotification?: boolean
}

interface PlaybackState {
  playback_position_seconds: number
  is_playing: boolean
}

// Helper: format seconds into MM:SS
function formatTime(seconds: number): string {
  const min = Math.floor(seconds / 60)
  const sec = Math.floor(seconds % 60)
  return `${min}:${sec < 10 ? '0' : ''}${sec}`
}

// WS message type forwarded from the hook
type WSMessage = {
  type: string
  payload: Record<string, any>
}

// Callback signature used by the hook
type OnMessageCallback = (message: WSMessage) => void

// useRoomConnection — WebSocket lifecycle manager.
// Owns one authoritative socket ref, generation-based stale protection,
// reconnection with exact retry policy, and message forwarding.
// RoomPage retains all application state; the hook forwards messages via onMessage.
function useRoomConnection(
  roomId: string,
  onMessage: OnMessageCallback,
  apiBaseUrl: string
) {
  // ----- PERSISTENT HOOK REFs (top level, persist across renders) -----
  const wsRef = useRef<WebSocket | null>(null)                              // ONE authoritative ref (private, not returned)
  const connectionGeneration = useRef(0)                                   // increments each new socket — stale protection
  const reconnectTimer = useRef<NodeJS.Timeout | null>(null)               // single pending reconnect timer
  const onMessageRef = useRef<OnMessageCallback | undefined>(undefined)    // latest callback from RoomPage

  // ----- RETURNED STATE (genuinely required by RoomPage) -----
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting')

  // ----- EFFECT-LOCAL VARIABLES (fresh each useEffect invocation) -----
  // Per correction: effect-specific lifecycle variables belong inside the effect.
  let shouldReconnect = true
  let reconnectAttempts = 0  // effect-local: starts fresh each effect; new room = fresh budget

  // ----- Top-level useEffect for callback freshness (Rules of Hooks compliant: NOT nested) -----
  // Synchronizes the ref after every RoomPage render without recreating the WebSocket.
  // RoomPage re-renders do not cause the main effect to re-run (dependency [roomId] only).
  useEffect(() => {
    onMessageRef.current = onMessage
  }, [onMessage])

  // ----- Main useEffect — owns its entire lifecycle -----
  useEffect(() => {
    // 1. INCREMENT generation FIRST — invalidates ALL old callbacks/timers immediately.
    //    Each effect setup independently creates its connection; the immutable myGeneration
    //    capture prevents stale callbacks from the previous socket from affecting the new one.
    connectionGeneration.current++
    const myGeneration = connectionGeneration.current

    // 2. connect() — Creates new WebSocket, owns socket lifecycle.
    function connect() {
      // A. Capture existing socket, then clear authoritative ref, THEN close captured socket.
      //    Order: capture → null ref → close. Prevents in-flight callbacks between null and close.
      const existingWs = wsRef.current
      wsRef.current = null
      if (existingWs) {
        existingWs.close()
      }

      // B. Create WebSocket with proper HTTP/HTTPS to WS/WSS conversion (preserve original URL logic).
      const wsBase = apiBaseUrl.replace('https', 'wss').replace('http', 'ws')
      const wsUrl = `${wsBase}/ws/${roomId}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws
      setWsStatus('connecting')

      // C. onopen — EXACT authentication payload preservation from original source.
      ws.onopen = () => {
        // Dual stale protection: generation mismatch or socket reference mismatch → immediate exit.
        if (connectionGeneration.current !== myGeneration) return
        if (wsRef.current !== ws) return
        setWsStatus('connected')

        // DO NOT reset reconnectAttempts on onopen per retry policy:
        // "Reset attempts only after receiving a valid auth_response, not on open or cleanup."
        // The backend auth_response is the legitimate signal that authentication succeeded.

        const storedHostSecret = localStorage.getItem(`host_secret_${roomId}`)
        if (storedHostSecret) {
          ws.send(JSON.stringify({ type: 'host_secret', secret: storedHostSecret }))
        } else {
          // Viewer: send empty object — backend interprets as viewer access.
          ws.send(JSON.stringify({}))
        }
      }

      // D. onmessage — dual stale protection + forward to RoomPage's onMessage callback.
      ws.onmessage = (event) => {
        // Dual stale protection (same checks as onopen):
        //  1. Generation mismatch — newer socket has been created.
        //  2. Socket reference mismatch — wsRef.current points to newer socket.
        if (connectionGeneration.current !== myGeneration) return
        if (wsRef.current !== ws) return

        let data: any
        try { data = JSON.parse(event.data) } catch (err) {
          console.error('Failed to parse WebSocket message:', err)
          return
        }

        // Forward to RoomPage's onMessage callback via ref (always the latest callback).
        // Do not mutate properties of the function — invoke it with the message object.
        onMessageRef.current?.({
          type: data.type,
          payload: data,
        })

        // Reset retry counter on valid auth_response received from backend.
        // "A successful auth_response resets the retry budget."
        if (data.type === 'auth_response') {
          reconnectAttempts = 0
        }
      }

      // E. onerror — with stale protection.
      ws.onerror = (event) => {
        if (connectionGeneration.current !== myGeneration) return
        if (wsRef.current !== ws) return
        console.error('WebSocket connection error')
        setWsStatus('disconnected')
      }

      // F. onclose — with stale protection AND proper retry policy.
      //    Calls exactly one scheduleReconnect(myGeneration).
      ws.onclose = (event) => {
        if (connectionGeneration.current !== myGeneration) return
        if (wsRef.current !== ws) return

        setWsStatus('disconnected')

        // Terminal close-code behavior (preserving original design):
        if (event.code === 4001) {
          // Invalid host secret — reject, no retry per existing protocol.
          shouldReconnect = false
        }
        else if (event.code === 4004) {
          // Room not found — reject, no retry per existing protocol.
          shouldReconnect = false
        }
        else if (event.code === 1000 || event.code === undefined) {
          // Normal closure — don't auto-reconnect per original design.
        }
        else {
          // Other unexpected closures — apply retry policy if within budget.
          // Exactly one place increments reconnectAttempts and one place selects delay: scheduleReconnect.
          if (shouldReconnect && reconnectAttempts < 5) {
            scheduleReconnect(myGeneration)
          }
        }
      }
    }

    // 3. scheduleReconnect() — Single timer-owned reconnection function.
    //    Called from onclose only. Owns: retry counting, delay selection, timer creation, timer validation.
    //    Receives the immutable generation belonging to the socket that closed.
    //    Its timer verifies that generation before reconnecting.
    //    It does NOT close or replace a newer socket.
    //    Only one pending reconnect timer at any time.
    //    Exactly one place increments reconnectAttempts and one place selects delay.
    function scheduleReconnect(generation: number) {
      if (!shouldReconnect || reconnectTimer.current) return

      // Exactly one place increments the retry counter.
      reconnectAttempts++

      // Check exhaustion AFTER incrementing.
      // Required behavior: 5 scheduled retries max. After the 5th retry fails, stop and expose failure.
      if (reconnectAttempts > 5) {
        // Exhausted — stop retrying. The connection failure is exposed via wsStatus='disconnected'
        // and the fact that no further retries are attempted.
        return
      }

      // Exactly one place calculates the retry delay.
      // Required sequence: Retry 1: 1s, Retry 2: 2s, Retry 3: 4s, Retry 4: 8s, Retry 5: 10s.
      const delays = [1000, 2000, 4000, 8000, 10000]
      const delay = delays[reconnectAttempts - 1] // 1s, 2s, 4s, 8s, 10s

      reconnectTimer.current = setTimeout(() => {
        reconnectTimer.current = null

        // Generation verification: if newer connection established during wait, don't overwrite.
        if (connectionGeneration.current !== generation) return

        // Socket reference check: if wsRef.current points to newer socket (or was cleared), exit.
        if (wsRef.current === null) return

        // Safe to reconnect — create new WebSocket.
        connect()
      }, delay)
    }

    // 4. Initialize: call connect() — every effect setup independently creates its connection.
    connect()

    // 5. Effect cleanup — runs on unmount, roomId change, Strict Mode double-invocation cleanup.
    return () => {
      // Mark the effect as inactive by incrementing generation FIRST.
      // This invalidates ALL old callbacks/timers immediately.
      connectionGeneration.current++

      // Clear reconnect timer — prevents further scheduled connects.
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current)
        reconnectTimer.current = null
      }

      // Reset flow state.
      shouldReconnect = false

      // AUTHENTICALLY close the socket owned by this effect.
      // Capture, then clear ref only if it still points to this socket, then close captured socket.
      // Order: capture socket, check ref, clear if matching, then close.
      const socketToClose = wsRef.current
      if (socketToClose && wsRef.current === socketToClose) {
        wsRef.current = null  // clear authoritative ref only if still pointing to this socket
        socketToClose.close() // then close the captured socket
      }

      // reconnectAttempts is effect-local — fresh on new effect invocation.
      // No need to reset it here; new effect starts with reconnectAttempts = 0.
    }
  }, [roomId])  // re-runs when roomId changes — cleanup runs first, then new effect

  // ----- send() — stable gated send interface (Phase 1: no message queuing) -----
  // Sends only when WebSocket OPEN; drops silently if not open (same as original behavior).
  // No message queuing — Phase 2 evaluates queuing separately.
  // Reads wsRef.current directly — stable closure over current socket reference.
  const send = useCallback((message: object): boolean => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
      return true
    }
    return false
  }, [wsRef])

  return {
    wsStatus,
    send,
  }
}

// --------------------------------------------------------------------

function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>()

  // Application state — RoomPage retains all ownership
  // All state declarations MUST come BEFORE the useRoomConnection hook call
  const [room, setRoom] = useState<RoomData | null>(null)
  const [error, setError] = useState('')

  const [userRole, setUserRole] = useState<'host' | 'viewer' | null>(null)
  const [isNicknameProvided, setIsNicknameProvided] = useState(false)
  const [nickname, setNickname] = useState('')
  const [nicknameError, setNicknameError] = useState('')

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatError, setChatError] = useState('')
  // Participants state
  const [participants, setParticipants] = useState<Participant[]>([])

  // Playing state for the UI play/pause button
  const [isPlayingState, setIsPlayingState] = useState(true)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [wasVideoError, setWasVideoError] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isFullscreenControlVisible, setIsFullscreenControlVisible] = useState(true)
  const [videoDuration, setVideoDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [authoritativePlaybackState, setAuthoritativePlaybackState] = useState<PlaybackState | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState('')

  // Video refs
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const videoViewportRef = useRef<HTMLDivElement | null>(null)
  const progressTrackRef = useRef<HTMLDivElement | null>(null)
  const isScrubbingRef = useRef(false)
  const chatHistoryRef = useRef<HTMLDivElement | null>(null)
  const latestStateRef = useRef<PlaybackState | null>(null)

  // Connection hook — owns WebSocket lifecycle; RoomPage retains all application state.
  // The onMessage callback below contains all the original WebSocket message handler logic.
  // It references state setters declared above — this order is critical for TypeScript resolution.
  const connection = useRoomConnection(roomId, (message: WSMessage) => {
    // This callback receives forwarded messages from the hook.
    // It has access to all RoomPage state setters declared above via closure.
    if (message.type === 'state_sync' || message.type === 'playback_update') {
      const state: PlaybackState = {
        playback_position_seconds: message.payload.playback_position_seconds,
        is_playing: Boolean(message.payload.is_playing),
      }
      latestStateRef.current = state
      setAuthoritativePlaybackState(state)
      setIsPlayingState(state.is_playing)
    }
    else if (message.type === 'request_nickname') {
      setIsNicknameProvided(false)
      setNicknameError('')
      // The backend is now in its nickname registration loop and will accept
      // a nickname submission. userRole is already set from auth_response,
      // which is the authoritative gate for submission.
    }
    else if (message.type === 'participant_joined') {
      setParticipants(prev => {
        if (prev.some(p => p.nickname === message.payload.nickname)) { return prev }
        return [...prev, { nickname: message.payload.nickname, role: message.payload.role, initial: message.payload.nickname?.charAt(0) || '', color: message.payload.role === 'host' ? 'cyan' : 'pink', connected_at: new Date() }]
      })
      setChatMessages(prev => {
        const now = new Date()
        return [...prev, { id: `${message.payload.nickname}-${now.getTime()}`, nickname: message.payload.nickname, role: 'system', name: message.payload.nickname, time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), color: 'coral', text: `${message.payload.nickname} joined the room.`, isSystemNotification: true }]
      })
    }
    else if (message.type === 'participant_left') {
      setParticipants(prev => prev.filter(p => p.nickname !== message.payload.nickname))
      setChatMessages(prev => {
        const now = new Date()
        return [...prev, { id: `${message.payload.nickname}-${now.getTime()}`, nickname: message.payload.nickname, role: 'system', name: message.payload.nickname, time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), color: 'coral', text: `${message.payload.nickname} left the room.`, isSystemNotification: true }]
      })
    }
    else if (message.type === 'chat_message') {
      setChatMessages(prev => {
        const last = prev[prev.length - 1]
        if (last && last.nickname === message.payload.nickname && last.text === message.payload.message) { return prev }
        const timestamp = message.payload.timestamp ? new Date(message.payload.timestamp) : new Date()
        return [
          ...prev,
          { id: message.payload.id || `${message.payload.nickname}-${timestamp.getTime()}`, nickname: message.payload.nickname, role: message.payload.role, name: message.payload.nickname, time: timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), color: message.payload.role === 'host' ? 'yellow' : 'cyan', text: message.payload.message, isSystemNotification: false }
        ]
      })
    }
    else if (message.type === 'participants') {
      setParticipants(message.payload.participants.map((participant: {
        nickname: string
        role: 'host' | 'viewer'
        connected_at: string
      }) => ({
        ...participant,
        initial: participant.nickname.charAt(0),
        color: participant.role === 'host' ? 'cyan' : 'pink',
        connected_at: new Date(participant.connected_at),
      })))
    }
    else if (message.type === 'chat_history') {
      setChatMessages(message.payload.messages.map((msg: { nickname: string; role: 'host' | 'viewer'; message: string; timestamp: string; id: string }) => {
        const timestamp = new Date(msg.timestamp)
        return {
          id: msg.id,
          nickname: msg.nickname,
          role: msg.role,
          name: msg.nickname,
          time: Number.isNaN(timestamp.getTime()) ? '' : timestamp.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          text: msg.message,
          color: msg.role === 'host' ? 'yellow' : 'cyan',
        }
      }))
    }
    else if (message.type === 'error') {
      setError(message.payload.message || 'Unknown error')
    }
    else if (message.type === 'auth_response') {
      setUserRole(message.payload.role)
    }
    else if (message.type === 'nickname_accepted') {
      setNickname(message.payload.nickname)
      setNicknameError('')
      setIsNicknameProvided(true)
    }
    else if (message.type === 'nickname_error') {
      setNicknameError(message.payload.message)
      setNickname('')
      setIsNicknameProvided(false)
      // The backend remains in the nickname loop unless its retry limit was reached.
    }
  }, API_BASE_URL)

  useEffect(() => {
    const history = chatHistoryRef.current
    if (history) { history.scrollTop = history.scrollHeight }
  }, [chatMessages])

  useEffect(() => {
    const updateFullscreenState = () => {
      const enteredFullscreen = document.fullscreenElement === videoViewportRef.current
      setIsFullscreen(enteredFullscreen)
      setIsFullscreenControlVisible(!enteredFullscreen)
    }

    document.addEventListener('fullscreenchange', updateFullscreenState)
    return () => document.removeEventListener('fullscreenchange', updateFullscreenState)
  }, [])

  // ---- Room details fetching — in RoomPage, outside the hook ----
  // Runs once per roomId effect setup, NOT on every WebSocket reconnection.
  useEffect(() => {
    async function loadRoomDetails() {
      try {
        const response = await fetch(`${API_BASE_URL}/rooms/${roomId}`)
        if (!response.ok) {
          throw new Error('Room not found')
        }
        const data = await response.json()
        setRoom(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load room')
      }
    }
    loadRoomDetails()
  }, [roomId])

  // ---- Application-level message handlers ----
  // These are called from the onMessage callback above.

  // Playback state application (with video refs)
  const applyPlaybackState = useCallback((state: PlaybackState) => {
    const video = videoRef.current
    if (!video) {
      latestStateRef.current = state
      return false
    }

    // If video metadata is not ready (duration === 0), retain the latest
    // authoritative state pending metadata load. Do not seek or play yet;
    // handleLoadedMetadata will re-apply this pending state when ready.
    if (video.readyState < HTMLMediaElement.HAVE_METADATA || Number.isNaN(video.duration) || video.duration === 0) {
      latestStateRef.current = state
      return false
    }

    const target = state.playback_position_seconds
    if (typeof target === 'number' && Number.isFinite(target)) {
      const boundedTarget = Number.isFinite(video.duration)
        ? Math.min(target, video.duration)
        : target
      const safeTarget = Math.max(0, boundedTarget)
      if (Math.abs(video.currentTime - safeTarget) > 0.1) {
        video.currentTime = safeTarget
      }
    }

    if (state.is_playing) {
      if (video.paused) {
        const playPromise = video.play()
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise
            .then(() => {
              setAutoplayBlocked(false)
            })
            .catch((err) => {
              if (err && err.name === 'NotAllowedError') {
                // Autoplay blocked by browser; viewer should click "Join playback"
                setAutoplayBlocked(true)
              } else if (!err || err.name !== 'AbortError') {
                console.error('Failed to start playback:', err)
              }
            })
        }
      }
    } else {
      if (!video.paused) {
        video.pause()
      }
      setAutoplayBlocked(false)
    }

    // Also update React state so the progress bar reflects the authoritative position
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime)
    }

    return true
  }, [])

  // Apply authoritative updates; media metadata handlers apply pending state.
  useEffect(() => {
    if (!room || !authoritativePlaybackState) { return }
    const latestState = latestStateRef.current
    if (latestState) {
      applyPlaybackState(latestState)
    }
  }, [room, authoritativePlaybackState, applyPlaybackState])

  // ---- Send playback update to backend ----
  // Migrated from wsRef.current.send(...) to connection.send(...)
  const sendPlaybackUpdate = (action: 'play' | 'pause' | 'seek', time: number) => {
    if (userRole !== 'host' || !isNicknameProvided) { return false }
    if (!connection.send({ type: 'playback_update', action, playback_position_seconds: time })) {
      console.error('Playback update was not sent because the WebSocket is not open.')
      return false
    }
    return true
  }

  // Handle chat input send — migrated to connection.send(...)
  const handleSendChat = () => {
    const trimmed = chatInput.trim()
    if (!trimmed) { return }
    if (userRole === null || !isNicknameProvided) {
      setChatError('Join the room with a nickname before chatting.')
      return
    }
    if (!connection.send({ type: 'chat_message', message: trimmed })) {
      setChatError('Chat is unavailable while reconnecting. Your message is still here to retry.')
      return
    }
    setChatError('')
    setChatInput('')
  }

  // Handle nickname submission
  const handleNicknameSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = nickname.trim()
    if (!trimmed) { setNicknameError('Nickname cannot be empty'); return }
    if (trimmed.length < NICKNAME_MIN) { setNicknameError(`Nickname must be at least ${NICKNAME_MIN} character`); return }
    if (trimmed.length > NICKNAME_MAX) { setNicknameError(`Nickname must be at most ${NICKNAME_MAX} characters`); return }

    // Only submit once authenticated — auth_response confirms the backend is
    // in its nickname registration loop and will accept a nickname.
    if (userRole === null) {
      setNicknameError('Waiting for authentication to complete. Please wait.')
      return
    }

    // Verify the WebSocket is actually OPEN before sending; never silently discard.
    if (!connection.send({ type: 'nickname', nickname: trimmed })) {
      setNicknameError('Connection not ready. Please wait and try again.')
      return
    }

    setNicknameError('')
    // Note: setIsNicknameProvided(true) is NOT set here per Phase 1 rules.
    // The UI reflects backend acknowledgment only (via nickname_accepted from backend).
  }

  // Clear error after typing
  useEffect(() => {
    if (nickname) { setNicknameError('') }
  }, [nickname])

  // ---- Handle playback events from the video element ----
  const handlePlay = () => {
    setAutoplayBlocked(false)
    setIsPlayingState(true)
  }

  const handlePause = () => {
    setIsPlayingState(false)
  }

  const handleSeeked = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime)
    }
  }

  const seekToTime = (targetTime: number, broadcast: boolean) => {
    const video = videoRef.current
    if (userRole !== 'host' || !isNicknameProvided || connection.wsStatus !== 'connected' || !video || videoDuration <= 0) { return }

    const boundedTime = Math.max(0, Math.min(targetTime, videoDuration))
    video.currentTime = boundedTime
    latestStateRef.current = {
      playback_position_seconds: boundedTime,
      is_playing: !video.paused,
    }
    setCurrentTime(boundedTime)
    if (broadcast) { sendPlaybackUpdate('seek', boundedTime) }
  }

  const seekToClientX = (clientX: number, broadcast: boolean) => {
    const track = progressTrackRef.current
    if (!track || videoDuration <= 0) { return }
    const bounds = track.getBoundingClientRect()
    if (bounds.width <= 0) { return }

    const ratio = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width))
    seekToTime(ratio * videoDuration, broadcast)
  }

  const handleHostPlaybackToggle = () => {
    const video = videoRef.current
    if (userRole !== 'host' || !isNicknameProvided || connection.wsStatus !== 'connected' || !video) { return }

    if (video.paused) {
      latestStateRef.current = {
        playback_position_seconds: video.currentTime,
        is_playing: true,
      }
      const playPromise = video.play()
      sendPlaybackUpdate('play', video.currentTime)
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .catch((err) => {
            if (err && err.name === 'AbortError') { return }
            latestStateRef.current = {
              playback_position_seconds: video.currentTime,
              is_playing: false,
            }
            setIsPlayingState(false)
            if (err && err.name === 'NotAllowedError') {
              setAutoplayBlocked(true)
            } else {
              console.error('Failed to start host playback:', err)
            }
            sendPlaybackUpdate('pause', video.currentTime)
          })
      }
    } else {
      latestStateRef.current = {
        playback_position_seconds: video.currentTime,
        is_playing: false,
      }
      video.pause()
      sendPlaybackUpdate('pause', video.currentTime)
    }
  }

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || userRole !== 'host' || !isNicknameProvided || connection.wsStatus !== 'connected' || videoDuration <= 0) { return }
    e.preventDefault()
    isScrubbingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    seekToClientX(e.clientX, false)
  }

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbingRef.current) {
      seekToClientX(e.clientX, false)
    }
  }

  const finishProgressScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) { return }
    isScrubbingRef.current = false
    seekToClientX(e.clientX, true)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleTimeUpdate = useCallback(() => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime)
    }
  }, [])

  const handleLoadedMetadata = useCallback((e: React.SyntheticEvent) => {
    const video = videoRef.current
    if (!video) { return }
    setVideoDuration(video.duration || 0)
    setCurrentTime(video.currentTime)

    // Apply any pending playback state now that video has metadata
    if (latestStateRef.current) {
      applyPlaybackState(latestStateRef.current)
    }
  }, [])

  const handlePlaying = useCallback(() => {
    setWasVideoError(false)
    setAutoplayBlocked(false)
  }, [])

  const handleError = useCallback((e: React.SyntheticEvent) => {
    setWasVideoError(true)
    console.error('Video playback error:', e)
  }, [])

  // Viewer-only recovery for blocked audible autoplay
  const handleViewerJoinPlayback = () => {
    const video = videoRef.current
    if (!video) { return }
    const latest = latestStateRef.current
    if (latest && Number.isFinite(latest.playback_position_seconds)) {
      try { video.currentTime = latest.playback_position_seconds } catch (err) { console.warn('Could not seek before joining playback:', err) }
    }
    const playPromise = video.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise
        .then(() => { setAutoplayBlocked(false) })
        .catch((err) => {
          if (err && err.name === 'NotAllowedError') { setAutoplayBlocked(true) }
          else if (!err || err.name !== 'AbortError') { console.error('Failed to start playback:', err) }
        })
    }
  }

  const handleFullscreenToggle = useCallback(async () => {
    const viewport = videoViewportRef.current
    if (!viewport) { return }

    try {
      if (document.fullscreenElement === viewport) {
        await document.exitFullscreen()
      } else {
        await viewport.requestFullscreen()
      }
    } catch (err) {
      console.error('Could not toggle video fullscreen:', err)
    }
  }, [])

  useEffect(() => {
    const handleFullscreenShortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || event.altKey || event.ctrlKey || event.metaKey) { return }
      if (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) {
        return
      }

      event.preventDefault()
      void handleFullscreenToggle()
    }

    window.addEventListener('keydown', handleFullscreenShortcut)
    return () => window.removeEventListener('keydown', handleFullscreenShortcut)
  }, [handleFullscreenToggle])

  // Copy invite link to clipboard
  const handleCopyInviteLink = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : ''
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl)
      } else {
        const textArea = document.createElement('textarea')
        textArea.value = shareUrl
        textArea.style.position = 'fixed'
        textArea.style.left = '-9999px'
        document.body.appendChild(textArea)
        textArea.select()
        try { document.execCommand('copy'); setCopied(true); setTimeout(() => setCopied(false), 3000) } catch (fallbackErr) {
          console.error('Fallback copy failed:', fallbackErr)
          setCopyFeedback('Could not copy automatically. Please copy the URL manually.')
          setTimeout(() => setCopyFeedback(''), 4000)
        }
        document.body.removeChild(textArea)
      }
      setCopied(true)
      setTimeout(() => { setCopied(false); setCopyFeedback('') }, 3000)
    } catch (err) {
      console.error('Failed to copy room link:', err)
      setCopyFeedback('Could not copy automatically. Please copy the URL manually.')
      setTimeout(() => setCopyFeedback(''), 4000)
    }
  }

  const isHost = userRole === 'host'

  const shareUrl = typeof window !== 'undefined' ? window.location.href : ''

  const nicknamePrompt = () => {
    if (isNicknameProvided && nickname) { return null }
    return (
      <div className="nickname-prompt">
        <h2>Join Watch Party</h2>
        {nicknameError && <p className="nickname-error">{nicknameError}</p>}
        <form onSubmit={handleNicknameSubmit} className="nickname-form">
          <div className="nickname-input-group">
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Enter your nickname"
              maxLength={24}
              minLength={1}
              className="nickname-input"
              aria-label="Nickname"
            />
            <button type="submit" className="nickname-submit-button">Join Room</button>
          </div>
        </form>
      </div>
    )
  }

  const progressPercent = videoDuration > 0
    ? Math.max(0, Math.min(100, (currentTime / videoDuration) * 100))
    : 0

  return (
    <div className="room-page">
      <div className="ambient-glow ambient-glow-top"></div>
      <div className="ambient-glow ambient-glow-bottom"></div>

      <div className="room-container">
        <header className="room-nav">
          <div className="nav-header">
            <div className="nav-brand">
              <Link href="/" className="brand-logo" title="Back to video upload">
                <span className="brand-icon">🎬</span>
                <span className="brand-name">WATCH PARTY</span>
              </Link>
              <span className="nav-room-chip" title={`Room ID: ${roomId}`}>
                <span className="chip-label">Room</span>
                <code className="chip-code">{roomId ? `${roomId.slice(0, 8)}…` : ''}</code>
              </span>
            </div>
            {isHost && (
              <div className="host-nickname">HOST · {nickname || 'Host'}</div>
            )}
            <div className={`sync-status ${connection.wsStatus}`} title="WebSocket connection status">
              <span className="status-dot" />
              {connection.wsStatus === 'connected' ? 'LIVE & SYNCED' : connection.wsStatus === 'connecting' ? 'CONNECTING' : 'DISCONNECTED'}
            </div>
          </div>

          <div className="nav-actions">
            <div className="nav-invite">
              <button className="invite-button" onClick={handleCopyInviteLink}
                aria-label="Invite friends">
                Invite Friends
              </button>
            </div>
          </div>
        </header>

        <main className="room-main-content">
          <section className="cinema-stage">
            <div className="video-viewport" ref={videoViewportRef}>
              {!isFullscreen && (
                <div className="now-showing-ribbon">{room?.filename ? `NOW SHOWING: ${room.filename}` : 'NOW SHOWING'}</div>
              )}
              <div className="halftone" aria-hidden="true" />
              {room && (
                <div
                  className={`fullscreen-control-hotspot${isFullscreen ? ' is-fullscreen' : ''}`}
                  onPointerEnter={() => isFullscreen && setIsFullscreenControlVisible(true)}
                  onPointerLeave={() => isFullscreen && setIsFullscreenControlVisible(false)}
                >
                  <button
                    type="button"
                    className={`fullscreen-toggle${isFullscreen && !isFullscreenControlVisible ? ' is-hidden' : ''}`}
                    onClick={handleFullscreenToggle}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    aria-pressed={isFullscreen}
                    aria-hidden={isFullscreen && !isFullscreenControlVisible}
                    tabIndex={isFullscreen && !isFullscreenControlVisible ? -1 : 0}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {isFullscreen ? (
                        <path d="M8 3v5H3M16 3v5h5M8 21v-5H3m13 5v-5h5" />
                      ) : (
                        <path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5" />
                      )}
                    </svg>
                  </button>
                </div>
              )}

              {/* Central play button - appears when playback is paused, disappears during active playback */}
              {room && !isPlayingState && (
                <button
                  className="central-play-button"
                  onClick={isHost ? handleHostPlaybackToggle : handleViewerJoinPlayback}
                  aria-label={isHost ? 'Resume playback' : 'Join playback'}
                >
                  <span className="central-play-triangle" />
                </button>
              )}

              {room && (
                <video
                  ref={videoRef}
                  className="video-player"
                  src={`${API_BASE_URL}/rooms/${roomId}/stream`}
                  onPlay={handlePlay}
                  onPause={handlePause}
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onPlaying={handlePlaying}
                  onError={handleError}
                  onSeeked={handleSeeked}
                  playsInline
                >
                  Your browser does not support the video tag.
                </video>
              )}

              {autoplayBlocked && (
                <div className="autoplay-gate" role="alertdialog" aria-live="polite">
                  <span className="autoplay-gate-icon">🔊</span>
                  <h3 className="autoplay-gate-title">Your browser paused the sound</h3>
                  <p className="autoplay-gate-text">
                    Browsers only allow audio to start after you interact with the page. Click below to join playback where the host is right now.
                  </p>
                  <button type="button" className="autoplay-gate-button" onClick={handleViewerJoinPlayback}>
                    ▶ Click to join playback
                  </button>
                  <p className="autoplay-gate-hint">
                    This only starts playback on your device — the host stays in control.
                  </p>
                </div>
              )}
            </div>

            {/* Video info overlay with playback status tag */}
            <div className="video-info">
              <h1>{room?.filename}</h1>
            </div>
          </section>

          <div className="controls-card">
            <div className="video-progress">
              {/* Play/pause button - reflects actual video playback state */}
              <button
                className="video-play-pause-button"
                onClick={handleHostPlaybackToggle}
                aria-label={isHost ? (isPlayingState ? 'Pause playback' : 'Resume playback') : 'Playback is controlled by the host'}
                disabled={!videoRef.current || !isHost || !isNicknameProvided || connection.wsStatus !== 'connected'}
              >
                {videoRef.current ? (videoRef.current.paused ? (
                <span className="play-icon">▶️</span>
              ) : (
                <span className="pause-icon">⏸️</span>
              )) : (
                <span className="play-icon">▶️</span>
              )}
              </button>

              <div
                className="progress-track"
                data-disabled={!isHost || !isNicknameProvided || connection.wsStatus !== 'connected'}
                ref={progressTrackRef}
                role="slider"
                aria-label="Playback position"
                aria-valuemin={0}
                aria-valuemax={videoDuration}
                aria-valuenow={currentTime}
                aria-valuetext={`${formatTime(currentTime)} of ${formatTime(videoDuration)}`}
                tabIndex={isHost && isNicknameProvided && connection.wsStatus === 'connected' ? 0 : -1}
                onPointerDown={handleProgressPointerDown}
                onPointerMove={handleProgressPointerMove}
                onPointerUp={finishProgressScrub}
                onPointerCancel={finishProgressScrub}
                onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
                  if (videoDuration <= 0) { return }
                  const step = e.shiftKey ? 10 : 5
                  const nextTime = e.key === 'ArrowRight'
                    ? Math.min(videoDuration, currentTime + step)
                    : e.key === 'ArrowLeft'
                      ? Math.max(0, currentTime - step)
                      : e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? videoDuration
                          : null
                  if (nextTime === null) { return }
                  e.preventDefault()
                  seekToTime(nextTime, true)
                }}
              >
                <div
                  className="progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
                <div
                  className="progress-thumb"
                  style={{ left: `${progressPercent}%` }}
                  aria-hidden="true"
                />
              </div>
              <div className="video-timestamps">
                <span className="video-current-time">
                  {videoDuration > 0 ? formatTime(currentTime) : '00:00'}
                </span>
                <span className="video-divider">/</span>
                <span className="video-duration">
                  {videoDuration > 0 ? formatTime(videoDuration) : '00:00'}
                </span>
              </div>
            </div>
          </div>

          <aside className="room-lounge">
            {nicknamePrompt()}

            <section className="panel participants-panel">
              <div className="panel-title cyan-title"><span>IN THE ROOM</span><b>{participants.length}</b></div>
              <div className="participant-list">{participants.map((person) => <div className="participant" key={person.nickname}><div className={`avatar ${person.color}`}>{person.initial}</div><strong>{person.nickname}</strong><span className={`role ${person.role === 'host' ? 'host-role' : ''}`}>{person.role}</span></div>)}</div>
            </section>

            <section className="panel chat-panel">
              <div className="panel-title pink-title">CHAT <span>● LIVE</span></div>
              <div className="chat-history" ref={chatHistoryRef} aria-live="polite">
                {chatMessages.map((message) => (
                  <div
                    className={`message-row ${message.role === 'system' ? 'system' : message.nickname === nickname ? 'mine' : 'other'}`}
                    key={message.id}
                  >
                    <div className="message-meta"><strong>{message.nickname}</strong><time>{message.time}</time></div>
                    <div className={`message-bubble ${message.color}`}>{message.text}</div>
                  </div>
                ))}
                {chatMessages.length === 0 && <p className="chat-empty">No messages yet. Say hello!</p>}
              </div>
              <form className="chat-form" onSubmit={(event) => { event.preventDefault(); handleSendChat() }}>
                <label className="sr-only" htmlFor="message">Chat message</label>
                <input id="message" className="chat-input" value={chatInput} onChange={(event) => { setChatInput(event.target.value); setChatError('') }} placeholder={isNicknameProvided ? 'Say something...' : 'Join with a nickname to chat'} />
                <button type="submit" className="send-button" disabled={!isNicknameProvided || connection.wsStatus !== 'connected'}>SEND</button>
              </form>
              {chatError && <p className="chat-error" role="status">{chatError}</p>}
            </section>
          </aside>
        </main>
      </div>
    </div>
  )
}

// Export types for hook consumers (internal use only)
interface RoomData {
  room_id: string
  video_id: string
  filename: string
  host_secret: string
  participants: Participant[]
  created_at: Date
}

export default RoomPage