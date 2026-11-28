import { MessageCircleQuestion, MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAdminDoubts } from '@/api/hooks'
import { useAuth } from '@/auth/AuthProvider'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { formatIstDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

type Filter = 'open' | 'answered' | undefined

const filters: Array<{ value: Filter; label: string }> = [
  { value: 'open', label: 'Waiting for an answer' },
  { value: 'answered', label: 'Answered' },
  { value: undefined, label: 'All' },
]

export function DoubtsPage() {
  const [status, setStatus] = useState<Filter>('open')
  const doubts = useAdminDoubts(status)
  const isTeacher = useAuth().status === 'teacher'

  return (
    <>
      <PageHeader
        title="Doubts"
        description={
          isTeacher
            ? "Questions students ask in the courses you teach. Your answers show with your name and a teacher badge."
            : "Questions students ask in each course's Q&A. Your answers show with an FLP team badge."
        }
      />
      <div className="bg-muted mb-4 inline-flex rounded-lg p-1" role="tablist">
        {filters.map((f) => (
          <button
            key={f.label}
            role="tab"
            aria-selected={status === f.value}
            onClick={() => setStatus(f.value)}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              status === f.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {doubts.isPending ? (
        <LoadingRows />
      ) : doubts.isError ? (
        <ErrorState error={doubts.error} onRetry={() => doubts.refetch()} />
      ) : doubts.data.length === 0 ? (
        <EmptyState
          icon={MessageCircleQuestion}
          title={status === 'open' ? 'All caught up' : 'No doubts here'}
          message={status === 'open' ? 'Every doubt has an answer.' : 'Doubts appear when students ask in a course.'}
        />
      ) : (
        <ul className="space-y-3">
          {doubts.data.map((d) => (
            <li key={d.id}>
              <Link
                to={`/doubts/${d.id}`}
                className="bg-background hover:border-primary/40 block rounded-lg border p-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{d.title}</p>
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{d.bodyPreview}</p>
                  </div>
                  <StatusBadge value={d.status} />
                </div>
                <p className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="text-primary font-medium">{d.course.title}</span>
                  {d.lesson ? <span>{d.lesson.title}</span> : null}
                  <span>{d.author.displayName}</span>
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="size-3" /> {d.replyCount}
                  </span>
                  <span>{formatIstDateTime(d.lastActivityAt)}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
