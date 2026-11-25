import { ApiError } from '@/lib/api'

// The API's own message when it sent one, otherwise a general one.
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
}
