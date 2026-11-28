import { ClipboardCheck } from 'lucide-react'
import { Link } from 'react-router'
import { useAttendanceClasses } from '@/api/hooks'
import { AttendanceExport } from '@/components/AttendanceExport'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatIstDay, formatIstTime } from '@/lib/format'

// Classes that have started (or start within 15 minutes), newest first, to take attendance for.
export function AttendancePage() {
  const classes = useAttendanceClasses()

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Students who join from the app are marked present by themselves. Mark offline students, and anyone who missed the class, here."
        actions={<AttendanceExport />}
      />
      {classes.isPending ? (
        <LoadingRows rows={6} />
      ) : classes.isError ? (
        <ErrorState error={classes.error} onRetry={() => classes.refetch()} />
      ) : !classes.data.length ? (
        <div className="bg-card text-muted-foreground flex flex-col items-center gap-2 rounded-[10px] border py-14 text-center text-sm">
          <ClipboardCheck className="size-8 opacity-40" />
          No classes to take attendance for yet. They appear here 15 minutes before they start.
        </div>
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Class</TableHead>
                <TableHead>When (IST)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Attendance</TableHead>
                <TableHead className="w-40" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {classes.data.map((c) => {
                const unmarked = Math.max(c.students - c.present - c.absent, 0)
                return (
                  <TableRow key={c.id}>
                    <TableCell>
                      <p className="font-medium">{c.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {c.batch ? `Batch: ${c.batch.name}` : 'Not a batch class'}
                        {c.teacherName ? ` · ${c.teacherName}` : ''}
                      </p>
                    </TableCell>
                    <TableCell className="text-sm">
                      {formatIstDay(c.startsAt)}, {formatIstTime(c.startsAt)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={c.status} />
                    </TableCell>
                    <TableCell className="text-sm">
                      <span className="font-medium text-[#2f7d5d]">{c.present} present</span>
                      {c.absent ? <span className="text-red-700"> · {c.absent} absent</span> : null}
                      {unmarked ? <span className="text-muted-foreground"> · {unmarked} not marked</span> : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant={unmarked ? 'default' : 'outline'}>
                        <Link to={`/attendance/${c.id}`}>{unmarked ? 'Take attendance' : 'View'}</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
