import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface TusOptions {
  endpoint: string
  headers: Record<string, string>
  onProgress: (sent: number, total: number) => void
  onSuccess: () => void
}

const { apiFetch, uploads } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  uploads: [] as Array<{ file: File; options: TusOptions; start: ReturnType<typeof vi.fn>; abort: ReturnType<typeof vi.fn> }>,
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))
vi.mock('tus-js-client', () => ({
  Upload: class {
    start = vi.fn()
    abort = vi.fn()
    constructor(file: File, options: TusOptions) {
      uploads.push({ file, options, start: this.start, abort: this.abort })
    }
  },
}))

import { VideoUpload } from '@/components/VideoUpload'

const ticket = { videoId: 'vid-9', libraryId: 'lib-1', expiresAt: 2000000000, signature: 'sig', endpoint: 'https://video.bunnycdn.com/tusupload' }

function show(onUploaded = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <VideoUpload title="Welcome" hasVideo={false} onUploaded={onUploaded} />
    </QueryClientProvider>,
  )
  return onUploaded
}

describe('VideoUpload', () => {
  beforeEach(() => {
    apiFetch.mockReset().mockResolvedValue(ticket)
    uploads.length = 0
  })

  it('uploads the chosen file straight to Bunny with the signed headers', async () => {
    const onUploaded = show()
    const file = new File(['data'], 'welcome.mp4', { type: 'video/mp4' })

    await userEvent.upload(screen.getByLabelText('Video file'), file)

    await vi.waitFor(() => expect(uploads).toHaveLength(1))
    expect(apiFetch).toHaveBeenCalledWith('/v1/admin/videos/uploads', expect.objectContaining({ method: 'POST' }))
    const { options, start } = uploads[0]!
    expect(start).toHaveBeenCalled()
    expect(options.endpoint).toBe(ticket.endpoint)
    expect(options.headers).toEqual({ AuthorizationSignature: 'sig', AuthorizationExpire: '2000000000', VideoId: 'vid-9', LibraryId: 'lib-1' })

    act(() => options.onProgress(50, 100))
    expect(screen.getByText('50%')).toBeInTheDocument()

    act(() => options.onSuccess())
    expect(onUploaded).toHaveBeenCalledWith('vid-9')
    expect(screen.getByText(/Uploaded welcome.mp4/)).toBeInTheDocument()
  })

  it('can cancel an upload', async () => {
    show()
    await userEvent.upload(screen.getByLabelText('Video file'), new File(['d'], 'a.mp4', { type: 'video/mp4' }))
    await vi.waitFor(() => expect(uploads).toHaveLength(1))

    await userEvent.click(screen.getByRole('button', { name: /Cancel/ }))

    expect(uploads[0]!.abort).toHaveBeenCalledWith(true)
    expect(screen.getByRole('button', { name: /Upload video/ })).toBeInTheDocument()
  })
})
