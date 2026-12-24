import { Ban, ClipboardCheck, Pencil, Plus, Radio, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import {
  useAdminBatches,
  useAdminCourses,
  useAdminLiveClasses,
  useCancelLiveClass,
  useCreateLiveClass,
  useStaffLiveClasses,
  useStaffMe,
  useUpdateLiveClass,
  type LiveClassInput,
} from '@/api/hooks'
import type { AdminLiveClass } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import { ClassActions } from '@/components/ClassActions'
import { ConfirmButton } from '@/components/ConfirmButton'
import { DeleteButton } from '@/components/DeleteButton'
import { Field, NativeSelect } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { TeacherSelect } from '@/components/TeacherSelect'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'
import { formatIstDay, formatIstTime, formatPrice, fromIstInput, paiseToRupees, rupeesToPaise, toIstInput } from '@/lib/format'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'

type Scope = 'upcoming' | 'past'

// "course:<id>", "batch:<id>" or "" (sold on its own).
function audienceOf(c: AdminLiveClass | null) {
  if (c?.batch) return `batch:${c.batch.id}`
  if (c?.course) return `course:${c.course.id}`
  return ''
}

function ClassForm({ liveClass, onDone }: { liveClass: AdminLiveClass | null; onDone: () => void }) {
  const courses = useAdminCourses()
  const batches = useAdminBatches()
  const staff = useStaffMe()
  const create = useCreateLiveClass()
  const update = useUpdateLiveClass()
  const [form, setForm] = useState({
    title: liveClass?.title ?? '',
    description: liveClass?.description ?? '',
    teacherId: liveClass?.teacher?.id ?? '',
    startsAt: liveClass ? toIstInput(liveClass.startsAt) : '',
    durationMinutes: String(liveClass?.durationMinutes ?? 60),
    audience: audienceOf(liveClass),
    price: paiseToRupees(liveClass?.pricePaise),
    zoomMeetingId: liveClass?.zoomJoinUrl ? '' : (liveClass?.zoomMeetingId ?? ''),
    zoomPasscode: '',
  })
  const [autoZoom, setAutoZoom] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const hasOwnMeeting = Boolean(liveClass?.zoomJoinUrl)
  const zoom = hasOwnMeeting || (autoZoom ?? (Boolean(staff.data?.zoomConnected) && !liveClass?.zoomMeetingId))
  const [kind, targetId] = form.audience.split(':')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const startsAt = fromIstInput(form.startsAt)
    if (!form.teacherId) return setError('Choose the teacher')
    if (!startsAt) return setError('Pick the date and start time')
    if (!liveClass && new Date(startsAt) <= new Date()) return setError('The start time must be in the future')
    const durationMinutes = Number(form.durationMinutes)
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15) return setError('Duration must be at least 15 minutes')
    const pricePaise = kind ? null : rupeesToPaise(form.price)
    if (!kind && pricePaise === null) return setError('Enter a price for a class sold on its own (0 for free)')
    setError(null)

    const body: LiveClassInput = {
      title: form.title.trim(),
      description: form.description.trim(),
      teacherId: form.teacherId,
      startsAt,
      durationMinutes,
      courseId: kind === 'course' ? targetId! : null,
      pricePaise,
      autoZoom: zoom && !hasOwnMeeting,
    }
    if (!liveClass) body.batchId = kind === 'batch' ? targetId! : null
    if (!zoom) {
      body.zoomMeetingId = form.zoomMeetingId.trim() || null
      // A blank passcode on edit keeps the saved one.
      if (form.zoomPasscode.trim()) body.zoomPasscode = form.zoomPasscode.trim()
      else if (!liveClass) body.zoomPasscode = null
    }

    const done = {
      onSuccess: () => {
        toast.success(liveClass ? 'Class updated' : 'Class scheduled')
        onDone()
      },
      onError: (err: unknown) => setError(errorMessage(err)),
    }
    if (liveClass) {
      // A class keeps its batch; the rest can change.
      const changes: Partial<LiveClassInput> = { ...body }
      delete changes.batchId
      update.mutate({ id: liveClass.id, body: liveClass.batch ? { ...changes, courseId: null, pricePaise: null } : changes }, done)
    } else create.mutate(body, done)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{liveClass ? 'Edit live class' : 'Schedule a live class'}</DialogTitle>
        <DialogDescription>Times are India time (IST). Students join in the app until the end time.</DialogDescription>
      </DialogHeader>
      <Field id="live-title" label="Title">
        <Input id="live-title" value={form.title} onChange={set('title')} maxLength={150} />
      </Field>
      <Field id="live-teacher" label="Teacher">
        <TeacherSelect id="live-teacher" value={form.teacherId} onChange={set('teacherId')} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="live-starts" label="Starts at (IST)">
          <Input id="live-starts" type="datetime-local" value={form.startsAt} onChange={set('startsAt')} />
        </Field>
        <Field id="live-duration" label="Duration (minutes)">
          <Input id="live-duration" inputMode="numeric" value={form.durationMinutes} onChange={set('durationMinutes')} />
        </Field>
      </div>
      <Field id="live-course" label="Who can join" hint="A batch class is only for that batch. Course students join free.">
        <NativeSelect id="live-course" value={form.audience} onChange={set('audience')} disabled={Boolean(liveClass?.batch)}>
          <option value="">Standalone class (sold on its own)</option>
          {(batches.data ?? []).length ? (
            <optgroup label="Batches">
              {(batches.data ?? []).map((b) => (
                <option key={b.id} value={`batch:${b.id}`}>
                  {b.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label="Course students">
            {(courses.data ?? []).map((c) => (
              <option key={c.id} value={`course:${c.id}`}>
                Students of {c.title}
              </option>
            ))}
          </optgroup>
        </NativeSelect>
      </Field>
      {kind ? null : (
        <Field id="live-price" label="Price (₹)" hint="0 makes it free">
          <Input id="live-price" inputMode="decimal" value={form.price} onChange={set('price')} />
        </Field>
      )}
      <div className="rounded-md border p-3">
        <div className="flex items-center gap-3">
          <Switch id="live-autozoom" checked={zoom} disabled={hasOwnMeeting} onCheckedChange={setAutoZoom} />
          <Label htmlFor="live-autozoom">{hasOwnMeeting ? 'Zoom meeting created by FLP' : 'Create the Zoom meeting automatically'}</Label>
        </div>
        {!zoom ? (
          <div className="mt-3 grid grid-cols-2 gap-4">
            <Field id="live-zoom" label="Zoom meeting ID">
              <Input id="live-zoom" value={form.zoomMeetingId} onChange={set('zoomMeetingId')} maxLength={50} />
            </Field>
            <Field id="live-passcode" label="Zoom passcode" hint={liveClass?.hasZoomPasscode ? 'Saved. Leave blank to keep it.' : undefined}>
              <Input id="live-passcode" value={form.zoomPasscode} onChange={set('zoomPasscode')} maxLength={50} />
            </Field>
          </div>
        ) : !staff.data?.zoomConnected && !hasOwnMeeting ? (
          <p className="mt-2 text-xs text-amber-700">Zoom isn’t connected yet. Add the ZOOM_ keys to the API server’s environment (Hostinger) and redeploy, or turn this off and enter a meeting ID.</p>
        ) : (
          <p className="text-muted-foreground mt-2 text-xs">Recorded to the cloud and saved for students after the class.</p>
        )}
      </div>
      <Field id="live-description" label="Description">
        <Textarea id="live-description" rows={3} value={form.description} onChange={set('description')} />
      </Field>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={create.isPending || update.isPending}>
          Save class
        </Button>
      </DialogFooter>
    </form>
  )
}

function audienceLabel(c: AdminLiveClass) {
  if (c.batch) return `Batch: ${c.batch.name}`
  if (c.course) return `With ${c.course.title}`
  return `Standalone, ${formatPrice(c.pricePaise ?? 0)}`
}

export function LiveClassesPage() {
  const { status } = useAuth()
  const isAdmin = status === 'admin'
  const [scope, setScope] = useState<Scope>('upcoming')
  const adminClasses = useAdminLiveClasses(scope, isAdmin)
  const teacherClasses = useStaffLiveClasses(scope, !isAdmin)
  const classes = isAdmin ? adminClasses : teacherClasses
  const cancel = useCancelLiveClass()
  const now = useNow()
  const [editing, setEditing] = useState<AdminLiveClass | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const openDialog = (liveClass: AdminLiveClass | null) => {
    setEditing(liveClass)
    setDialogOpen(true)
  }

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Live classes' : 'My classes'}
        description={
          isAdmin
            ? 'Schedule classes for a batch, a course, or to sell on their own. Zoom meetings are created and recorded for you.'
            : 'Start your classes here, give them more time, or end them.'
        }
        actions={
          isAdmin ? (
            <Button onClick={() => openDialog(null)}>
              <Plus className="size-4" /> Schedule class
            </Button>
          ) : null
        }
      />
      <div className="bg-muted mb-4 inline-flex rounded-lg p-1" role="tablist">
        {(['upcoming', 'past'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={scope === s}
            onClick={() => setScope(s)}
            className={cn(
              'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              scope === s ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {s === 'upcoming' ? 'Upcoming' : 'Past'}
          </button>
        ))}
      </div>

      {classes.isPending ? (
        <LoadingRows />
      ) : classes.isError ? (
        <ErrorState error={classes.error} onRetry={() => classes.refetch()} />
      ) : classes.data.length === 0 ? (
        <EmptyState
          icon={Radio}
          title={scope === 'upcoming' ? 'No upcoming classes' : 'No past classes'}
          message={scope === 'upcoming' ? 'Scheduled classes show here, with a Start button when it’s time.' : 'Finished classes and their recordings show here.'}
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Class</TableHead>
                <TableHead>When (IST)</TableHead>
                <TableHead>Who can join</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[280px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {classes.data.map((c) => {
                const editable = isAdmin && (c.status === 'scheduled' || c.status === 'live')
                return (
                  <TableRow key={c.id}>
                    <TableCell>
                      <p className="font-medium">{c.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {c.teacher?.fullName ?? c.instructorName}
                        {c.zoomMeetingId ? '' : ', no Zoom meeting yet'}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm">
                      {formatIstDay(c.startsAt)}, {formatIstTime(c.startsAt)}
                      <p className="text-muted-foreground text-xs">
                        until {formatIstTime(c.endsAt)}
                        {c.extendedMinutes ? ` (+${c.extendedMinutes} min)` : ''}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-[220px] truncate text-sm">{audienceLabel(c)}</TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center gap-1">
                        <Users className="text-muted-foreground size-3.5" />
                        {c.bookedCount}
                      </span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={c.status} />
                      {c.recordingCount ? <p className="text-muted-foreground mt-1 text-xs">Recording saved</p> : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {c.status !== 'cancelled' && now >= new Date(c.startsAt).getTime() - 15 * 60 * 1000 ? (
                          <Button asChild size="sm" variant="outline">
                            <Link to={`/attendance/${c.id}`}>
                              <ClipboardCheck className="size-3.5" /> Attendance
                            </Link>
                          </Button>
                        ) : null}
                        <ClassActions liveClass={c} compact />
                        {editable ? (
                          <>
                            <Button variant="ghost" size="icon" aria-label={`Edit ${c.title}`} onClick={() => openDialog(c)}>
                              <Pencil className="size-4" />
                            </Button>
                            <ConfirmButton
                              trigger={
                                <Button variant="ghost" size="icon" aria-label={`Cancel ${c.title}`}>
                                  <Ban className="text-destructive size-4" />
                                </Button>
                              }
                              title={`Cancel "${c.title}"?`}
                              description="Students can no longer join, and the Zoom meeting is deleted. This cannot be undone."
                              confirmLabel="Cancel class"
                              onConfirm={() =>
                                cancel.mutate(c.id, {
                                  onSuccess: () => toast.success('Class cancelled'),
                                  onError: (err) => toast.error(errorMessage(err)),
                                })
                              }
                            />
                          </>
                        ) : null}
                        {isAdmin ? (
                          <DeleteButton
                            compact
                            kind="live-classes"
                            id={c.id}
                            name={c.title}
                            what="class"
                            consequence="Its Zoom meeting, recordings and student access are deleted too."
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          {dialogOpen ? <ClassForm key={editing?.id ?? 'new'} liveClass={editing} onDone={() => setDialogOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
