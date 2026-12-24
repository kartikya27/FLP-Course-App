import { describe, expect, it } from 'vitest'
import { missingSettings } from '@/lib/config'

describe('missingSettings', () => {
  it('names every build setting that is missing or blank', () => {
    expect(missingSettings({ VITE_API_URL: 'https://api.flp.test', VITE_SUPABASE_URL: '  ' })).toEqual([
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
    ])
  })

  it('is empty when all are set', () => {
    expect(
      missingSettings({
        VITE_API_URL: 'https://api.flp.test',
        VITE_SUPABASE_URL: 'https://abc.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_x',
      }),
    ).toEqual([])
  })
})
