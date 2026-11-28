import { cn } from '@/lib/utils'

const tones = {
  green: 'bg-brand-green/12 text-[#2f7d5d] ring-brand-green/35',
  blue: 'bg-brand-blue/10 text-brand-blue ring-brand-blue/20',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  gray: 'bg-slate-100 text-slate-600 ring-slate-500/20',
} as const

const byValue: Record<string, { label: string; tone: keyof typeof tones }> = {
  published: { label: 'Published', tone: 'green' },
  draft: { label: 'Draft', tone: 'gray' },
  archived: { label: 'Archived', tone: 'amber' },
  scheduled: { label: 'Scheduled', tone: 'blue' },
  live: { label: 'Live now', tone: 'red' },
  ended: { label: 'Ended', tone: 'gray' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  active: { label: 'Active', tone: 'green' },
  blocked: { label: 'Blocked', tone: 'red' },
  revoked: { label: 'Revoked', tone: 'gray' },
  expired: { label: 'Expired', tone: 'amber' },
  paid: { label: 'Paid', tone: 'green' },
  created: { label: 'Not completed', tone: 'amber' },
  failed: { label: 'Failed', tone: 'red' },
  refunded: { label: 'Refunded', tone: 'gray' },
  open: { label: 'Open', tone: 'amber' },
  answered: { label: 'Answered', tone: 'green' },
  inactive: { label: 'Inactive', tone: 'gray' },
  completed: { label: 'Completed', tone: 'gray' },
  pending: { label: 'Waiting for Zoom', tone: 'amber' },
  copying: { label: 'Saving to cloud', tone: 'blue' },
  ready: { label: 'Saved', tone: 'green' },
  // Chapter quiz attempts.
  grading: { label: 'AI checking', tone: 'blue' },
  graded: { label: 'Marked', tone: 'green' },
  needs_review: { label: 'Needs your marks', tone: 'amber' },
}

export function StatusBadge({ value, className }: { value: string; className?: string }) {
  const meta = byValue[value] ?? { label: value, tone: 'gray' as const }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap',
        tones[meta.tone],
        className,
      )}
    >
      {meta.label}
    </span>
  )
}
