import { Bell, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  useAdminBatches,
  useAdminCourses,
  useSendNotification,
  useSentNotifications,
  useStudents,
  type NotificationAudience,
} from '@/api/hooks'
import { Field, NativeSelect } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'

type AudienceKind = NotificationAudience['audience']

const AUDIENCE_LABEL: Record<string, string> = {
  all: 'All students',
  course: 'A course',
  batch: 'A batch',
  student: 'One student',
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// Send a notification to students: it appears on their app's notification page and, when
// notifications are allowed on their phone, as a push notification.
export function NotificationsPage() {
  const send = useSendNotification()
  const sent = useSentNotifications()
  const courses = useAdminCourses()
  const batches = useAdminBatches()
  const [kind, setKind] = useState<AudienceKind>('all')
  const [targetId, setTargetId] = useState('')
  const [search, setSearch] = useState('')
  const students = useStudents(kind === 'student' ? search.trim() : '')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const audience = (): NotificationAudience | null => {
    if (kind === 'all') return { audience: 'all' }
    if (!targetId) return null
    if (kind === 'course') return { audience: 'course', courseId: targetId }
    if (kind === 'batch') return { audience: 'batch', batchId: targetId }
    return { audience: 'student', userId: targetId }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const target = audience()
    if (!target) return setError(`Choose ${kind === 'student' ? 'the student' : `the ${kind}`}`)
    if (title.trim().length < 3) return setError('Write a title of at least 3 characters')
    if (body.trim().length < 3) return setError('Write a message of at least 3 characters')
    setError(null)
    send.mutate(
      { ...target, title: title.trim(), body: body.trim() },
      {
        onSuccess: ({ recipients }) => {
          toast.success(`Sent to ${recipients} student${recipients === 1 ? '' : 's'}`)
          setTitle('')
          setBody('')
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Notifications" description="Send a message to students' phones and their notification page in the app." />

      <Card>
        <CardHeader>
          <CardTitle>New notification</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="notify-audience" label="Send to">
                <NativeSelect
                  id="notify-audience"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as AudienceKind)
                    setTargetId('')
                  }}
                >
                  <option value="all">All students</option>
                  <option value="course">Students of a course</option>
                  <option value="batch">Members of a batch</option>
                  <option value="student">One student</option>
                </NativeSelect>
              </Field>
              {kind === 'course' ? (
                <Field id="notify-course" label="Course">
                  <NativeSelect id="notify-course" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Choose a course</option>
                    {(courses.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              ) : null}
              {kind === 'batch' ? (
                <Field id="notify-batch" label="Batch">
                  <NativeSelect id="notify-batch" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Choose a batch</option>
                    {(batches.data ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              ) : null}
              {kind === 'student' ? (
                <div className="space-y-2">
                  <Field id="notify-student-search" label="Find the student">
                    <Input
                      id="notify-student-search"
                      placeholder="Name or phone number"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </Field>
                  <NativeSelect aria-label="Student" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Choose a student</option>
                    {(students.data?.items ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName ?? 'No name'} · {s.phone ?? s.email ?? ''}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              ) : null}
            </div>
            <Field id="notify-title" label="Title" hint={`${title.length}/80`}>
              <Input id="notify-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New course launched" />
            </Field>
            <Field id="notify-body" label="Message" hint={`${body.length}/500`}>
              <Textarea id="notify-body" rows={4} value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} />
            </Field>
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
            <Button type="submit" disabled={send.isPending}>
              <Send className="size-4" />
              {send.isPending ? 'Sending…' : 'Send notification'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sent</CardTitle>
        </CardHeader>
        <CardContent>
          {sent.isPending ? (
            <LoadingRows />
          ) : sent.isError ? (
            <ErrorState error={sent.error} onRetry={() => void sent.refetch()} />
          ) : sent.data.length === 0 ? (
            <EmptyState icon={Bell} title="Nothing sent yet" message="Notifications you send appear here." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Notification</TableHead>
                  <TableHead>Sent to</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sent.data.map((n) => (
                  <TableRow key={n.id}>
                    <TableCell className="max-w-md">
                      <p className="font-medium">{n.title}</p>
                      <p className="text-muted-foreground truncate text-sm">{n.body}</p>
                    </TableCell>
                    <TableCell>{AUDIENCE_LABEL[n.audience] ?? n.audience}</TableCell>
                    <TableCell className="text-right">{n.recipients}</TableCell>
                    <TableCell className="text-muted-foreground text-right text-sm">{dateTime(n.sentAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
