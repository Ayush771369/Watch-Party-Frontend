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

interface UploadAcceptedResponse {
  filename: string
  job_id: string
  status: 'queued'
}

interface UploadJobStatus {
  filename: string
  job_id: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  video_id: string | null
  error: string | null
}

const features = [
  { number: '1', title: 'DROP A VIDEO', description: 'Upload it once. We open the room.', tone: 'yellow' },
  { number: '2', title: 'GRAB THE LINK', description: 'Send it to your friends. No sign-up.', tone: 'cream' },
  { number: '3', title: 'PRESS PLAY TOGETHER', description: 'Everyone stays in sync.', tone: 'coral' },
]

export default function Page() {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState('')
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

  const waitForUploadProcessing = async (jobId: string): Promise<UploadResult> => {
    while (true) {
      const response = await fetch(`${API_BASE_URL}/videos/upload/${encodeURIComponent(jobId)}`)
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.detail || `Failed to check video processing status (${response.status})`)
      }

      const job = await response.json() as UploadJobStatus
      if (job.status === 'completed') {
        if (!job.video_id) {
          throw new Error('Video processing completed without a video ID.')
        }
        return { video_id: job.video_id, filename: job.filename }
      }
      if (job.status === 'failed') {
        throw new Error(job.error || 'Video processing failed.')
      }
      if (job.status !== 'queued' && job.status !== 'processing') {
        throw new Error(`Unexpected video processing status: ${job.status}`)
      }

      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }

  const handleUpload = async (file: File) => {
    setUploading(true)
    setError('')
    setUploadResult(null)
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
      const uploadPromise = new Promise<UploadAcceptedResponse>((resolve, reject) => {
        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const response = JSON.parse(xhr.responseText)
              if (typeof response.job_id !== 'string' || typeof response.filename !== 'string' || response.status !== 'queued') {
                reject(new Error('The server returned an invalid upload job.'))
                return
              }
              resolve(response as UploadAcceptedResponse)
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

      const acceptedJob = await uploadPromise
      setUploadProgress(100)
      const result = await waitForUploadProcessing(acceptedJob.job_id)
      setUploadResult(result)
      setSelectedFile(null)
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

      // Stash the plaintext secret — the backend only kept the hash, so this is
      // the sole copy that can prove this browser created the room.
      try {
        localStorage.setItem(`host_secret_${roomData.room_id}`, hostSecret)
      } catch (err) {
        console.error('Failed to save host secret:', (err as Error).message || err)
      }

      // Copy the invite link without delaying navigation to the room.
      const roomUrl = `${FRONTEND_BASE_URL}/room/${roomData.room_id}`
      void copyToClipboard(roomUrl)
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
  const processingUpload = uploading && uploadProgress >= 100

  // Copy invite link to clipboard
  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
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
      } catch (fallbackErr) {
        console.error('Fallback copy failed:', fallbackErr)
      }
      document.body.removeChild(textArea)
    }
  }

  const handleReset = () => {
    setSelectedFile(null)
    setError('')
    setUploadResult(null)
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
          </div>
        </div>

        <div className="control-stack">
          {/* v0-inspired upload-card */}
          <section className="upload-card">
            <h2 className="upload-card-heading">
              {uploadResult ? 'VIDEO READY' : 'DROP YOUR MOVIE'}
            </h2>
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
                  <p className="dropzone-title">Release to add your video</p>
                ) : (
                  <label className="dropzone-title" htmlFor="video-file">
                    {uploadResult
                      ? `${uploadResult.filename} is ready — create a room to watch`
                      : selectedFile?.name ?? 'Drag a video here, or browse files'}
                  </label>
                )}
              </div>
            </div>
            {uploading && (
              <div className="upload-progress">
                <p className="upload-progress-label" aria-live="polite">
                  {processingUpload ? 'PROCESSING VIDEO…' : `UPLOADING… ${uploadProgress}%`}
                </p>
                <div
                  className={`upload-progress-track ${processingUpload ? 'is-processing' : ''}`}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={processingUpload ? undefined : 100}
                  aria-valuenow={processingUpload ? undefined : uploadProgress}
                  aria-valuetext={processingUpload ? 'Processing video' : `Uploading ${uploadProgress}%`}
                  aria-label="Upload progress"
                >
                  <div
                    className="upload-progress-fill"
                    style={{ width: processingUpload ? '35%' : `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              className="upload-card-action"
              onClick={() => {
                if (uploadResult) {
                  handleCreateRoom()
                } else if (selectedFile) {
                  handleUpload(selectedFile)
                }
              }}
              disabled={busy || (!uploadResult && !selectedFile)}
            >
              {creatingRoom
                ? 'CREATING ROOM…'
                : processingUpload
                  ? 'PROCESSING VIDEO…'
                  : uploading
                    ? `UPLOADING… ${uploadProgress}%`
                    : uploadResult
                      ? 'CREATE ROOM & WATCH'
                      : !selectedFile
                        ? 'CREATE ROOM!'
                        : 'UPLOAD VIDEO'}
            </button>
          </section>

          <div className="room-panel">
            <p>GOT A ROOM CODE?</p>
            <div className="room-code-row">
              <input type="text" placeholder="Enter room code" className="room-code-input" />
              <button className="jump-in-btn">JUMP IN</button>
            </div>
          </div>

        </div>
      </section>

      {error && (
        <div
          className="error-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setError('')
            }
          }}
        >
          <section
            className="error-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="upload-error-title"
            aria-describedby="upload-error-message"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setError('')
              }
            }}
          >
            <div className="error-dialog-topline">
              <p className="error-dialog-kicker">WATCH PARTY · FILE CHECK</p>
              <button
                type="button"
                className="error-dialog-close"
                onClick={() => setError('')}
                autoFocus
              >
                CLOSE
              </button>
            </div>
            <h2 id="upload-error-title">
              {error.startsWith('Invalid file type') ? 'WRONG FILE TYPE!' : 'UH-OH!'}
            </h2>
            <p id="upload-error-message" className="error-dialog-message">{error}</p>
            <div className="error-dialog-actions">
              {selectedFile && !uploading && (
                <button
                  type="button"
                  className="error-dialog-retry"
                  onClick={() => handleUpload(selectedFile)}
                >
                  TRY AGAIN
                </button>
              )}
              <button
                type="button"
                className="error-dialog-reset"
                onClick={handleReset}
                disabled={busy}
              >
                START OVER
              </button>
            </div>
          </section>
        </div>
      )}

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