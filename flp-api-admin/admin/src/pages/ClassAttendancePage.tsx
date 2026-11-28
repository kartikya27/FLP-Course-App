import { ArrowLeft, Check, X } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useAttendanceSheet, useMarkAttendance, type AttendanceMarkInput } from '@/api/hooks'
import type { AttendanceStatus, AttendanceStudent } from '@/api/types'
import { ModeToggle } from '@/components/ModeToggle'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { errorMessage } from '@/lib/error-message'
import { formatIstDay, formatIstTime } from '@/lib/format'
import { cn } from '@/lib/utils'

function StatusButtons({
  student,
  disabled,
  onMark,
}: {
  student: AttendanceStudent
  disabled: boolean
  onMark: (status: AttendanceStatus | null) => void
}) {
  const name = student.fullName ?? 'this student'
  // Pressing the chosen status again clears it.
  const choose = (status: AttendanceStatus) => onMark(student.status === status ? null : status)
  return (
    <div className="flex gap-1.5">
      <Button
        size="sm"
        variant="outline"
        aria-pressed={student.status === 'present'}
        aria-label={`Mark ${name} present`}
        disabled={disabled}
        onClick={() => choose('present')}
        className={cn(student.status === 'present' && 'border-brand-green bg-brand-green/12 text-[#2f7d5d] hover:bg-brand-green/20')}
      >
        <Check className="size-3.5" /> Present
      </Button>
      <Button
        size="sm"
        variant="outline"
        aria-pressed={student.status === 'absent'}
        aria-label={`Mark ${name} absent`}
        disabled={disabled}
        onClick={() => choose('absent')}
        className={cn(student.status === 'absent' && 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100')}
      >
        <X className="size-3.5" /> Absent
      </Button>
    </div>
  )
}

function markedNote(s: AttendanceStudent) {
  if (!s.status) return 'Not marked'
  if (s.auto) return `Joined from the app${s.joinedAt ? ` at ${formatIstTime(s.joinedAt)}` : ''}`
  return `Marked by ${s.markedByName ?? 'staff'}${s.markedAt ? ` at ${formatIstTime(s.markedAt)}` : ''}`
}

export function ClassAttendancePage() {
  const { id = '' } = useParams()
  const sheet = useAttendanceSheet(id)
  const mark = useMarkAttendance(id)

  if (sheet.isPending) return <LoadingRows rows={6} />
  if (sheet.isError) return <ErrorState error={sheet.error} onRetry={() => sheet.refetch()} />
  const { liveClass, counts, students, canMark } = sheet.data
  const busy = mark.isPending

  const save = (marks: AttendanceMarkInput[], done?: string) =>
    mark.mutate(marks, {
      onSuccess: () => (done ? toast.success(done) : undefined),
      onError: (err) => toast.error(errorMessage(err)),
    })
  const unmarked = students.filter((s) => s.status === null)

  return (
    <>
      <Link to="/attendance" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All classes
      </Link>
      <PageHeader
        title={liveClass.title}
        description={
          <>
            {formatIstDay(liveClass.startsAt)}, {formatIstTime(liveClass.startsAt)} – {formatIstTime(liveClass.endsAt)} IST
            {liveClass.batch ? (
              <>
                {' · '}
                <Link to={`/batches/${liveClass.batch.id}`} className="underline-offset-2 hover:underline">
                  {liveClass.batch.name}
                </Link>
              </>
            ) : null}
            {liveClass.teacherName ? ` · ${liveClass.teacherName}` : ''}
          </>
        }
        actions={<StatusBadge value={liveClass.status} />}
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <dl className="flex flex-wrap gap-2 text-sm" aria-label="Attendance so far">
          {[
            ['Present', counts.present, 'bg-brand-green/12 text-[#2f7d5d]'],
            ['Absent', counts.absent, 'bg-red-50 text-red-700'],
            ['Not marked', counts.unmarked, 'bg-slate-100 text-slate-600'],
            ['Offline', counts.offline, 'bg-brand-blue/10 text-brand-blue'],
          ].map(([label, value, tone]) => (
            <div key={label as string} className={cn('flex gap-1.5 rounded-md px-2.5 py-1', tone as string)}>
              <dt>{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {canMark && unmarked.length ? (
          <div className="ml-auto flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => save(unmarked.map((s) => ({ userId: s.userId, status: 'present' })), `${unmarked.length} marked present`)}
            >
              Mark the rest present
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => save(unmarked.map((s) => ({ userId: s.userId, status: 'absent' })), `${unmarked.length} marked absent`)}
            >
              Mark the rest absent
            </Button>
          </div>
        ) : null}
      </div>

      {!canMark ? (
        <p role="status" className="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          {liveClass.status === 'cancelled'
            ? 'This class was cancelled, so there is no attendance to take.'
            : 'Attendance opens 15 minutes before the class starts. Students can still switch between online and offline until then.'}
        </p>
      ) : null}

      <div className="bg-card overflow-hidden rounded-[10px] border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              <TableHead>How they attend</TableHead>
              <TableHead>Attendance</TableHead>
              <TableHead>Marked</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((s) => (
              <TableRow key={s.userId}>
                <TableCell>
                  <p className="font-medium">{s.fullName ?? 'No name yet'}</p>
                  {s.memberMode === null ? <p className="text-muted-foreground text-xs">Not in the batch any more</p> : null}
                </TableCell>
                <TableCell>
                  <ModeToggle
                    label={`How ${s.fullName ?? 'this student'} attends`}
                    value={s.mode}
                    disabled={busy || !canMark}
                    onChange={(mode) => save([{ userId: s.userId, status: s.status, mode }])}
                  />
                  <p className="text-muted-foreground mt-1 text-xs">
                    {s.modeChosen
                      ? `Chose ${s.mode} in the app`
                      : s.memberMode
                        ? `Usually ${s.memberMode}`
                        : ''}
                  </p>
                </TableCell>
                <TableCell>
                  <StatusButtons student={s} disabled={busy || !canMark} onMark={(status) => save([{ userId: s.userId, status }])} />
                </TableCell>
                <TableCell className="text-muted-foreground text-xs">{markedNote(s)}</TableCell>
              </TableRow>
            ))}
            {!students.length ? (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground py-8 text-center text-sm">
                  {liveClass.batch ? 'No students in this batch.' : 'Nobody has joined this class from the app yet.'}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
