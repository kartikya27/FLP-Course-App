import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch, uploadLessonPdf } = vi.hoisted(() => ({ apiFetch: vi.fn(), uploadLessonPdf: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))
vi.mock('@/lib/upload-pdf', () => ({ MAX_PDF_MB: 30, uploadLessonPdf }))

import { CourseEditorPage } from '@/pages/CourseEditorPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const courseId = '22222222-2222-4222-8222-222222222222'
const batchId = '88888888-8888-4888-8888-888888888888'

beforeEach(() => {
  apiFetch.mockReset()
  uploadLessonPdf.mockReset()
})

describe('NotificationsPage', () => {
  it('sends a notification to a batch and lists what was sent', async () => {
    routeApi(apiFetch, {
      '/v1/admin/notifications': [
        { id: 'n1', title: 'Welcome', body: 'Hello all', audience: 'all', recipients: 12, sentAt: '2026-11-27T05:00:00.000Z' },
      ],
      '/v1/admin/courses': [],
      '/v1/admin/batches': [{ id: batchId, name: 'Evening Batch' }],
      '/v1/admin/students?page=1': { items: [], total: 0 },
      'POST /v1/admin/notifications': { recipients: 4 },
    })
    renderPage(<NotificationsPage />)

    expect(await screen.findByText('Hello all')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Send to'), 'batch')
    await userEvent.selectOptions(screen.getByLabelText('Batch'), await screen.findByRole('option', { name: 'Evening Batch' }))
    await userEvent.type(screen.getByLabelText('Title'), 'Class moved')
    await userEvent.type(screen.getByLabelText('Message'), 'Tonight we start at 8 PM.')
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', '/v1/admin/notifications')).toEqual({
        audience: 'batch',
        batchId,
        title: 'Class moved',
        body: 'Tonight we start at 8 PM.',
      }),
    )
  })

  it('asks which batch before sending', async () => {
    routeApi(apiFetch, {
      '/v1/admin/notifications': [],
      '/v1/admin/courses': [],
      '/v1/admin/batches': [],
      '/v1/admin/students?page=1': { items: [], total: 0 },
    })
    renderPage(<NotificationsPage />)

    await userEvent.selectOptions(await screen.findByLabelText('Send to'), 'batch')
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }))

    expect(screen.getByText('Choose the batch')).toBeInTheDocument()
  })
})

describe('CourseEditorPage PDF lessons', () => {
  const lesson = {
    id: '99999999-9999-4999-8999-999999999999',
    title: 'Workbook',
    type: 'pdf',
    durationSeconds: null,
    isFreePreview: false,
    bunnyVideoId: null,
    hasFile: false,
    body: null,
    sortOrder: 0,
  }
  const detail = {
    id: courseId,
    slug: 'start',
    title: 'Start Your Home Business',
    status: 'draft',
    pricePaise: 0,
    instructorName: 'Meera Kapoor',
    category: null,
    shortDescription: '',
    description: '',
    thumbnailUrl: null,
    validityDays: null,
    publishedAt: null,
    categoryId: null,
    createdAt: '2026-11-01T05:00:00.000Z',
    updatedAt: '2026-11-01T05:00:00.000Z',
    sections: [{ id: '55555555-5555-4555-8555-555555555551', title: 'Notes', sortOrder: 0, lessons: [lesson] }],
  }

  it('shows a PDF lesson without its file, and uploads the chosen PDF when saved', async () => {
    routeApi(apiFetch, {
      [`/v1/admin/courses/${courseId}`]: detail,
      '/v1/categories': [],
      [`PATCH /v1/admin/lessons/${lesson.id}`]: lesson,
    })
    uploadLessonPdf.mockResolvedValue(undefined)
    renderPage(<CourseEditorPage />, { path: '/courses/:id', at: `/courses/${courseId}` })

    expect(await screen.findByText('No PDF yet')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Edit Workbook' }))
    const dialog = await screen.findByRole('dialog')
    const file = new File(['%PDF-1.4'], 'workbook.pdf', { type: 'application/pdf' })
    await userEvent.upload(within(dialog).getByLabelText('PDF file'), file)
    expect(within(dialog).getByText('workbook.pdf')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }))

    await waitFor(() => expect(uploadLessonPdf).toHaveBeenCalledWith(lesson.id, file, expect.any(Function)))
  })

  it('refuses a file that is not a PDF', async () => {
    routeApi(apiFetch, { [`/v1/admin/courses/${courseId}`]: detail, '/v1/categories': [] })
    renderPage(<CourseEditorPage />, { path: '/courses/:id', at: `/courses/${courseId}` })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit Workbook' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.upload(within(dialog).getByLabelText('PDF file'), new File(['hi'], 'notes.docx', { type: 'application/msword' }), {
      applyAccept: false,
    })

    expect(within(dialog).getByText('Choose a PDF file')).toBeInTheDocument()
  })
})
