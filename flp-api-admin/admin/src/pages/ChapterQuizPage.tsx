import { ArrowLeft, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import {
  useAddQuestion,
  useDeleteQuestion,
  useGenerateQuestions,
  useQuizBank,
  useSaveChapterDescription,
  useUpdateQuestion,
} from '@/api/hooks'
import type { QuizQuestion } from '@/api/types'
import { ConfirmButton } from '@/components/ConfirmButton'
import { Field, NativeSelect } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'

function QuestionForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: { question: string; answerKey: string }
  submitLabel: string
  busy: boolean
  onSubmit: (value: { question: string; answerKey: string }) => void
  onCancel?: () => void
}) {
  const [question, setQuestion] = useState(initial?.question ?? '')
  const [answerKey, setAnswerKey] = useState(initial?.answerKey ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (question.trim().length < 5) return setError('Write a question (at least 5 characters)')
    if (!answerKey.trim()) return setError('Write what a correct answer must say')
    setError(null)
    onSubmit({ question: question.trim(), answerKey: answerKey.trim() })
  }
  const idBase = initial ? 'edit' : 'new'
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <Field id={`${idBase}-question`} label="Question">
        <Textarea id={`${idBase}-question`} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} />
      </Field>
      <Field id={`${idBase}-answer`} label="Correct answer" hint="The key points a correct answer must have. The AI marks against this.">
        <Textarea id={`${idBase}-answer`} rows={2} value={answerKey} onChange={(e) => setAnswerKey(e.target.value)} maxLength={2000} />
      </Field>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  )
}

function QuestionCard({ q, sectionId }: { q: QuizQuestion; sectionId: string }) {
  const update = useUpdateQuestion(sectionId)
  const remove = useDeleteQuestion(sectionId)
  const [editing, setEditing] = useState(false)
  return (
    <li className={`bg-card rounded-[10px] border p-4 ${q.active ? '' : 'opacity-60'}`}>
      {editing ? (
        <QuestionForm
          initial={q}
          submitLabel="Save question"
          busy={update.isPending}
          onCancel={() => setEditing(false)}
          onSubmit={(value) =>
            update.mutate(
              { id: q.id, ...value },
              { onSuccess: () => setEditing(false), onError: (err) => toast.error(errorMessage(err)) },
            )
          }
        />
      ) : (
        <div className="flex gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium">{q.question}</p>
            <p className="text-muted-foreground text-sm">
              <span className="text-foreground font-medium">Answer: </span>
              {q.answerKey}
            </p>
            <p className="text-muted-foreground text-xs">{q.source === 'ai' ? 'Written by AI' : 'Written by staff'}</p>
          </div>
          <div className="flex shrink-0 items-start gap-1">
            <label className="mr-2 flex items-center gap-2 text-xs">
              <Switch
                checked={q.active}
                aria-label={q.active ? 'Asked in quizzes' : 'Hidden from quizzes'}
                onCheckedChange={(active) =>
                  update.mutate({ id: q.id, active }, { onError: (err) => toast.error(errorMessage(err)) })
                }
              />
              {q.active ? 'Asked' : 'Hidden'}
            </label>
            <Button variant="ghost" size="icon" aria-label="Edit question" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
            </Button>
            <ConfirmButton
              trigger={
                <Button variant="ghost" size="icon" aria-label="Delete question">
                  <Trash2 className="text-destructive size-4" />
                </Button>
              }
              title="Delete this question?"
              description="Students won't be asked it again. Past reports keep their copy of it."
              confirmLabel="Delete question"
              onConfirm={() => remove.mutate(q.id, { onError: (err) => toast.error(errorMessage(err)) })}
            />
          </div>
        </div>
      )}
    </li>
  )
}

export function ChapterQuizPage() {
  const { id = '' } = useParams()
  const bank = useQuizBank(id)
  const saveDescription = useSaveChapterDescription(id)
  const generate = useGenerateQuestions(id)
  const add = useAddQuestion(id)
  // null until edited; then the unsaved text.
  const [draft, setDraft] = useState<string | null>(null)
  const [count, setCount] = useState('8')
  const [adding, setAdding] = useState(false)

  if (bank.isPending) return <LoadingRows rows={6} />
  if (bank.isError) return <ErrorState error={bank.error} onRetry={() => bank.refetch()} />
  const { section, questions, aiEnabled, questionsPerQuiz } = bank.data
  const active = questions.filter((q) => q.active).length
  const description = draft ?? section.description
  const dirty = description.trim() !== section.description.trim()

  return (
    <>
      <Link to="/quizzes" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All chapters
      </Link>
      <PageHeader title={section.title} description={`${section.course.title} · chapter quiz`} />

      <section className="bg-card mb-6 space-y-3 rounded-[10px] border p-4">
        <Field
          id="chapter-description"
          label="Chapter description"
          hint="What this chapter teaches, in a few lines. The AI writes questions from this, the lesson titles and reading lessons."
        >
          <Textarea id="chapter-description" rows={4} value={description} maxLength={5000} onChange={(e) => setDraft(e.target.value)} />
        </Field>
        <Button
          size="sm"
          variant="outline"
          disabled={!dirty || saveDescription.isPending}
          onClick={() =>
            saveDescription.mutate(description, {
              onSuccess: () => {
                setDraft(null)
                toast.success('Description saved')
              },
              onError: (err) => toast.error(errorMessage(err)),
            })
          }
        >
          {saveDescription.isPending ? 'Saving…' : 'Save description'}
        </Button>
      </section>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Questions</h2>
          <p className="text-muted-foreground text-sm">
            {active} asked · each student gets {questionsPerQuiz} at random.
            {active < questionsPerQuiz ? ` Add at least ${questionsPerQuiz - active} more so every student gets ${questionsPerQuiz}.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {aiEnabled ? (
            <>
              <label htmlFor="generate-count" className="sr-only">
                How many questions to write
              </label>
              <NativeSelect id="generate-count" value={count} onChange={(e) => setCount(e.target.value)} className="w-auto">
                {['5', '8', '10', '15'].map((n) => (
                  <option key={n} value={n}>
                    {n} questions
                  </option>
                ))}
              </NativeSelect>
              <Button
                disabled={generate.isPending || dirty}
                title={dirty ? 'Save the description first' : undefined}
                onClick={() =>
                  generate.mutate(Number(count), {
                    onSuccess: () => toast.success('New questions added. Check them before students see them.'),
                    onError: (err) => toast.error(errorMessage(err)),
                  })
                }
              >
                <Sparkles className="size-4" /> {generate.isPending ? 'AI is writing…' : 'Write with AI'}
              </Button>
            </>
          ) : (
            <span className="text-muted-foreground text-xs">AI is off on the server: add questions by hand.</span>
          )}
          <Button variant="outline" onClick={() => setAdding(true)} disabled={adding}>
            <Plus className="size-4" /> Add question
          </Button>
        </div>
      </div>

      {adding ? (
        <div className="bg-card mb-4 rounded-[10px] border p-4">
          <QuestionForm
            submitLabel="Add question"
            busy={add.isPending}
            onCancel={() => setAdding(false)}
            onSubmit={(value) =>
              add.mutate(value, {
                onSuccess: () => {
                  setAdding(false)
                  toast.success('Question added')
                },
                onError: (err) => toast.error(errorMessage(err)),
              })
            }
          />
        </div>
      ) : null}

      {questions.length ? (
        <ul className="space-y-3">
          {questions.map((q) => (
            <QuestionCard key={q.id} q={q} sectionId={id} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground bg-card rounded-[10px] border py-10 text-center text-sm">
          No questions yet. {aiEnabled ? 'Write some with AI, or add your own.' : 'Add your own.'}
        </p>
      )}
    </>
  )
}
