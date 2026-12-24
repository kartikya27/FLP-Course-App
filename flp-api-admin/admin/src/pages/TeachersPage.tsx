import { GraduationCap, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useSaveTeacher, useTeachers } from '@/api/hooks'
import type { TeacherRow } from '@/api/types'
import { BranchFilter, BranchSelect } from '@/components/BranchSelect'
import { inBranch, useBranchFilter, useBranchNames } from '@/lib/branch-filter'
import { DeleteButton } from '@/components/DeleteButton'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/error-message'
import { formatPhone } from '@/lib/format'

function TeacherForm({ teacher, defaultBranch, onDone }: { teacher: TeacherRow | null; defaultBranch: string; onDone: () => void }) {
  const save = useSaveTeacher()
  const [form, setForm] = useState({
    fullName: teacher?.fullName ?? '',
    email: teacher?.email ?? '',
    phone: teacher?.phone ?? '',
    headline: teacher?.headline ?? '',
    bio: teacher?.bio ?? '',
    zoomUser: teacher?.zoomUser ?? '',
    active: teacher ? teacher.status === 'active' : true,
    branchId: teacher ? (teacher.branchId ?? '') : defaultBranch === 'none' ? '' : defaultBranch,
  })
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (form.fullName.trim().length < 2) return setError('Enter the teacher’s full name')
    setError(null)
    save.mutate(
      {
        id: teacher?.id,
        body: {
          fullName: form.fullName.trim(),
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          headline: form.headline.trim(),
          bio: form.bio.trim(),
          zoomUser: form.zoomUser.trim() || null,
          branchId: form.branchId || null,
          ...(teacher ? { status: form.active ? 'active' : 'inactive' } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(teacher ? 'Teacher saved' : 'Teacher added')
          onDone()
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{teacher ? 'Edit teacher' : 'Add a teacher'}</DialogTitle>
        <DialogDescription>With an email, the teacher can log in here to run their batches and classes.</DialogDescription>
      </DialogHeader>
      <Field id="teacher-name" label="Full name">
        <Input id="teacher-name" value={form.fullName} onChange={set('fullName')} maxLength={80} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="teacher-email" label="Email (for login)">
          <Input id="teacher-email" type="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field id="teacher-phone" label="Mobile number">
          <Input id="teacher-phone" inputMode="tel" value={form.phone} onChange={set('phone')} />
        </Field>
      </div>
      <Field id="teacher-branch" label="Branch" hint="Teachers can still teach courses sold in every branch.">
        <BranchSelect id="teacher-branch" value={form.branchId} onChange={set('branchId')} />
      </Field>
      <Field id="teacher-headline" label="Headline" hint="Shown to students, e.g. Business coach, 12 years teaching">
        <Input id="teacher-headline" value={form.headline} onChange={set('headline')} maxLength={120} />
      </Field>
      <Field id="teacher-bio" label="About">
        <Textarea id="teacher-bio" rows={3} value={form.bio} onChange={set('bio')} />
      </Field>
      <Field id="teacher-zoom" label="Zoom user (email)" hint="Hosts this teacher’s classes. Leave empty to use FLP’s main Zoom user.">
        <Input id="teacher-zoom" value={form.zoomUser} onChange={set('zoomUser')} />
      </Field>
      {teacher ? (
        <div className="flex items-center gap-3">
          <Switch id="teacher-active" checked={form.active} onCheckedChange={(active) => setForm((f) => ({ ...f, active }))} />
          <Label htmlFor="teacher-active">Active (can log in and be given classes)</Label>
        </div>
      ) : null}
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={save.isPending}>
          {teacher ? 'Save teacher' : 'Add teacher'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function TeachersPage() {
  const teachers = useTeachers()
  const [branch, setBranch] = useBranchFilter()
  const branchName = useBranchNames()
  const shown = (teachers.data ?? []).filter((t) => inBranch(branch, t.branchId))
  const [editing, setEditing] = useState<TeacherRow | null>(null)
  const [open, setOpen] = useState(false)
  const openFor = (t: TeacherRow | null) => {
    setEditing(t)
    setOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Teachers"
        description="Add teachers once, then pick them for courses, live classes and batches."
        actions={
          <Button onClick={() => openFor(null)}>
            <Plus className="size-4" /> Add teacher
          </Button>
        }
      />
      <div className="mb-4">
        <BranchFilter value={branch} onChange={setBranch} />
      </div>
      {teachers.isPending ? (
        <LoadingRows />
      ) : teachers.isError ? (
        <ErrorState error={teachers.error} onRetry={() => teachers.refetch()} />
      ) : teachers.data.length > 0 && shown.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No teachers in this branch" message="Pick another branch, or give a teacher this branch." />
      ) : teachers.data.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No teachers yet" message="Add your first teacher to give them courses and batches." />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Teacher</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead>Login</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead className="text-right">Courses</TableHead>
                <TableHead className="text-right">Batches</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>
                    <button type="button" onClick={() => openFor(t)} className="text-primary text-left font-medium hover:underline">
                      {t.fullName}
                    </button>
                    {t.headline ? <p className="text-muted-foreground max-w-xs truncate text-xs">{t.headline}</p> : null}
                  </TableCell>
                  <TableCell className="text-sm">{branchName(t.branchId) ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="text-sm">
                    {t.email ?? <span className="text-muted-foreground">No email</span>}
                    {t.email && !t.hasLogin ? <p className="text-xs text-amber-700">Logs in after first sign-in</p> : null}
                  </TableCell>
                  <TableCell className="text-sm">{formatPhone(t.phone) || '—'}</TableCell>
                  <TableCell className="text-right">{t.courseCount}</TableCell>
                  <TableCell className="text-right">{t.batchCount}</TableCell>
                  <TableCell>
                    <StatusBadge value={t.status === 'active' ? 'active' : 'inactive'} />
                  </TableCell>
                  <TableCell>
                    <DeleteButton compact kind="teachers" id={t.id} name={t.fullName} what="teacher" consequence="Their login is removed. Their courses and classes stay, without a teacher." />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <TeacherForm key={editing?.id ?? 'new'} teacher={editing} defaultBranch={branch} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
