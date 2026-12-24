import { MessagesSquare, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAdminCourses, useSaveBatch, useStaffBatches } from '@/api/hooks'
import type { Batch, BatchStatus } from '@/api/types'
import { useAuth } from '@/auth/AuthProvider'
import { BranchFilter, BranchSelect } from '@/components/BranchSelect'
import { inBranch, useBranchFilter, useBranchNames } from '@/lib/branch-filter'
import { DeleteButton } from '@/components/DeleteButton'
import { Field, NativeSelect } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { TeacherSelect } from '@/components/TeacherSelect'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { errorMessage } from '@/lib/error-message'
import { formatIstDate, formatIstDay, formatIstTime } from '@/lib/format'

const statusLabels: Record<BatchStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  archived: 'Archived (hidden from students)',
}

// A new batch, or (with `batch`) changes to an existing one.
export function BatchForm({ batch, defaultBranch = '', onDone }: { batch?: Batch; defaultBranch?: string; onDone: () => void }) {
  const navigate = useNavigate()
  const courses = useAdminCourses()
  const save = useSaveBatch()
  const [form, setForm] = useState({
    name: batch?.name ?? '',
    courseId: batch?.course?.id ?? '',
    teacherId: batch?.teacher.id ?? '',
    startsOn: batch?.startsOn ?? new Date().toISOString().slice(0, 10),
    endsOn: batch?.endsOn ?? '',
    capacity: batch ? (batch.capacity === null ? '' : String(batch.capacity)) : '5',
    status: batch?.status ?? ('active' as BatchStatus),
    branchId: batch ? (batch.branchId ?? '') : defaultBranch === 'none' ? '' : defaultBranch,
  })
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (form.name.trim().length < 2) return setError('Give the batch a name, e.g. Evening Batch')
    if (!form.teacherId) return setError('Choose the teacher')
    const capacity = form.capacity.trim() ? Number(form.capacity) : null
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) return setError('Seats must be a whole number')
    if (batch && capacity !== null && capacity < batch.memberCount) {
      return setError(`The batch already has ${batch.memberCount} students`)
    }
    if (form.endsOn && form.endsOn < form.startsOn) return setError('The end date is before the start date')
    setError(null)
    const body = {
      name: form.name.trim(),
      courseId: form.courseId || null,
      teacherId: form.teacherId,
      startsOn: form.startsOn,
      endsOn: form.endsOn || null,
      capacity,
      branchId: form.branchId || null,
    }
    save.mutate(
      batch ? { id: batch.id, body: { ...body, status: form.status } } : { body: { ...body, description: '' } },
      {
        onSuccess: (saved) => {
          toast.success(batch ? 'Batch saved' : 'Batch created. Add students and classes next.')
          onDone()
          if (!batch) navigate(`/batches/${saved.id}`)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{batch ? 'Edit batch' : 'New batch'}</DialogTitle>
        <DialogDescription>
          {batch
            ? 'Rename the batch, change its teacher, course, dates or seats, or mark it completed.'
            : 'A small group taught together, with its own classes and a private chat with the teacher.'}
        </DialogDescription>
      </DialogHeader>
      <Field id="batch-name" label="Batch name">
        <Input id="batch-name" value={form.name} onChange={set('name')} placeholder="Home Business — Evening Batch" maxLength={100} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="batch-branch" label="Branch">
          <BranchSelect id="batch-branch" value={form.branchId} onChange={set('branchId')} />
        </Field>
        <Field id="batch-teacher" label="Teacher">
          <TeacherSelect id="batch-teacher" value={form.teacherId} onChange={set('teacherId')} />
        </Field>
        <Field id="batch-course" label="Course (optional)">
          <NativeSelect id="batch-course" value={form.courseId} onChange={set('courseId')}>
            <option value="">No course</option>
            {(courses.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="batch-starts" label="Starts on">
          <Input id="batch-starts" type="date" value={form.startsOn} onChange={set('startsOn')} />
        </Field>
        <Field id="batch-ends" label="Ends on (optional)">
          <Input id="batch-ends" type="date" value={form.endsOn} onChange={set('endsOn')} />
        </Field>
        <Field id="batch-capacity" label="Seats" hint="Leave empty for no limit">
          <Input id="batch-capacity" inputMode="numeric" value={form.capacity} onChange={set('capacity')} />
        </Field>
        {batch ? (
          <Field id="batch-status" label="Status">
            <NativeSelect id="batch-status" value={form.status} onChange={set('status')}>
              {(Object.keys(statusLabels) as BatchStatus[]).map((value) => (
                <option key={value} value={value}>
                  {statusLabels[value]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
      </div>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          {batch ? 'Save changes' : 'Create batch'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function BatchesPage() {
  const { status } = useAuth()
  const isAdmin = status === 'admin'
  const batches = useStaffBatches()
  const [open, setOpen] = useState(false)
  const [branch, setBranch] = useBranchFilter()
  const branchName = useBranchNames()
  // Teachers see their own batches; only the admin filters by branch.
  const shown = (batches.data ?? []).filter((b) => !isAdmin || inBranch(branch, b.branchId))

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Batches' : 'My batches'}
        description="Each batch has its own class timetable and a private chat between the teacher and each student."
        actions={
          isAdmin ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" /> New batch
            </Button>
          ) : null
        }
      />
      {isAdmin ? (
        <div className="mb-4">
          <BranchFilter value={branch} onChange={setBranch} />
        </div>
      ) : null}
      {batches.isPending ? (
        <LoadingRows />
      ) : batches.isError ? (
        <ErrorState error={batches.error} onRetry={() => batches.refetch()} />
      ) : batches.data.length > 0 && shown.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No batches in this branch" message="Pick another branch, or create a batch here." />
      ) : batches.data.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="No batches yet"
          message={isAdmin ? 'Create a batch, add students and schedule its classes.' : 'Batches the admin gives you appear here.'}
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Batch</TableHead>
                {isAdmin ? <TableHead>Branch</TableHead> : null}
                <TableHead>Teacher</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead>Next class</TableHead>
                <TableHead>New messages</TableHead>
                <TableHead>Status</TableHead>
                {isAdmin ? <TableHead className="w-12" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <Link to={`/batches/${b.id}`} className="text-primary font-medium hover:underline">
                      {b.name}
                    </Link>
                    <p className="text-muted-foreground text-xs">{b.course?.title ?? 'No course'}, from {formatIstDate(b.startsOn)}</p>
                  </TableCell>
                  {isAdmin ? <TableCell className="text-sm">{branchName(b.branchId) ?? <span className="text-muted-foreground">—</span>}</TableCell> : null}
                  <TableCell className="text-sm">{b.teacher.fullName}</TableCell>
                  <TableCell className="text-right">
                    {b.memberCount}
                    {b.capacity ? <span className="text-muted-foreground"> / {b.capacity}</span> : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {b.nextClassAt ? `${formatIstDay(b.nextClassAt)}, ${formatIstTime(b.nextClassAt)}` : <span className="text-muted-foreground">None scheduled</span>}
                  </TableCell>
                  <TableCell>
                    {b.unreadCount ? (
                      <span className="bg-brand-green/15 rounded-full px-2 py-0.5 text-xs font-semibold text-[#2f7d5d]">{b.unreadCount} new</span>
                    ) : (
                      <span className="text-muted-foreground text-sm">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={b.status} />
                  </TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <DeleteButton compact kind="batches" id={b.id} name={b.name} what="batch" consequence="Its classes (and their Zoom meetings), students list and chat are deleted too." />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">{open ? <BatchForm defaultBranch={branch} onDone={() => setOpen(false)} /> : null}</DialogContent>
      </Dialog>
    </>
  )
}
