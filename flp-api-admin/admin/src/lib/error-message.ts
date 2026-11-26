import { ApiError } from '@/lib/api'

// The API's own message when it sent one. A request the browser couldn't send at all (no
// connection, or the API not allowing this site) fails with a TypeError from fetch.
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof TypeError) {
    return "Couldn't reach the FLP server. Check your internet connection and try again."
  }
  return 'Something went wrong. Please try again.'
}
