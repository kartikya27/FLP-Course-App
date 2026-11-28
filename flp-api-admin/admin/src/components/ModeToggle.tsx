import { Monitor, School } from 'lucide-react'
import type { AttendanceMode } from '@/api/types'
import { cn } from '@/lib/utils'

const options: Array<{ value: AttendanceMode; label: string; icon: typeof Monitor }> = [
  { value: 'online', label: 'Online', icon: Monitor },
  { value: 'offline', label: 'Offline', icon: School },
]

// Online (joins from the app) or offline (in the classroom), as two small buttons.
export function ModeToggle({
  value,
  onChange,
  disabled,
  label,
}: {
  value: AttendanceMode
  onChange: (mode: AttendanceMode) => void
  disabled?: boolean
  // Names the group for screen readers, e.g. "How Asha attends".
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="bg-muted inline-flex rounded-md p-0.5">
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          disabled={disabled}
          onClick={() => value !== option && onChange(option)}
          className={cn(
            'focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium outline-none focus-visible:ring-[3px] disabled:opacity-50',
            value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="size-3.5" />
          {text}
        </button>
      ))}
    </div>
  )
}
