import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'

describe('errorMessage', () => {
  it('shows the API message', () => {
    expect(errorMessage(new ApiError(409, 'SLUG_TAKEN', 'That slug is taken'))).toBe('That slug is taken')
  })

  it('says when the server could not be reached', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/Couldn't reach the FLP server/)
  })

  it('falls back to a general message', () => {
    expect(errorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.')
  })
})
