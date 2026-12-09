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
  const send = useCallback((message: object) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
    }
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
  // Participants state
  const [participants, setParticipants] = useState<Participant[]>([])

  // Playing state for the UI play/pause button
  const [isPlayingState, setIsPlayingState] = useState(true)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [isVideoLoading, setIsVideoLoading] = useState(false)
  const [wasVideoError, setWasVideoError] = useState(false)
  const [videoDuration, setVideoDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [copied, setCopied] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState('')

  // Video refs
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const latestStateRef = useRef<PlaybackState | null>(null)
  const isProgrammaticChange = useRef(false)

  // Connection hook — owns WebSocket lifecycle; RoomPage retains all application state.
  // The onMessage callback below contains all the original WebSocket message handler logic.
  // It references state setters declared above — this order is critical for TypeScript resolution.
  const connection = useRoomConnection(roomId, (message: WSMessage) => {
    // This callback receives forwarded messages from the hook.
    // It has access to all RoomPage state setters declared above via closure.
    if (message.type === 'state_sync' || message.type === 'playback_update') {
      latestStateRef.current = {
        playback_position_seconds: message.payload.playback_position_seconds,
        is_playing: Boolean(message.payload.is_playing),
      }
      setIsPlayingState(Boolean(message.payload.is_playing))
    }
    else if (message.type === 'request_nickname') {
      setIsNicknameProvided(false)
      setNickname('')
      setNicknameError('')
    }
    else if (message.type === 'participant_joined') {
      setParticipants(prev => {
        if (prev.some(p => p.nickname === message.payload.nickname)) { return prev }
        return [...prev, { nickname: message.payload.nickname, role: message.payload.role, initial: message.payload.nickname?.charAt(0) || '', color: message.payload.role === 'host' ? 'cyan' : 'white', connected_at: new Date() }]
      })
      setChatMessages(prev => {
        return [...prev, { nickname: message.payload.nickname, role: 'system', name: message.payload.nickname, time: new Date().toLocaleTimeString(), color: 'coral', text: `${message.payload.nickname} joined the room.`, isSystemNotification: true, id: `${message.payload.nickname}-${Date.now()}` }]
      })
    }
    else if (message.type === 'participant_left') {
      setParticipants(prev => prev.filter(p => p.nickname !== message.payload.nickname))
      setChatMessages(prev => {
        return [...prev, { nickname: message.payload.nickname, role: 'system', name: message.payload.nickname, time: new Date().toLocaleTimeString(), color: 'coral', text: `${message.payload.nickname} left the room.`, isSystemNotification: true, id: `${message.payload.nickname}-${Date.now()}` }]
      })
    }
    else if (message.type === 'chat_message') {
      setChatMessages(prev => {
        const last = prev[prev.length - 1]
        if (last && last.nickname === message.payload.nickname && last.text === message.payload.message) { return prev }
        return [
          ...prev,
          { nickname: message.payload.nickname, role: message.payload.role, name: message.payload.nickname, time: message.payload.timestamp ? new Date(message.payload.timestamp).toLocaleTimeString() : '', color: 'coral', text: message.payload.message, isSystemNotification: false, id: message.payload.id || `${message.payload.nickname}-${Date.now()}` }
        ]
      })
    }
    else if (message.type === 'participants') {
      setParticipants(message.payload.participants)
    }
    else if (message.type === 'chat_history') {
      setChatMessages(message.payload.messages.map((msg: { nickname: string; role: string; message: string; timestamp: Date; id: string }) => ({
        nickname: msg.nickname, role: msg.role, text: msg.message, timestamp: msg.timestamp, id: msg.id
      })))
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
    }
  }, API_BASE_URL)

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
    if (video.duration === 0) {
      latestStateRef.current = state
      return false
    }

    isProgrammaticChange.current = true

    const target = state.playback_position_seconds
    if (typeof target === 'number' && Number.isFinite(target)) {
      video.currentTime = target
    }

    if (state.is_playing) {
      // Attempt to play; handle autoplay policies gracefully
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
            } else {
              console.error('Failed to start playback:', err)
            }
          })
          .finally(() => {
            // Always re-apply the authoritative position after play attempt
            if (videoRef.current) {
              setCurrentTime(videoRef.current.currentTime)
            }
          })
      }
    } else {
      video.pause()
      setAutoplayBlocked(false)
    }

    setTimeout(() => {
      isProgrammaticChange.current = false
    }, 100)

    // Also update React state so the progress bar reflects the authoritative position
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime)
    }

    return true
  }, [])

  // Apply state on mount
  useEffect(() => {
    if (room && latestStateRef.current) {
      applyPlaybackState(latestStateRef.current)
    }
  }, [room, applyPlaybackState])

  // ---- Send playback update to backend ----
  // Migrated from wsRef.current.send(...) to connection.send(...)
  const sendPlaybackUpdate = (action: 'play' | 'pause' | 'seek', time: number) => {
    if (userRole !== 'host') { return }
    connection.send({ type: 'playback_update', action, playback_position_seconds: time })
  }

  // Handle chat input send — migrated to connection.send(...)
  const handleSendChat = () => {
    const trimmed = chatInput.trim()
    if (!trimmed || userRole === null) { return }
    connection.send({ type: 'chat_message', nickname: nickname || 'Anonymous', message: trimmed })
    setChatInput('')
  }

  // Handle nickname submission
  const handleNicknameSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = nickname.trim()
    if (!trimmed) { setNicknameError('Nickname cannot be empty'); return }
    if (trimmed.length < NICKNAME_MIN) { setNicknameError(`Nickname must be at least ${NICKNAME_MIN} character`); return }
    if (trimmed.length > NICKNAME_MAX) { setNicknameError(`Nickname must be at most ${NICKNAME_MAX} characters`); return }
    connection.send({ type: 'nickname', nickname: trimmed })
    setNickname(trimmed)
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
    if (videoRef.current) {
      videoRef.current.play()
    }
  }

  const handlePause = () => {
    if (videoRef.current) {
      videoRef.current.pause()
    }
  }

  const handleSeeked = () => {
    if (videoRef.current) {
      videoRef.current.currentTime = videoRef.current.currentTime
      sendPlaybackUpdate('seek', videoRef.current.currentTime)
      setCurrentTime(videoRef.current.currentTime)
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
    setIsVideoLoading(false)
    setCurrentTime(video.currentTime)

    // Apply any pending playback state now that video has metadata
    if (latestStateRef.current) {
      applyPlaybackState(latestStateRef.current)
    }
  }, [])

  const handlePlaying = useCallback(() => {
    setIsVideoLoading(false)
    setWasVideoError(false)
    setAutoplayBlocked(false)
  }, [])

  const handleWaiting = useCallback(() => {
    setIsVideoLoading(true)
  }, [])

  const handleCanPlay = useCallback((e: React.SyntheticEvent) => {
    setIsVideoLoading(false)
  }, [])

  const handleError = useCallback((e: React.SyntheticEvent) => {
    setWasVideoError(true)
    setIsVideoLoading(false)
    console.error('Video playback error:', e)
  }, [])

  // Viewer-only recovery for blocked audible autoplay
  const handleViewerJoinPlayback = () => {
    const video = videoRef.current
    if (!video) { return }
    const latest = latestStateRef.current
    isProgrammaticChange.current = true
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
      .finally(() => {
        setTimeout(() => { isProgrammaticChange.current = false }, 100)
      })
    } else {
      setTimeout(() => { isProgrammaticChange.current = false }, 100)
    }
  }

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
              <div className="host-nickname">{nickname || 'Host'}</div>
            )}
            <div className="sync-status" title="Connected and synchronized via WebSocket">
              <span className="status-dot"></span>
              {connection.wsStatus === 'connected' ? 'Live & Synced' : connection.wsStatus === 'connecting' ? 'Connecting' : 'Disconnected'}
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
            <div className="video-viewport">
              <div className="now-showing-ribbon">NOW SHOWING: {room?.filename}</div>
              <div className="halftone" />

              {/* Central play button - appears when playback is paused, disappears during active playback */}
              {!room && (
                <button
                  className="central-play-button"
                  onClick={() => {
                    if (videoRef.current) {
                      if (videoRef.current.paused || videoRef.current.currentTime === 0) {
                        videoRef.current.play()
                      } else {
                        videoRef.current.pause()
                      }
                      setIsPlayingState(!isPlayingState)
                    }
                  }}
                  aria-label="Join playback"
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
                  onCanPlay={handleCanPlay}
                  onPlaying={handlePlaying}
                  onWaiting={handleWaiting}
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
              <div className="eyebrow">NIGHTLY FEATURE</div>
              <h1>{room?.filename}</h1>
              {room && (
                <div className="status-tag">
                  {isPlayingState ? 'PLAYING' : 'PAUSED'}
                </div>
              )}
            </div>
          </section>

          <div className="controls-card">
            <div className="video-progress">
              {/* Play/pause button - reflects actual video playback state */}
              <button
                className="video-play-pause-button"
                onClick={() => {
                  if (videoRef.current && !isVideoLoading) {
                    if (isHost) {
                      setIsPlayingState(prev => !prev)
                      if (isPlayingState) { handlePause() }
                      else { handlePlay() }
                    }
                  }
                }}
                aria-label={isHost ? (isPlayingState ? 'Pause playback' : 'Resume playback') : 'Playback is controlled by the host'}
                disabled={!videoRef.current || isVideoLoading}
              >
                {videoRef.current ? (videoRef.current.paused ? (
                <span className="play-icon">▶️</span>
              ) : (
                <span className="pause-icon">⏸️</span>
              )) : (
                <span className="play-icon">▶️</span>
              )}
              </button>

              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: videoDuration > 0 ? (currentTime / videoDuration) * 100 : 0 }}
                  onClick={(e: React.MouseEvent) => {
                    if (!videoRef.current || videoDuration === 0) return
                    const targetTime = (e.clientX / videoRef.current.clientWidth) * videoDuration
                    if (typeof targetTime === 'number' && Number.isFinite(targetTime)) {
                      isProgrammaticChange.current = true
                      videoRef.current.currentTime = Math.max(0, Math.min(targetTime, videoDuration))
                      sendPlaybackUpdate('seek', videoRef.current.currentTime)
                      setCurrentTime(videoRef.current.currentTime)
                    }
                  }}
                />
                <div
                  className="progress-thumb"
                  onMouseDown={(e: React.MouseEvent) => {
                    e.preventDefault()
                    if (!videoRef.current || videoDuration === 0) return
                    isProgrammaticChange.current = true
                    const startX = e.clientX
                    const onMouseMove = (e: MouseEvent) => {
                      if (!videoRef.current) return
                      const clickX = (e.clientX - startX + videoRef.current.clientWidth / 2) / (videoRef.current.clientWidth || 1)
                      const targetTime = clickX * videoDuration
                      videoRef.current.currentTime = Math.max(0, Math.min(targetTime, videoDuration))
                      setCurrentTime(videoRef.current.currentTime)
                    }
                    const onMouseUp = () => {
                      isProgrammaticChange.current = false
                      document.removeEventListener('mousemove', onMouseMove)
                      document.removeEventListener('mouseup', onMouseUp)
                    }
                    document.addEventListener('mousemove', onMouseMove)
                    document.addEventListener('mouseup', onMouseUp)
                  }} />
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

          {/* HOST POWERS toolbar - shown only to host */}
          {isHost && (
            <div className="host-toolbar">
              <span className="host-toolbar-heading">HOST POWERS</span>
              <div style={{ padding: '4px 0', borderBottom: '1px solid var(--ink)', marginBottom: '8px' }} />
              <button
                className="host-toolbar-button host-pause-all"
                aria-label="Pause all playback"
                onClick={() => {
                  // Use connection.send which internally checks wsRef.current.readyState
                  connection.send({ type: 'playback_update', action: 'pause', playback_position_seconds: videoRef.current?.currentTime || 0 })
                }}
              >
                PAUSE ALL
              </button>
              <button
                className="host-toolbar-button host-lock-room"
                aria-label="Lock room"
                onClick={() => { setError('Lock room is not supported by the current backend') }}
              >
                LOCK ROOM
              </button>
              <button
                className="host-toolbar-button host-remove-viewer"
                aria-label="Remove viewer"
                onClick={() => { setError('Remove viewer is not supported by the current backend') }}
              >
                REMOVE VIEWER
              </button>
            </div>
          )}

          <aside className="room-lounge">
            {nicknamePrompt()}

            <section className="panel participants-panel">
              <div className="panel-title cyan-title"><span>IN THE ROOM</span><b>{participants.length}</b></div>
              <div className="participant-list">{participants.map((person) => <div className="participant" key={person.nickname}><div className={`avatar ${person.color}`}>{person.initial}</div><strong>{person.nickname}</strong><span className={`role ${person.role === 'host' ? 'host-role' : ''}`}>{person.role}</span></div>)}</div>
            </section>

            <section className="panel invite-panel">
              <div className="panel-title coral-title">INVITE FRIENDS</div>
              <p>Bring the whole crew. This room is better together.</p>
              <div className="invite-link"><span>watchparty.tv/r/{roomId}</span><button type="button" aria-label="Copy room link" onClick={() => navigator.clipboard?.writeText(`https://watchparty.tv/r/${roomId}`)}>⧉</button></div>
            </section>

            <section className="panel chat-panel">
              <div className="panel-title pink-title">CHAT <span>● LIVE</span></div>
              <div className="chat-history" aria-live="polite">{chatMessages.map((message, index) => <div className={`message-row ${message.role === 'system' ? 'other' : 'mine'}`} key={`${message.nickname}-${index}`}><div className="message-meta"><strong>{message.nickname}</strong><time>{message.time}</time></div><div className={`message-bubble ${message.color}`}>{message.text}</div></div>)}</div>
              <form className="chat-form" onSubmit={(event) => { event.preventDefault(); handleSendChat() }}><label className="sr-only" htmlFor="message">Chat message</label><input id="message" className="chat-input" value={chatInput} onChange={(event) => setChatInput(event.target.value)} placeholder="Say something..." /><button type="submit" className="send-button">SEND</button></form>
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