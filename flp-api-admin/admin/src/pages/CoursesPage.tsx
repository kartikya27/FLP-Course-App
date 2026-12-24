import { BookOpen, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAdminCourses, useCategories, useCreateCourse } from '@/api/hooks'
import { DeleteButton } from '@/components/DeleteButton'
import { Field, NativeSelect } from '@/components/Field'
import { TeacherSelect } from '@/components/TeacherSelect'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { errorMessage } from '@/lib/error-message'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatIstDate, formatPrice, rupeesToPaise } from '@/lib/format'

function NewCourseDialog() {
  const navigate = useNavigate()
  const categories = useCategories()
  const create = useCreateCourse()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [teacherId, setTeacherId] = useState('')
  const [price, setPrice] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const pricePaise = rupeesToPaise(price)
    if (title.trim().length < 3) return setError('Title must be at least 3 characters')
    if (!teacherId) return setError('Choose the teacher')
    if (pricePaise === null) return setError('Enter a price in rupees, e.g. 1999 (0 for free)')
    setError(null)
    create.mutate(
      { title: title.trim(), teacherId, pricePaise, categoryId: categoryId || null },
      {
        onSuccess: (course) => {
          toast.success('Course created as a draft')
          setOpen(false)
          navigate(`/courses/${course.id}`)
        },
        onError: (err) => setError(errorMessage(err)),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> New course
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New course</DialogTitle>
            <DialogDescription>It starts as a draft. Add lessons, then publish it.</DialogDescription>
          </DialogHeader>
          <Field id="course-title" label="Title">
            <Input id="course-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
          </Field>
          <Field id="course-teacher" label="Teacher">
            <TeacherSelect id="course-teacher" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="course-price" label="Price (₹)" hint="0 makes it free">
              <Input id="course-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
            <Field id="course-category" label="Category">
              <NativeSelect id="course-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">No category</option>
                {(categories.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={create.isPending}>
              Create course
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CoursesPage() {
  const courses = useAdminCourses()

  return (
    <>
      <PageHeader title="Courses" description="Create courses, build their lessons and publish them." actions={<NewCourseDialog />} />
      {courses.isPending ? (
        <LoadingRows />
      ) : courses.isError ? (
        <ErrorState error={courses.error} onRetry={() => courses.refetch()} />
      ) : courses.data.length === 0 ? (
        <EmptyState icon={BookOpen} title="No courses yet" message="Create your first course to get started." />
      ) : (
        <div className="bg-card overflow-hidden rounded-[10px] border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Course</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Lessons</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {courses.data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link to={`/courses/${c.id}`} className="text-primary font-medium hover:underline">
                      {c.title}
                    </Link>
                    <p className="text-muted-foreground text-xs">
                      {c.instructorName}
                      {c.category ? ` · ${c.category.name}` : ''}
                    </p>
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={c.status} />
                  </TableCell>
                  <TableCell className="text-right">{formatPrice(c.pricePaise)}</TableCell>
                  <TableCell className="text-right">{c.lessonCount}</TableCell>
                  <TableCell className="text-right">{c.studentCount}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{formatIstDate(c.updatedAt)}</TableCell>
                  <TableCell>
                    <DeleteButton compact kind="courses" id={c.id} name={c.title} what="course" consequence="Its lessons, live classes, student access and Q&A are deleted too." />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
