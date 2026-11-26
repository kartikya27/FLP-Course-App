import { CheckCircle2, Film, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Upload as TusUpload } from 'tus-js-client'
import { useCreateVideoUpload } from '@/api/hooks'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/error-message'

type State =
  | { step: 'idle' }
  | { step: 'uploading'; fileName: string; percent: number }
  | { step: 'done'; fileName: string }
  | { step: 'error'; message: string }

// Reads a video file's length in the browser, so the lesson duration fills itself in.
function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    const finish = (value: number | null) => {
      URL.revokeObjectURL(url)
      resolve(value)
    }
    video.preload = 'metadata'
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null)
    video.onerror = () => finish(null)
    video.src = url
  })
}

// Uploads a lesson video from this computer straight to Bunny Stream (resumable, with progress).
export function VideoUpload({
  title,
  hasVideo,
  onUploaded,
  onUploadingChange,
  onDuration,
}: {
  title: string
  hasVideo: boolean
  onUploaded: (videoId: string) => void
  onUploadingChange?: (uploading: boolean) => void
  onDuration?: (seconds: number) => void
}) {
  const ticket = useCreateVideoUpload()
  const input = useRef<HTMLInputElement>(null)
  const upload = useRef<TusUpload | null>(null)
  const [state, setState] = useState<State>({ step: 'idle' })
  const uploading = state.step === 'uploading'

  useEffect(() => onUploadingChange?.(uploading), [uploading, onUploadingChange])

  // Leaving the page mid-upload would lose it, so the browser asks first.
  useEffect(() => {
    if (!uploading) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [uploading])

  useEffect(() => () => void upload.current?.abort(), [])

  const start = async (file: File) => {
    setState({ step: 'uploading', fileName: file.name, percent: 0 })
    readDuration(file).then((seconds) => seconds && onDuration?.(seconds))
    let t
    try {
      t = await ticket.mutateAsync(title.trim() || file.name)
    } catch (err) {
      setState({ step: 'error', message: errorMessage(err) })
      return
    }
    const tus = new TusUpload(file, {
      endpoint: t.endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      headers: {
        AuthorizationSignature: t.signature,
        AuthorizationExpire: String(t.expiresAt),
        VideoId: t.videoId,
        LibraryId: t.libraryId,
      },
      metadata: { filetype: file.type, title: title.trim() || file.name },
      onProgress: (sent, total) =>
        setState({ step: 'uploading', fileName: file.name, percent: total ? Math.round((sent / total) * 100) : 0 }),
      onSuccess: () => {
        upload.current = null
        setState({ step: 'done', fileName: file.name })
        onUploaded(t.videoId)
      },
      onError: () => {
        upload.current = null
        setState({ step: 'error', message: 'The upload stopped. Check your connection and try again.' })
      },
    })
    upload.current = tus
    tus.start()
  }

  const cancel = () => {
    void upload.current?.abort(true)
    upload.current = null
    setState({ step: 'idle' })
  }

  return (
    <div className="space-y-2 rounded-[10px] border border-dashed p-4">
      <input
        ref={input}
        type="file"
        accept="video/*"
        className="hidden"
        aria-label="Video file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void start(file)
        }}
      />
      {state.step === 'uploading' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <Film className="size-4 shrink-0" />
              <span className="truncate">{state.fileName}</span>
            </span>
            <span className="text-muted-foreground tabular-nums">{state.percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={state.percent}
            className="bg-muted h-2 overflow-hidden rounded-full"
          >
            <div className="bg-primary h-full transition-all" style={{ width: `${state.percent}%` }} />
          </div>
          <div className="flex items-center justify-between">
            <p className="text-muted-foreground text-xs">Keep this window open until the upload finishes.</p>
            <Button type="button" variant="ghost" size="sm" onClick={cancel}>
              <X className="size-4" /> Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            {state.step === 'done' ? (
              <p className="flex items-center gap-2 font-medium text-green-700">
                <CheckCircle2 className="size-4" /> Uploaded {state.fileName}. Save the lesson to keep it.
              </p>
            ) : hasVideo ? (
              <p className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4 text-green-700" /> A video is attached
              </p>
            ) : (
              <p className="text-muted-foreground">Upload the lesson video from this computer.</p>
            )}
            {state.step === 'error' ? <p className="text-destructive mt-1">{state.message}</p> : null}
            {state.step === 'done' || hasVideo ? (
              <p className="text-muted-foreground mt-1 text-xs">Bunny takes a few minutes to prepare it for playback.</p>
            ) : null}
          </div>
          <Button type="button" variant={hasVideo || state.step === 'done' ? 'outline' : 'default'} onClick={() => input.current?.click()}>
            <Upload className="size-4" /> {hasVideo || state.step === 'done' ? 'Replace video' : 'Upload video'}
          </Button>
        </div>
      )}
    </div>
  )
}
