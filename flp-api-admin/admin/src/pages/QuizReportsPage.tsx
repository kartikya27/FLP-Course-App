import { FileCheck2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useQuizReports, type QuizReportFilter } from '@/api/hooks'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatIstDateTime } from '@/lib/format'
import { quizScore as score } from '@/lib/quiz'
import { cn } from '@/lib/utils'

const filters: Array<{ value: QuizReportFilter; label: string }> = [
  { value: 'todo', label: 'To check' },
  { value: 'needs_review', label: 'Needs your marks' },
  { value: 'all', label: 'All' },
]

// Students' chapter quiz answers, marked by the AI, for the teacher to check.
export function QuizReportsPage() {
  const [filter, setFilter] = useState<QuizReportFilter>('todo')
  const reports = useQuizReports(filter)
  const counts = reports.data?.counts

  return (
    <>
      <PageHeader
        title="Quiz reports"
        description="Each time a student finishes a chapter quiz, the AI marks the answers and the report lands here. Check it, change a mark if the AI got it wrong, and leave a note."
      />
      <div role="tablist" aria-label="Show" className="bg-muted mb-4 inline-flex rounded-md p-0.5">
        {filters.map((f) => {
          const n = f.value === 'todo' ? (counts ? counts.needsReview + counts.unreviewed : 0) : f.value === 'needs_review' ? (counts?.needsReview ?? 0) : 0
          return (
            <button
              key={f.value}
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                'rounded px-3 py-1.5 text-sm font-medium',
                filter === f.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
              {n ? <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-xs">{n}</span> : null}
            </button>
          )
        })}
      </div>
      {reports.isPending ? (
        <LoadingRows rows={6} />
      ) : reports.isError ? (
        <ErrorState error={reports.error} onRetry={() => reports.refetch()} />
      ) : !reports.data.items.length ? (
        <div className="bg-card text-muted-foreground flex flex-col items-center gap-2 rounded-[10px] border py-14 text-center text-sm">
          <FileCheck2 className="size-8 opacity-40" />
          {filter === 'all' ? 'No quiz answers yet.' : 'Nothing to check. You are up to date.'}
        </div>
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Chapter</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {reports.data.items.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.student.fullName ?? 'No name yet'}</TableCell>
                  <TableCell>
                    <p>{r.chapter.title}</p>
                    <p className="text-muted-foreground text-xs">{r.course.title}</p>
                  </TableCell>
                  <TableCell className="text-sm font-medium">{score(r)}</TableCell>
                  <TableCell>
                    <StatusBadge value={r.status} />
                    {r.status === 'graded' && !r.reviewed ? <p className="text-muted-foreground mt-1 text-xs">Not checked yet</p> : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{r.submittedAt ? formatIstDateTime(r.submittedAt) : '—'}</TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant={r.reviewed ? 'outline' : 'default'}>
                      <Link to={`/quiz-reports/${r.id}`}>{r.reviewed ? 'View' : 'Check'}</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
