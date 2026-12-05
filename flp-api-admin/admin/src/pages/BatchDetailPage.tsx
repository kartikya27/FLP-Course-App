import { ArrowLeft, Ban, CalendarPlus, ClipboardCheck, Pencil, Plus, UserMinus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import {
  useAddBatchMember,
  useAddSessions,
  useBatchRegister,
  useCancelClass,
  useEditClass,
  useRemoveBatchMember,
  useSetMemberMode,
  useStaffBatch,
  useStaffMe,
  useStudents,
} from '@/api/hooks'
import type { AdminLiveClass, AttendanceMode, BatchDetail } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import { AttendanceExport } from '@/components/AttendanceExport'
import { ChatPanel } from '@/components/ChatPanel'
import { ClassActions } from '@/components/ClassActions'
import { ConfirmButton } from '@/components/ConfirmButton'
import { DeleteButton } from '@/components/DeleteButton'
import { Field } from '@/components/Field'
import { ModeToggle } from '@/components/ModeToggle'
import { useBranchNames } from '@/lib/branch-filter'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorMessage } from '@/lib/error-message'
import { formatIstDate, formatIstDay, formatIstTime, formatPhone, fromIstInput, toIstInput } from '@/lib/format'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'
import { BatchForm } from '@/pages/BatchesPage'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function SessionsForm({ batchId, onDone }: { batchId: string; onDone: () => void }) {
  const staff = useStaffMe()
  const add = useAddSessions(batchId)
  const [title, setTitle] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [duration, setDuration] = useState('60')
  const [weekly, setWeekly] = useState(false)
  const [days, setDays] = useState<number[]>([])
  const [count, setCount] = useState('8')
  const [autoZoom, setAutoZoom] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const zoom = autoZoom ?? Boolean(staff.data?.zoomConnected)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const start = fromIstInput(startsAt)
    if (title.trim().length < 3) return setError('Give the class a title')
    if (!start) return setError('Pick the date and time of the first class')
    const minutes = Number(duration)
    if (!Number.isInteger(minutes) || minutes < 15) return setError('A class is at least 15 minutes')
    const total = Number(count)
    if (weekly && (!days.length || !Number.isInteger(total) || total < 1 || total > 60)) {
      return setError('Pick the days, and between 1 and 60 classes')
    }
    setError(null)
    add.mutate(
      {
        title: title.trim(),
        description: '',
        startsAt: start,
        durationMinutes: minutes,
        repeat: weekly ? { weekdays: days, count: total } : undefined,
        autoZoom: zoom,
      },
      {
        onSuccess: (created) => {
          toast.success(created.length === 1 ? 'Class scheduled' : `${created.length} classes scheduled`)
          onDone()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Add classes</DialogTitle>
        <DialogDescription>Students in the batch can join from 10 minutes before the start until the end time.</DialogDescription>
      </DialogHeader>
      <Field id="session-title" label="Class title">
        <Input id="session-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pricing your product" maxLength={150} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="session-starts" label={weekly ? 'First class (IST)' : 'Starts at (IST)'}>
          <Input id="session-starts" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </Field>
        <Field id="session-duration" label="Duration (minutes)">
          <Input id="session-duration" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="session-weekly" checked={weekly} onCheckedChange={setWeekly} />
        <Label htmlFor="session-weekly">Repeat every week</Label>
      </div>
      {weekly ? (
        <div className="space-y-3 rounded-md border p-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
            {WEEKDAYS.map((label, day) => {
              const on = days.includes(day)
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays((d) => (on ? d.filter((x) => x !== day) : [...d, day].sort()))}
                  className={cn(
                    'h-8 w-11 rounded-md border text-[13px] font-medium',
                    on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <Field id="session-count" label="Number of classes">
            <Input id="session-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} className="w-24" />
          </Field>
        </div>
      ) : null}
      <div className="flex items-center gap-3">
        <Switch id="session-zoom" checked={zoom} onCheckedChange={setAutoZoom} />
        <Label htmlFor="session-zoom">Create the Zoom meetings automatically</Label>
      </div>
      {!staff.data?.zoomConnected ? (
        <p className="text-muted-foreground text-xs">Zoom isn’t connected yet. Add the ZOOM_ keys to the API server’s environment (Hostinger) and redeploy to create meetings from here.</p>
      ) : null}
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={add.isPending}>
          {weekly ? 'Schedule classes' : 'Schedule class'}
        </Button>
      </DialogFooter>
    </form>
  )
}

// Rename a class, or move it / change its length before it starts. Students hear about a new time.
function EditClassForm({ c, onDone }: { c: AdminLiveClass; onDone: () => void }) {
  const edit = useEditClass()
  const timeEditable = c.status === 'scheduled'
  const [title, setTitle] = useState(c.title)
  const [startsAt, setStartsAt] = useState(toIstInput(c.startsAt))
  const [duration, setDuration] = useState(String(c.durationMinutes))
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (title.trim().length < 3) return setError('Give the class a title')
    const body: { title?: string; startsAt?: string; durationMinutes?: number } = {}
    if (title.trim() !== c.title) body.title = title.trim()
    if (timeEditable) {
      const start = fromIstInput(startsAt)
      if (!start) return setError('Pick the date and time')
      const minutes = Number(duration)
      if (!Number.isInteger(minutes) || minutes < 15) return setError('A class is at least 15 minutes')
      if (new Date(start).getTime() !== new Date(c.startsAt).getTime()) {
        if (new Date(start).getTime() <= Date.now()) return setError('The new time must be in the future')
        body.startsAt = start
      }
      if (minutes !== c.durationMinutes) body.durationMinutes = minutes
    }
    if (!Object.keys(body).length) return onDone()
    setError(null)
    edit.mutate(
      { id: c.id, body },
      {
        onSuccess: () => {
          toast.success(body.startsAt ? 'Class moved. Its students have been told.' : 'Class saved')
          onDone()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit class</DialogTitle>
        <DialogDescription>
          {timeEditable
            ? 'Changing the time updates the Zoom meeting and tells the batch’s students.'
            : 'This class has started or finished, so only its title can change.'}
        </DialogDescription>
      </DialogHeader>
      <Field id="edit-class-title" label="Class title">
        <Input id="edit-class-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
      </Field>
      {timeEditable ? (
        <div className="grid grid-cols-2 gap-4">
          <Field id="edit-class-starts" label="Starts at (IST)">
            <Input id="edit-class-starts" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </Field>
          <Field id="edit-class-duration" label="Duration (minutes)">
            <Input id="edit-class-duration" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
      ) : null}
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={edit.isPending}>
          Save class
        </Button>
      </DialogFooter>
    </form>
  )
}

function SessionRow({ c, isAdmin }: { c: AdminLiveClass; isAdmin: boolean }) {
  const now = useNow()
  const cancel = useCancelClass()
  const [editing, setEditing] = useState(false)
  return (
    <TableRow>
      <TableCell>
        <p className="font-medium">{c.title}</p>
        <p className="text-muted-foreground text-xs">{c.zoomMeetingId ? `Zoom ${c.zoomMeetingId}` : 'No Zoom meeting yet'}</p>
      </TableCell>
      <TableCell className="text-sm">
        {formatIstDay(c.startsAt)}, {formatIstTime(c.startsAt)}
        <p className="text-muted-foreground text-xs">
          until {formatIstTime(c.endsAt)}
          {c.extendedMinutes ? ` (extended ${c.extendedMinutes} min)` : ''}
        </p>
      </TableCell>
      <TableCell>
        <StatusBadge value={c.status} />
      </TableCell>
      <TableCell className="text-sm">{c.recordingCount ? `${c.recordingCount} saved` : <span className="text-muted-foreground">—</span>}</TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          {c.status !== 'cancelled' && now >= new Date(c.startsAt).getTime() - 15 * 60 * 1000 ? (
            <Button asChild size="sm" variant="outline">
              <Link to={`/attendance/${c.id}`}>
                <ClipboardCheck className="size-3.5" /> Attendance
              </Link>
            </Button>
          ) : null}
          <ClassActions liveClass={c} compact />
          {c.status !== 'cancelled' ? (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)} aria-label={`Edit ${c.title}`}>
              <Pencil className="size-3.5" /> Edit
            </Button>
          ) : null}
          {c.status === 'scheduled' ? (
            <ConfirmButton
              trigger={
                <Button size="sm" variant="outline" className="text-destructive" aria-label={`Cancel ${c.title}`}>
                  <Ban className="size-3.5" /> Cancel
                </Button>
              }
              title={`Cancel "${c.title}"?`}
              description="Its Zoom meeting is deleted and the batch’s students are told. The class stays in the list as cancelled."
              confirmLabel="Cancel class"
              onConfirm={() =>
                cancel.mutate(c.id, {
                  onSuccess: () => toast.success('Class cancelled. Its students have been told.'),
                  onError: (err) => toast.error(errorMessage(err)),
                })
              }
            />
          ) : null}
          {isAdmin ? (
            <DeleteButton
              compact
              kind="live-classes"
              id={c.id}
              name={c.title}
              what="class"
              consequence="It is removed from the batch with its attendance marks and recordings."
            />
          ) : null}
        </div>
        <Dialog open={editing} onOpenChange={setEditing}>
          <DialogContent className="sm:max-w-lg">{editing ? <EditClassForm c={c} onDone={() => setEditing(false)} /> : null}</DialogContent>
        </Dialog>
      </TableCell>
    </TableRow>
  )
}

function ClassesTab({ detail, isAdmin }: { detail: BatchDetail; isAdmin: boolean }) {
  const [open, setOpen] = useState(false)
  const now = useNow()
  const upcoming = detail.sessions.filter((s) => new Date(s.endsAt).getTime() > now && s.status !== 'ended' && s.status !== 'cancelled')
  const past = detail.sessions.filter((s) => !upcoming.includes(s)).reverse()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-sm">
          {upcoming.length} coming up, {past.length} done. Classes end on time unless you add minutes.
        </p>
        <Button onClick={() => setOpen(true)}>
          <CalendarPlus className="size-4" /> Add classes
        </Button>
      </div>
      {[
        { title: 'Coming up', rows: upcoming },
        { title: 'Earlier', rows: past },
      ].map(({ title, rows }) =>
        rows.length ? (
          <div key={title}>
            <h2 className="mb-2 text-[13px] font-semibold">{title}</h2>
            <div className="bg-card overflow-hidden rounded-[10px] border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Class</TableHead>
                    <TableHead>When (IST)</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Recording</TableHead>
                    <TableHead className="w-[380px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((c) => (
                    <SessionRow key={c.id} c={c} isAdmin={isAdmin} />
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null,
      )}
      {!detail.sessions.length ? <p className="text-muted-foreground py-10 text-center text-sm">No classes yet. Add the batch’s timetable.</p> : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">{open ? <SessionsForm batchId={detail.batch.id} onDone={() => setOpen(false)} /> : null}</DialogContent>
      </Dialog>
    </div>
  )
}

function AddStudent({ batchId, branchId, memberIds }: { batchId: string; branchId: string | null; memberIds: Set<string> }) {
  const [search, setSearch] = useState('')
  const [mode, setMode] = useState<AttendanceMode>('online')
  // A branch's batch looks for that branch's students first.
  const [anyBranch, setAnyBranch] = useState(false)
  const branchName = useBranchNames()
  const students = useStudents(search.trim(), branchId && !anyBranch ? branchId : '')
  const add = useAddBatchMember(batchId)
  const found = (students.data?.items ?? []).filter((s) => !memberIds.has(s.id)).slice(0, 6)

  return (
    <div className="bg-card rounded-[10px] border p-4">
      <Label htmlFor="member-search" className="mb-2 block">
        Add a student
      </Label>
      <Input id="member-search" placeholder="Search by name or mobile number" value={search} onChange={(e) => setSearch(e.target.value)} />
      {branchId ? (
        <label className="text-muted-foreground mt-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={anyBranch} onChange={(e) => setAnyBranch(e.target.checked)} />
          Include students from other branches (this batch is in {branchName(branchId)})
        </label>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Add as</span>
        <ModeToggle label="How the new student attends" value={mode} onChange={setMode} />
      </div>
      <p className="text-muted-foreground mt-1 text-xs">
        {mode === 'offline'
          ? 'Offline students come to the classroom; the teacher marks their attendance.'
          : 'Online students join from the app and are marked present when they join.'}
      </p>
      {search.trim() ? (
        <ul className="mt-2 divide-y">
          {found.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                {s.fullName ?? 'No name yet'} <span className="text-muted-foreground">{formatPhone(s.phone)}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={add.isPending}
                onClick={() =>
                  add.mutate({ userId: s.id, mode }, {
                    onSuccess: () => toast.success(`${s.fullName ?? 'Student'} added to the batch (${mode})`),
                    onError: (err) => toast.error(errorMessage(err)),
                  })
                }
              >
                <Plus className="size-3.5" /> Add
              </Button>
            </li>
          ))}
          {!found.length && !students.isPending ? <li className="text-muted-foreground py-2 text-sm">No matching students.</li> : null}
        </ul>
      ) : null}
    </div>
  )
}

function StudentsTab({ detail, isAdmin }: { detail: BatchDetail; isAdmin: boolean }) {
  const remove = useRemoveBatchMember(detail.batch.id)
  const setMode = useSetMemberMode(detail.batch.id)
  const memberIds = new Set(detail.members.map((m) => m.id))
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="bg-card overflow-hidden rounded-[10px] border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              {/* Students' numbers are for the admin only. */}
              {isAdmin ? <TableHead>Mobile</TableHead> : null}
              <TableHead>Usually attends</TableHead>
              <TableHead>Attendance</TableHead>
              <TableHead>Joined the batch</TableHead>
              {isAdmin ? <TableHead className="w-12" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {detail.members.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.fullName ?? 'No name yet'}</TableCell>
                {isAdmin ? <TableCell className="text-sm">{formatPhone(m.phone)}</TableCell> : null}
                <TableCell>
                  <ModeToggle
                    label={`How ${m.fullName ?? 'this student'} usually attends`}
                    value={m.mode}
                    disabled={setMode.isPending}
                    onChange={(mode) =>
                      setMode.mutate(
                        { userId: m.id, mode },
                        {
                          onSuccess: () => toast.success(`${m.fullName ?? 'Student'} now attends ${mode}`),
                          onError: (err) => toast.error(errorMessage(err)),
                        },
                      )
                    }
                  />
                </TableCell>
                <TableCell className="text-sm">
                  {m.attendance.percent === null ? (
                    <span className="text-muted-foreground">No classes yet</span>
                  ) : (
                    <>
                      <span className="font-medium">{m.attendance.percent}%</span>
                      <span className="text-muted-foreground">
                        {' '}
                        ({m.attendance.present} of {m.attendance.held})
                      </span>
                    </>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">{formatIstDate(m.addedAt)}</TableCell>
                {isAdmin ? (
                  <TableCell>
                    <ConfirmButton
                      trigger={
                        <Button variant="ghost" size="icon" aria-label={`Remove ${m.fullName ?? 'student'}`}>
                          <UserMinus className="text-destructive size-4" />
                        </Button>
                      }
                      title={`Remove ${m.fullName ?? 'this student'} from the batch?`}
                      description="They lose the batch’s classes, recordings and chat. Course access they bought stays."
                      confirmLabel="Remove student"
                      onConfirm={() => remove.mutate(m.id, { onError: (err) => toast.error(errorMessage(err)) })}
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {!detail.members.length ? (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground py-8 text-center text-sm">
                  No students in this batch yet.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      {isAdmin ? (
        detail.batch.capacity && detail.members.length >= detail.batch.capacity ? (
          <p className="text-muted-foreground text-sm">The batch is full ({detail.batch.capacity} seats).</p>
        ) : (
          <AddStudent batchId={detail.batch.id} branchId={detail.batch.branchId} memberIds={memberIds} />
        )
      ) : null}
    </div>
  )
}

const cellTone = {
  present: 'bg-brand-green/15 text-[#2f7d5d]',
  absent: 'bg-red-50 text-red-700',
  none: 'text-muted-foreground',
}

// The batch register: one row per student, one column per class that has started.
function RegisterTab({ batchId }: { batchId: string }) {
  const register = useBatchRegister(batchId)
  if (register.isPending) return <LoadingRows rows={4} />
  if (register.isError) return <ErrorState error={register.error} onRetry={() => register.refetch()} />
  const { classes, students } = register.data
  if (!classes.length) {
    return <p className="text-muted-foreground py-10 text-center text-sm">The register fills in once the batch’s first class starts.</p>
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          P present · A absent · – not marked. Offline marks show a small “off”. Click a class to take its attendance.
        </p>
        <AttendanceExport batchId={batchId} />
      </div>
      <div className="bg-card overflow-x-auto rounded-[10px] border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="bg-card sticky left-0 px-3 py-2 text-left font-medium">Student</th>
              <th className="px-3 py-2 text-left font-medium">Attended</th>
              {classes.map((c) => (
                <th key={c.id} className="px-1.5 py-2 text-center text-xs font-medium whitespace-nowrap">
                  <Link to={`/attendance/${c.id}`} className="hover:underline" title={c.title}>
                    {formatIstDate(c.startsAt).replace(/ \d{4}$/, '')}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.userId} className="border-b last:border-0">
                <td className="bg-card sticky left-0 px-3 py-2 font-medium whitespace-nowrap">
                  {s.fullName ?? 'No name yet'}
                  {s.mode === 'offline' ? <span className="text-muted-foreground ml-1.5 text-xs font-normal">offline</span> : null}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {s.percent === null ? '—' : `${s.percent}% (${s.present}/${s.held})`}
                </td>
                {classes.map((c) => {
                  const m = s.marks[c.id]
                  const status = m?.status ?? null
                  return (
                    <td key={c.id} className="px-1 py-1 text-center">
                      <span
                        className={cn('inline-flex min-w-8 flex-col rounded px-1 py-0.5 text-xs font-semibold', cellTone[status ?? 'none'])}
                        aria-label={`${s.fullName ?? 'Student'} on ${formatIstDate(c.startsAt)}: ${status ?? 'not marked'}${m?.mode === 'offline' ? ', offline' : ''}`}
                      >
                        {status === 'present' ? 'P' : status === 'absent' ? 'A' : '–'}
                        {m?.mode === 'offline' ? <span className="text-[9px] font-normal">off</span> : null}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function BatchDetailPage() {
  const { id = '' } = useParams()
  const { status } = useAuth()
  const detail = useStaffBatch(id)
  const branchName = useBranchNames()
  const [editing, setEditing] = useState(false)

  if (detail.isPending) return <LoadingRows rows={6} />
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
  const { batch, members } = detail.data
  const facts = [
    ...(status === 'admin' ? [['Branch', branchName(batch.branchId) ?? 'None']] : []),
    ['Course', batch.course?.title ?? 'None'],
    ['Teacher', batch.teacher.fullName],
    ['Students', batch.capacity ? `${members.length} of ${batch.capacity}` : String(members.length)],
    ['Started', formatIstDate(batch.startsOn)],
  ]

  return (
    <>
      <Link to="/batches" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All batches
      </Link>
      <PageHeader
        title={batch.name}
        actions={
          <>
            <StatusBadge value={batch.status} />
            {status === 'admin' ? (
              <>
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" /> Edit batch
                </Button>
                <DeleteButton kind="batches" id={batch.id} name={batch.name} what="batch" consequence="Its classes (and their Zoom meetings), students list and chat are deleted too." goTo="/batches" />
              </>
            ) : null}
          </>
        }
      >
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-[13px]">
          {facts.map(([label, value]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </PageHeader>
      <Tabs defaultValue="chat">
        <TabsList className="mb-5">
          <TabsTrigger value="chat">Chat</TabsTrigger>
          <TabsTrigger value="classes">Classes</TabsTrigger>
          <TabsTrigger value="students">Students</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
        </TabsList>
        <TabsContent value="chat">
          <ChatPanel batchId={batch.id} members={members} />
        </TabsContent>
        <TabsContent value="classes">
          <ClassesTab detail={detail.data} isAdmin={status === 'admin'} />
        </TabsContent>
        <TabsContent value="students">
          <StudentsTab detail={detail.data} isAdmin={status === 'admin'} />
        </TabsContent>
        <TabsContent value="attendance">
          <RegisterTab batchId={batch.id} />
        </TabsContent>
      </Tabs>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-lg">{editing ? <BatchForm batch={batch} onDone={() => setEditing(false)} /> : null}</DialogContent>
      </Dialog>
    </>
  )
}
