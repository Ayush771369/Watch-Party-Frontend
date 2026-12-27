'use client'

import { ChangeEvent, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

// API base URL - matches backend config
const API_BASE_URL = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000')
  : 'http://localhost:8000'

const FRONTEND_BASE_URL = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_FRONTEND_BASE_URL || 'http://localhost:3000')
  : 'http://localhost:3000'

interface UploadResult {
  filename: string
  video_id: string
}

interface RoomCreationResult {
  room_id: string
}


const features = [
  { number: '1', title: 'DROP A VIDEO', description: 'Upload it once. We open the room.', tone: 'yellow' },
  { number: '2', title: 'GRAB THE LINK', description: 'Send it to your friends. No sign-up.', tone: 'cream' },
  { number: '3', title: 'PRESS PLAY TOGETHER', description: 'Everyone stays in sync.', tone: 'coral' },
]

export default function Page() {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null)
  const [showUploadSuccessPopup, setShowUploadSuccessPopup] = useState(false)
  const [roomResult, setRoomResult] = useState<RoomCreationResult | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)

  const ALLOWED_TYPES = [
    'video/mp4',
    'video/webm',
    'video/x-matroska', // .mkv
    'video/quicktime',  // .mov
    'video/x-msvideo',  // .avi
  ]

  const validateAndSetFile = (file: File) => {
    setError('')
    setUploadResult(null)
    setShowUploadSuccessPopup(false)
    setRoomResult(null)
    setCopied(false)

    if (!file) {
      return false
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError(`Invalid file type: ${file.type || 'unknown'}. Allowed types: MP4, WebM, MKV, MOV, AVI`)
      return false
    }

    // The backend rejects zero-length files; catch it before the upload starts.
    if (file.size === 0) {
      setError('This file is empty. Zero-length files cannot be used.')
      return false
    }

    setSelectedFile(file)
    setFileName(file.name)
    return true
  }

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const valid = validateAndSetFile(file)
    if (valid) {
      handleUpload(file)
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    if (uploading || creatingRoom) {
      return
    }
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    if (uploading || creatingRoom) {
      return
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    if (uploading || creatingRoom) {
      return
    }
    dragDepthRef.current = 0
    setIsDragging(false)
    validateAndSetFile(e.dataTransfer.files[0])
  }

  const handleUpload = async (file: File) => {
    setUploading(true)
    setError('')
    setUploadResult(null)
    setShowUploadSuccessPopup(false)
    setRoomResult(null)
    setCopied(false)
    setUploadProgress(0)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const xhr = new XMLHttpRequest()

      // Track upload progress
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const percentComplete = Math.round((e.loaded / e.total) * 100)
          setUploadProgress(percentComplete)
        }
      })

      // Create promise for XHR
      const uploadPromise = new Promise((resolve, reject) => {
        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const response = JSON.parse(xhr.responseText)
              resolve(response)
            } catch {
              reject(new Error('Failed to parse server response'))
            }
          } else {
            try {
              const errorResponse = JSON.parse(xhr.responseText)
              reject(new Error(errorResponse.detail || `Upload failed with status ${xhr.status}`))
            } catch {
              reject(new Error(`Upload failed with status ${xhr.status}`))
            }
          }
        })

        xhr.addEventListener('error', () => {
          reject(new Error('Network error. Please check if the server is running.'))
        })

        xhr.addEventListener('abort', () => {
          reject(new Error('Upload was cancelled'))
        })
      })

      xhr.open('POST', `${API_BASE_URL}/videos/upload`)
      xhr.send(formData)

      const result = await uploadPromise
      setUploadResult(result as UploadResult | null)
      setShowUploadSuccessPopup(true)
      setSelectedFile(null)
      setFileName('')
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch (err) {
      setError((err as Error).message || 'An unexpected error occurred')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const generateOwnerId = () => {
    // Generate a simple owner ID for this session
    return `user_${Date.now().toString(36)}`
  }

  const [creatingRoom, setCreatingRoom] = useState(false)

  const handleCreateRoom = async () => {
    if (!uploadResult?.video_id) {
      setError('No video uploaded. Please upload a video first.')
      return
    }

    setCreatingRoom(true)
    setError('')
    setCopied(false)

    try {
      // Generate a one-time host secret (backend stores only a bcrypt hash).
      // Keep the plaintext in localStorage so this browser can prove host identity later.
      const hostSecret = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')

      const response = await fetch(`${API_BASE_URL}/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          video_id: uploadResult.video_id,
          owner_id: generateOwnerId(),
          host_secret: hostSecret,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.detail || `Failed to create room (${response.status})`)
      }

      const roomData = await response.json()
      setRoomResult(roomData)

      // Stash the plaintext secret — the backend only kept the hash, so this is
      // the sole copy that can prove this browser created the room.
      try {
        localStorage.setItem(`host_secret_${roomData.room_id}`, hostSecret)
      } catch (err) {
        console.error('Failed to save host secret:', (err as Error).message || err)
      }

      // Construct room URL and copy to clipboard
      const roomUrl = `${FRONTEND_BASE_URL}/room/${roomData.room_id}`
      await copyToClipboard(roomUrl)

      // Navigate to room page
      router.push(`/room/${roomData.room_id}`)
    } catch (err) {
      setError((err as Error).message || 'Failed to create room')
    } finally {
      setCreatingRoom(false)
    }
  }

  const formatFileSize = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return ''
    }
    const units = ['B', 'KB', 'MB', 'GB']
    let value = bytes
    let unitIndex = 0
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024
      unitIndex += 1
    }
    const decimals = value >= 100 || unitIndex === 0 ? 0 : 1
    return `${value.toFixed(decimals)} ${units[unitIndex]}`
  }

  const busy = uploading || creatingRoom

  // Copy invite link to clipboard
  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch (err) {
      console.error('Failed to copy to clipboard:', (err as Error).message || err)
      // Fallback for older browsers
      const textArea = document.createElement('textarea')
      textArea.value = text
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        setCopied(true)
        setTimeout(() => setCopied(false), 3000)
      } catch (fallbackErr) {
        console.error('Fallback copy failed:', fallbackErr)
      }
      document.body.removeChild(textArea)
    }
  }

  const handleReset = () => {
    setSelectedFile(null)
    setFileName('')
    setError('')
    setUploadResult(null)
    setShowUploadSuccessPopup(false)
    setRoomResult(null)
    setCopied(false)
    setIsDragging(false)
    dragDepthRef.current = 0
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <main className="site-shell">
      <section className="top-grid">
        <div className="hero-panel">
          <div className="hero-content">
            <p className="issue-label">ISSUE #1 · MOVIE NIGHT, TOGETHER</p>
            <h1 className="hero-title">
              <span>WATCH</span>
            </h1>
            <h1 className="hero-title">
              <span className="party-cream">PARTY!</span>
            </h1>
            <p className="tagline">Bring your video. Invite your people. Press play together.</p>
          </div>
        </div>

        <div className="control-stack">
          {/* v0-inspired upload-card */}
          <section className="upload-card">
            <h2 className="upload-card-heading">DROP YOUR MOVIE</h2>
            <div
              className={`drop-zone ${isDragging ? 'dragging' : ''} ${busy ? 'dropzone-disabled' : ''}`}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                accept="video/mp4,video/webm,video/x-matroska,video/quicktime,video/x-msvideo,.mp4,.webm,.mkv,.mov,.avi"
                disabled={busy}
                className="file-input"
                id="video-file"
                aria-label="Choose a video file from your device"
              />
              <div className="dropzone-inner">
                {isDragging ? (
                  <>
                    <p className="dropzone-title">Release to add your video</p>
                  </>
                ) : (
                  <>
                    <p className="dropzone-title">Drop your video here</p>
                    <span className="dropzone-cta" onClick={() => fileInputRef.current?.click()}>
Choose video
</span>
                    <p className="dropzone-formats">
                      <span className="formats-label">Supported formats:</span> MP4 · WebM · MKV · MOV · AVI
                    </p>
                  </>
                )}
              </div>
            </div>
          </section>

          <div className="room-panel">
            <p>GOT A ROOM CODE?</p>
            <input type="text" placeholder="Enter room code" className="room-code-input" />
            <button className="jump-in-btn">JUMP IN</button>
          </div>

          <div className="progress-container">
            {uploading && (
              <div
                className="progress-bar"
                role="progressbar"
                aria-valuenow={uploadProgress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Upload progress"
              >
                <div
                  className="progress-fill"
                  style={{ width: `${uploadProgress}%` }}
                />
                <span className="progress-text">
                  {uploadProgress < 100 ? `Uploading… ${uploadProgress}%` : 'Processing…'}
                </span>
              </div>
            )}
          </div>

          {error && (
            <div className="error-message" role="alert">
              <svg className="error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              <div className="error-content">
                <span>{error}</span>
                {selectedFile && !uploading && (
                  <button type="button" onClick={() => handleUpload(selectedFile!)} className="retry-btn">
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {uploadResult && showUploadSuccessPopup && !roomResult && (
            <aside className="upload-ready-toast" role="status" aria-live="polite">
              <button
                type="button"
                className="upload-ready-dismiss"
                onClick={() => setShowUploadSuccessPopup(false)}
                aria-label="Dismiss upload confirmation"
              >
                ×
              </button>
              <p className="upload-ready-label">UPLOAD COMPLETE</p>
              <h2>Movie night is ready.</h2>
              <p className="upload-ready-copy">
                {uploadResult.filename} is ready. Create a room and head in to watch.
              </p>
              <button
                type="button"
                className="upload-ready-action"
                onClick={handleCreateRoom}
                disabled={creatingRoom}
              >
                {creatingRoom ? 'CREATING ROOM…' : 'CREATE ROOM & WATCH'}
              </button>
            </aside>
          )}

          {roomResult && (
            <div className="room-success-message" role="status">
              <svg className="success-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
              <div className="success-content">
                <p className="success-title">Room created!</p>
                <p className="success-detail">
                  <strong>Room ID:</strong> <code>{roomResult.room_id}</code>
                </p>
                <p className="success-detail copied-notice">
                  {copied ? '✓ Link copied to clipboard!' : 'Copying link…'}
                </p>
              </div>
            </div>
          )}

          <div className="button-group">
            {selectedFile && !uploadResult && (
              <button onClick={() => handleUpload(selectedFile)} disabled={busy} className="upload-btn">
                {uploading ? `Uploading… ${uploadProgress}%` : 'Upload video'}
              </button>
            )}

            {uploadResult && !roomResult && !showUploadSuccessPopup && (
              <button onClick={handleCreateRoom} disabled={creatingRoom} className="create-room-btn">
                {creatingRoom ? 'Creating your room…' : 'Create my watch party'}
              </button>
            )}

            {(selectedFile || uploadResult || error) && (
              <button onClick={handleReset} disabled={busy} className="reset-btn">
                Start over
              </button>
            )}
          </div>
        </div>
      </section>


         {/* v0-inspired benefits section — separate 3-column grid below top-grid */}
        <section className="features">
          <div className="feature-card yellow">
            <span className="feature-number">01</span>
            <h2>DROP A VIDEO</h2>
            <p>Upload it once. We open the room.</p>
          </div>
          <div className="feature-card cream">
            <span className="feature-number">02</span>
            <h2>GRAB THE LINK</h2>
            <p>Send it to your friends. No sign-up.</p>
          </div>
          <div className="feature-card coral">
            <span className="feature-number">03</span>
            <h2>PRESS PLAY TOGETHER</h2>
            <p>Everyone stays in sync.</p>
          </div>
        </section>

        <footer>
          <p>Watch Party — movie nights, together.</p>
        </footer>
  </main>
  );
}