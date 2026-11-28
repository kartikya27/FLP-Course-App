import { ArrowLeft, Bot, UserCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useQuizReport, useReviewQuizReport } from '@/api/hooks'
import type { QuizVerdict } from '@/api/types'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'
import { formatIstDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { quizScore as score } from '@/lib/quiz'

const verdicts: Array<{ value: QuizVerdict; label: string; on: string }> = [
  { value: 'correct', label: 'Correct', on: 'border-brand-green bg-brand-green/12 text-[#2f7d5d]' },
  { value: 'partly', label: 'Partly', on: 'border-amber-300 bg-amber-50 text-amber-800' },
  { value: 'wrong', label: 'Wrong', on: 'border-red-300 bg-red-50 text-red-700' },
]

// One student's quiz answers: the AI's marks and feedback, which the teacher can change.
export function QuizReportPage() {
  const { id = '' } = useParams()
  const report = useQuizReport(id)
  const review = useReviewQuizReport(id)
  const [marks, setMarks] = useState<Record<string, QuizVerdict>>({})
  // null until the teacher edits the note; then their draft.
  const [noteDraft, setNoteDraft] = useState<string | null>(null)

  if (report.isPending) return <LoadingRows rows={6} />
  if (report.isError) return <ErrorState error={report.error} onRetry={() => report.refetch()} />
  const r = report.data
  const note = noteDraft ?? r.teacherNote ?? ''
  const changed = Object.entries(marks).filter(([q, v]) => r.items.find((i) => i.questionId === q)?.verdict !== v)
  const unmarked = r.items.some((i) => !(marks[i.questionId] ?? i.verdict))

  const save = () =>
    review.mutate(
      {
        marks: changed.map(([questionId, verdict]) => ({ questionId, verdict })),
        note: note.trim() ? note.trim() : null,
      },
      {
        onSuccess: () => {
          setMarks({})
          setNoteDraft(null)
          toast.success('Report checked')
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )

  return (
    <>
      <Link to="/quiz-reports" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All reports
      </Link>
      <PageHeader
        title={r.student.fullName ?? 'Student'}
        description={`${r.chapter.title} · ${r.course.title}${r.submittedAt ? ` · sent ${formatIstDateTime(r.submittedAt)}` : ''}`}
        actions={
          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold">{score(r)}</span>
            <StatusBadge value={r.status} />
          </div>
        }
      />
      {r.status === 'grading' ? (
        <p role="status" className="mb-4 rounded-md bg-blue-50 p-3 text-sm text-blue-800">
          The AI is marking these answers. This page updates by itself.
        </p>
      ) : r.status === 'needs_review' ? (
        <p role="status" className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          The AI couldn't mark these answers{r.gradingError ? ` (${r.gradingError})` : ''}. Mark each one below.
        </p>
      ) : null}

      <ol className="space-y-4">
        {r.items.map((item, n) => {
          const current = marks[item.questionId] ?? item.verdict
          return (
            <li key={item.questionId} className="bg-card space-y-3 rounded-[10px] border p-4">
              <p className="font-medium">
                {n + 1}. {item.question}
              </p>
              <div className="bg-muted/60 rounded-md p-3 text-sm whitespace-pre-wrap">
                <span className="text-muted-foreground block text-xs font-medium">Student's answer</span>
                {item.answer ?? '—'}
              </div>
              <p className="text-muted-foreground text-sm">
                <span className="text-foreground font-medium">Correct answer: </span>
                {item.answerKey}
              </p>
              {item.feedback ? (
                <p className="flex gap-2 text-sm">
                  {item.byTeacher ? <UserCheck className="mt-0.5 size-4 shrink-0" /> : <Bot className="mt-0.5 size-4 shrink-0" />}
                  <span>
                    <span className="font-medium">{item.byTeacher ? 'Mark changed by teacher. AI said: ' : 'AI: '}</span>
                    {item.feedback}
                  </span>
                </p>
              ) : null}
              <div role="group" aria-label={`Mark for question ${n + 1}`} className="flex gap-1.5">
                {verdicts.map((v) => (
                  <Button
                    key={v.value}
                    size="sm"
                    variant="outline"
                    aria-pressed={current === v.value}
                    disabled={r.status === 'grading' || review.isPending}
                    onClick={() => setMarks((m) => ({ ...m, [item.questionId]: v.value }))}
                    className={cn(current === v.value && v.on)}
                  >
                    {v.label}
                  </Button>
                ))}
              </div>
            </li>
          )
        })}
      </ol>

      <section className="bg-card mt-6 space-y-3 rounded-[10px] border p-4">
        <Field id="teacher-note" label="Note for the student (optional)" hint="Shown to the student with their result.">
          <Textarea id="teacher-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNoteDraft(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={save} disabled={review.isPending || r.status === 'grading' || unmarked}>
            {review.isPending ? 'Saving…' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'Mark as checked'}
          </Button>
          {unmarked ? <span className="text-muted-foreground text-sm">Mark every answer first.</span> : null}
          {r.reviewedAt ? (
            <span className="text-muted-foreground text-sm">
              Checked by {r.reviewedByName ?? 'staff'} on {formatIstDateTime(r.reviewedAt)}
            </span>
          ) : null}
        </div>
      </section>
    </>
  )
}
