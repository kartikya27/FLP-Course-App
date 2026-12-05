import { Plus, Search, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAddStudent, useStudents } from '@/api/hooks'
import { BranchFilter, BranchSelect } from '@/components/BranchSelect'
import { useBranchFilter, useBranchNames } from '@/lib/branch-filter'
import { DeleteButton } from '@/components/DeleteButton'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { errorMessage } from '@/lib/error-message'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatIstDate, formatPhone } from '@/lib/format'

function AddStudentDialog({ defaultBranch }: { defaultBranch: string }) {
  const navigate = useNavigate()
  const add = useAddStudent()
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [branchId, setBranchId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (phone.replace(/\D/g, '').length < 10) return setError('Enter a 10-digit mobile number')
    if (fullName.trim().length < 2) return setError('Enter the full name')
    setError(null)
    add.mutate(
      { phone: phone.trim(), fullName: fullName.trim(), email: email.trim() || null, branchId: branchId || null },
      {
        onSuccess: (student) => {
          toast.success(`${student.fullName ?? 'Student'} added. They log in with this number.`)
          setOpen(false)
          setPhone('')
          setFullName('')
          setEmail('')
          navigate(`/students/${student.id}`)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A new student starts in the branch being looked at.
        if (next) setBranchId(defaultBranch === 'none' ? '' : defaultBranch)
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> Add student
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add a student</DialogTitle>
            <DialogDescription>They log in to the app with this mobile number. Give them courses next.</DialogDescription>
          </DialogHeader>
          <Field id="student-phone" label="Mobile number" hint="10-digit Indian number">
            <Input id="student-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} />
          </Field>
          <Field id="student-name" label="Full name">
            <Input id="student-name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={80} />
          </Field>
          <Field id="student-email" label="Email (optional)">
            <Input id="student-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field id="student-branch" label="Branch">
            <BranchSelect id="student-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} />
          </Field>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={add.isPending}>
              Add student
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}

export function StudentsPage() {
  const [search, setSearch] = useState('')
  const query = useDebounced(search.trim(), 300)
  const [branch, setBranch] = useBranchFilter()
  const branchName = useBranchNames()
  const students = useStudents(query, branch)

  return (
    <>
      <PageHeader title="Students" description="Find students, add them and give them access." actions={<AddStudentDialog defaultBranch={branch} />} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="relative w-full max-w-sm">
        <Search className="text-muted-foreground absolute top-2.5 left-3 size-4" />
        <Input
          aria-label="Search students"
          placeholder="Search by name or mobile number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>
      <BranchFilter value={branch} onChange={setBranch} />
      </div>
      {students.isPending ? (
        <LoadingRows />
      ) : students.isError ? (
        <ErrorState error={students.error} onRetry={() => students.refetch()} />
      ) : students.data.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title={query || branch ? 'No students match' : 'No students yet'}
          message={query || branch ? 'Try another name, number or branch.' : 'Students appear here when they sign up or you add them.'}
        />
      ) : (
        <div className="bg-background rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead className="text-right">Access</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.data.items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link to={`/students/${s.id}`} className="text-primary font-medium hover:underline">
                      {s.fullName || 'No name yet'}
                    </Link>
                    {s.email ? <p className="text-muted-foreground text-xs">{s.email}</p> : null}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">{formatPhone(s.phone)}</TableCell>
                  <TableCell className="text-sm">{branchName(s.branchId) ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-right">{s.enrollmentCount}</TableCell>
                  <TableCell>
                    <StatusBadge value={s.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{formatIstDate(s.createdAt)}</TableCell>
                  <TableCell>
                    <DeleteButton compact kind="students" id={s.id} name={s.fullName || formatPhone(s.phone)} what="student" consequence="Their login, course access, batch places and messages are deleted." />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {students.data.total > students.data.items.length ? (
            <p className="text-muted-foreground border-t px-4 py-3 text-sm">
              Showing {students.data.items.length} of {students.data.total}. Search to narrow it down.
            </p>
          ) : null}
        </div>
      )}
    </>
  )
}
