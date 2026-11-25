import { ArrowLeft, BadgeCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useAnswerDoubt, useDoubtThread } from '@/api/hooks'
import type { DoubtAuthor } from '@/api/types'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { errorMessage } from '@/lib/error-message'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { formatIstDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

function Author({ author, at }: { author: DoubtAuthor; at: string }) {
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-xs">
      <span className="text-foreground font-medium">{author.displayName}</span>
      {author.isStaff ? (
        <span className="bg-brand-blue/10 text-brand-blue inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium">
          <BadgeCheck className="size-3" /> FLP team
        </span>
      ) : null}
      <span>{formatIstDateTime(at)}</span>
    </p>
  )
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed whitespace-pre-wrap">
      {text.split(/\n{2,}/).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  )
}

export function DoubtThreadPage() {
  const { id = '' } = useParams()
  const thread = useDoubtThread(id)
  const answer = useAnswerDoubt(id)
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (thread.isPending) return <LoadingRows rows={5} />
  if (thread.isError) return <ErrorState error={thread.error} onRetry={() => thread.refetch()} />
  const d = thread.data

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return setError('Write an answer first')
    setError(null)
    answer.mutate(body.trim(), {
      onSuccess: () => {
        setBody('')
        toast.success('Answer posted. The student sees it in the app.')
      },
      onError: (err) => setError(errorMessage(err)),
    })
  }

  return (
    <div className="max-w-3xl">
      <Link to="/doubts" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All doubts
      </Link>
      <PageHeader
        title={d.title}
        description={[d.course.title, d.lesson?.title].filter(Boolean).join(' · ')}
        actions={<StatusBadge value={d.status} />}
      />
      <Card className="mb-4">
        <CardContent className="space-y-3">
          <Author author={d.author} at={d.createdAt} />
          <Paragraphs text={d.body} />
        </CardContent>
      </Card>

      <h2 className="text-muted-foreground mb-3 text-sm font-semibold">
        {d.replies.length === 0 ? 'No replies yet' : `${d.replies.length} ${d.replies.length === 1 ? 'reply' : 'replies'}`}
      </h2>
      <div className="mb-6 space-y-3">
        {d.replies.map((r) => (
          <div
            key={r.id}
            className={cn('rounded-lg border p-4', r.author.isStaff ? 'border-brand-blue/30 bg-brand-blue/5' : 'bg-background')}
          >
            <Author author={r.author} at={r.createdAt} />
            <div className="mt-2">
              <Paragraphs text={r.body} />
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-3">
        <Field id="answer" label="Your answer" error={error}>
          <Textarea id="answer" rows={5} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
        </Field>
        <Button type="submit" disabled={answer.isPending}>
          Post answer
        </Button>
      </form>
    </div>
  )
}
