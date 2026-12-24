import { useEffect, useState } from 'react'

// The current time, refreshed every `everyMs`, so "starts soon" and "ends at" stay current on screen.
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}
