import { ArrowLeft, BookOpen, KeyRound, Pencil, Radio, Receipt, UserMinus, Users, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import {
  useAdminCourses,
  useAdminLiveClasses,
  useGrantAccess,
  useRemoveFromBatch,
  useRevokeAccess,
  useStudent,
  useUpdateStudent,
} from '@/api/hooks'
import type { AdminEnrollment, AdminOrder, AdminStudent, StudentBatch } from '@/api/types'
import { ConfirmButton } from '@/components/ConfirmButton'
import { DeleteButton } from '@/components/DeleteButton'
import { Field, NativeSelect } from '@/components/Field'
import { BranchSelect } from '@/components/BranchSelect'
import { useBranchNames } from '@/lib/branch-filter'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { errorMessage } from '@/lib/error-message'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatIstDate, formatIstDateTime, formatPhone, formatPrice, fromIstInput } from '@/lib/format'

const sourceLabel: Record<AdminEnrollment['source'], string> = {
  purchase: 'Bought',
  free: 'Free',
  admin_assigned: 'Given by admin',
}

function enrollmentState(e: AdminEnrollment) {
  if (e.status === 'revoked') return 'revoked'
  return e.isActive ? 'active' : 'expired'
}

function GiveAccess({ studentId, enrollments }: { studentId: string; enrollments: AdminEnrollment[] }) {
  const courses = useAdminCourses()
  const classes = useAdminLiveClasses()
  const grant = useGrantAccess(studentId)
  const [item, setItem] = useState('')
  const [until, setUntil] = useState('')
  const [error, setError] = useState<string | null>(null)

  const owned = new Set(enrollments.filter((e) => e.isActive).map((e) => e.item.id))
  const courseOptions = (courses.data ?? []).filter((c) => c.status !== 'archived' && !owned.has(c.id))
  const classOptions = (classes.data ?? []).filter(
    (c) => (c.status === 'scheduled' || c.status === 'live') && !owned.has(c.id),
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const [kind, id] = item.split(':')
    if (!kind || !id) return setError('Choose a course or class')
    let expiresAt: string | null = null
    if (until) {
      expiresAt = fromIstInput(`${until}T23:59`)
      if (!expiresAt || new Date(expiresAt) <= new Date()) return setError('The end date must be in the future')
    }
    setError(null)
    const body = kind === 'course' ? { courseId: id, expiresAt } : { liveClassId: id, expiresAt }
    grant.mutate(body, {
      onSuccess: () => {
        toast.success('Access given. The student sees it in the app now.')
        setItem('')
        setUntil('')
      },
      onError: (err) => setError(errorMessage(err)),
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-dashed p-4">
      <p className="text-sm font-medium">Give access</p>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field id="grant-item" label="Course or class">
          <NativeSelect id="grant-item" value={item} onChange={(e) => setItem(e.target.value)}>
            <option value="">Choose…</option>
            {courseOptions.length ? (
              <optgroup label="Courses">
                {courseOptions.map((c) => (
                  <option key={c.id} value={`course:${c.id}`}>
                    {c.title}
                    {c.status === 'draft' ? ' (draft)' : ''}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {classOptions.length ? (
              <optgroup label="Live classes">
                {classOptions.map((c) => (
                  <option key={c.id} value={`live:${c.id}`}>
                    {c.title} · {formatIstDate(c.startsAt)}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </NativeSelect>
        </Field>
        <Field id="grant-until" label="Access until" hint="Leave empty for no end date">
          <Input id="grant-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      </div>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <Button type="submit" disabled={grant.isPending}>
        <KeyRound className="size-4" /> Give access
      </Button>
    </form>
  )
}

function AccessCard({ studentId, enrollments }: { studentId: string; enrollments: AdminEnrollment[] }) {
  const revoke = useRevokeAccess(studentId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Access</CardTitle>
        <CardDescription>Courses and live classes this student can open in the app.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {enrollments.length === 0 ? (
          <p className="text-muted-foreground text-sm">No courses or classes yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {enrollments.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                {e.item.type === 'course' ? (
                  <BookOpen className="text-primary size-4 shrink-0" />
                ) : (
                  <Radio className="text-primary size-4 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.item.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {sourceLabel[e.source]} on {formatIstDate(e.startsAt)} ·{' '}
                    {e.expiresAt ? `until ${formatIstDate(e.expiresAt)}` : 'no end date'}
                  </p>
                </div>
                <StatusBadge value={enrollmentState(e)} />
                {e.status === 'active' ? (
                  <ConfirmButton
                    trigger={
                      <Button variant="ghost" size="icon" aria-label={`Revoke ${e.item.title}`}>
                        <X className="text-destructive size-4" />
                      </Button>
                    }
                    title={`Remove access to "${e.item.title}"?`}
                    description={
                      e.source === 'purchase'
                        ? 'The student paid for this. Removing it does not refund them.'
                        : 'The student can no longer open it in the app.'
                    }
                    confirmLabel="Revoke access"
                    onConfirm={() =>
                      revoke.mutate(e.id, {
                        onSuccess: () => toast.success('Access removed'),
                        onError: (err) => toast.error(errorMessage(err)),
                      })
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <GiveAccess studentId={studentId} enrollments={enrollments} />
      </CardContent>
    </Card>
  )
}

function BatchesCard({ studentId, batches }: { studentId: string; batches: StudentBatch[] }) {
  const remove = useRemoveFromBatch(studentId)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Batches</CardTitle>
        <CardDescription>Add students to a batch from the batch’s page.</CardDescription>
      </CardHeader>
      <CardContent>
        {batches.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Users className="size-4" /> Not in any batch.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {batches.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={`/batches/${b.id}`} className="truncate text-sm font-medium hover:underline">
                    {b.name}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    Joined {formatIstDate(b.addedAt)} · attends {b.mode}
                  </p>
                </div>
                <StatusBadge value={b.status} />
                <ConfirmButton
                  trigger={
                    <Button variant="ghost" size="icon" aria-label={`Remove from ${b.name}`}>
                      <UserMinus className="text-destructive size-4" />
                    </Button>
                  }
                  title={`Remove the student from "${b.name}"?`}
                  description="They lose the batch’s classes, recordings and chat. Course access they bought stays."
                  confirmLabel="Remove from batch"
                  onConfirm={() =>
                    remove.mutate(b.id, {
                      onSuccess: () => toast.success(`Removed from ${b.name}`),
                      onError: (err) => toast.error(errorMessage(err)),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function OrdersCard({ orders }: { orders: AdminOrder[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Orders</CardTitle>
      </CardHeader>
      <CardContent>
        {orders.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Receipt className="size-4" /> No orders yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date (IST)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="text-sm">{o.itemTitle}</TableCell>
                  <TableCell className="text-right">{formatPrice(o.amountPaise)}</TableCell>
                  <TableCell>
                    <StatusBadge value={o.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{formatIstDateTime(o.paidAt ?? o.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

function EditName({ student }: { student: AdminStudent }) {
  const update = useUpdateStudent(student.id)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(student.fullName ?? '')
  const [branchId, setBranchId] = useState(student.branchId ?? '')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Enter the student’s name')
    update.mutate(
      { fullName: name.trim(), branchId: branchId || null },
      {
        onSuccess: () => {
          toast.success('Details saved')
          setOpen(false)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setName(student.fullName ?? '')
          setBranchId(student.branchId ?? '')
          setError(null)
          setOpen(true)
        }}
      >
        <Pencil className="size-4" /> Edit details
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Edit details</DialogTitle>
              <DialogDescription>The name shown in the app and to the student’s teachers, and the branch they study at.</DialogDescription>
            </DialogHeader>
            <Field id="student-name" label="Full name">
              <Input id="student-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </Field>
            <Field id="student-branch" label="Branch">
              <BranchSelect id="student-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} />
            </Field>
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
            <DialogFooter>
              <Button type="submit" disabled={update.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

function StatusAction({ student }: { student: AdminStudent }) {
  const update = useUpdateStudent(student.id)
  const setStatus = (status: 'active' | 'blocked') =>
    update.mutate(
      { status },
      {
        onSuccess: () => toast.success(status === 'blocked' ? 'Student blocked' : 'Student unblocked'),
        onError: (err) => toast.error(errorMessage(err)),
      },
    )

  return student.status === 'blocked' ? (
    <Button variant="outline" onClick={() => setStatus('active')} disabled={update.isPending}>
      Unblock
    </Button>
  ) : (
    <ConfirmButton
      trigger={<Button variant="outline">Block</Button>}
      title="Block this student?"
      description="They cannot use the app until you unblock them. Their courses are kept."
      confirmLabel="Block student"
      onConfirm={() => setStatus('blocked')}
    />
  )
}

export function StudentDetailPage() {
  const { id = '' } = useParams()
  const detail = useStudent(id)
  const branchName = useBranchNames()

  if (detail.isPending) return <LoadingRows rows={6} />
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
  const { student, enrollments, batches, orders } = detail.data

  return (
    <>
      <Link to="/students" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All students
      </Link>
      <PageHeader
        title={student.fullName || formatPhone(student.phone) || 'Student'}
        description={[
          formatPhone(student.phone),
          student.email,
          student.branchId ? `${branchName(student.branchId)} branch` : null,
          `Joined ${formatIstDate(student.createdAt)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <StatusBadge value={student.status} />
            <EditName student={student} />
            <StatusAction student={student} />
            <DeleteButton kind="students" id={student.id} name={student.fullName || formatPhone(student.phone)} what="student" consequence="Their login, course access, batch places and messages are deleted." goTo="/students" />
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AccessCard studentId={student.id} enrollments={enrollments} />
        <div className="space-y-6">
          <BatchesCard studentId={student.id} batches={batches ?? []} />
          <OrdersCard orders={orders} />
        </div>
      </div>
    </>
  )
}
