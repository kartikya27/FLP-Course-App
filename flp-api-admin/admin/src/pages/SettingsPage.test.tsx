import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch, updateUser } = vi.hoisted(() => ({ apiFetch: vi.fn(), updateUser: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser } } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { SettingsPage } from '@/pages/SettingsPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

describe('SettingsPage', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    updateUser.mockReset()
    localStorage.clear()
  })

  it('saves the admin’s name', async () => {
    routeApi(apiFetch, { 'PATCH /v1/me': { id: 'staff-1', role: 'admin', fullName: 'Kartik', phone: null, email: null, status: 'active' } })
    renderPage(<SettingsPage />)

    const name = screen.getByLabelText('Your name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Kartik')
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PATCH', '/v1/me')).toEqual({ fullName: 'Kartik' }))
  })

  it('changes the password only when both entries match', async () => {
    updateUser.mockResolvedValue({ error: null })
    renderPage(<SettingsPage />)

    await userEvent.type(screen.getByLabelText('New password'), 'Brand-new-pass1')
    await userEvent.type(screen.getByLabelText('New password again'), 'Brand-new-pass2')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('The two passwords are different')).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()

    await userEvent.clear(screen.getByLabelText('New password again'))
    await userEvent.type(screen.getByLabelText('New password again'), 'Brand-new-pass1')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ password: 'Brand-new-pass1' }))
    expect(screen.getAllByRole('button', { name: 'Show password' })).toHaveLength(2)
  })
})
