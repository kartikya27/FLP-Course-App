import logoUrl from '@/assets/flp-logo.png'
import { cn } from '@/lib/utils'

// FLP Worldwides lockup (mark + wordmark), transparent background.
export function Logo({ className }: { className?: string }) {
  return <img src={logoUrl} alt="FLP Worldwides" className={cn('h-9 w-auto', className)} />
}
