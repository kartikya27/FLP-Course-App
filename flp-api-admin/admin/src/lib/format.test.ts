import { describe, expect, it } from 'vitest'
import { formatIstDateTime, formatPrice, fromIstInput, rupeesToPaise, toIstInput } from '@/lib/format'

describe('formatPrice', () => {
  it.each([
    [0, 'Free'],
    [199900, '₹1,999'],
    [49950, '₹499.50'],
    [12345678900, '₹12,34,56,789'],
  ])('%s → %s', (paise, text) => {
    expect(formatPrice(paise)).toBe(text)
  })
})

describe('IST date handling', () => {
  it('shows a moment in IST', () => {
    expect(formatIstDateTime('2026-10-29T14:00:00.000Z')).toBe('29 Oct 2026, 7:30 PM')
  })

  it('round-trips the IST date-time input', () => {
    expect(toIstInput('2026-10-29T14:00:00.000Z')).toBe('2026-10-29T19:30')
    expect(fromIstInput('2026-10-29T19:30')).toBe('2026-10-29T14:00:00.000Z')
    expect(fromIstInput('not a date')).toBeNull()
  })
})

describe('rupeesToPaise', () => {
  it.each([
    ['1999', 199900],
    ['1,999.50', 199950],
    ['0', 0],
    ['', null],
    ['-5', null],
    ['abc', null],
  ])('%s → %s', (text, paise) => {
    expect(rupeesToPaise(text)).toBe(paise)
  })
})
