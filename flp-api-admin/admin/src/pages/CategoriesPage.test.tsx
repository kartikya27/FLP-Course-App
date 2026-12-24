import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { CategoriesPage } from '@/pages/CategoriesPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const business = { id: '33333333-3333-4333-8333-333333333333', name: 'Business', slug: 'business', sortOrder: 0, courseCount: 2 }

describe('CategoriesPage', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    routeApi(apiFetch, {
      '/v1/admin/categories': [business],
      'POST /v1/admin/categories': { ...business, id: '44444444-4444-4444-8444-444444444444', name: 'Wellness', slug: 'wellness', courseCount: 0 },
      [`PATCH /v1/admin/categories/${business.id}`]: { ...business, name: 'Business Growth' },
    })
  })

  it('lists categories with their course counts', async () => {
    renderPage(<CategoriesPage />)

    expect(await screen.findByText('Business')).toBeInTheDocument()
    expect(screen.getByText('business')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('adds a category', async () => {
    renderPage(<CategoriesPage />)
    await screen.findByText('Business')

    await userEvent.click(screen.getByRole('button', { name: /New category/ }))
    await userEvent.type(screen.getByLabelText('Name'), 'Wellness')
    await userEvent.click(screen.getByRole('button', { name: 'Add category' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', '/v1/admin/categories')).toEqual({ name: 'Wellness' }))
  })

  it('renames a category', async () => {
    renderPage(<CategoriesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Business' }))

    const name = screen.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Business Growth')
    await userEvent.click(screen.getByRole('button', { name: 'Save category' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PATCH', `/v1/admin/categories/${business.id}`)).toEqual({
        name: 'Business Growth',
        slug: 'business',
        sortOrder: 0,
      }),
    )
  })
})
