import { ArrowDown, ArrowLeft, ArrowUp, FileText, Pencil, PlayCircle, Plus, Trash2, UserMinus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import {
  useAddLesson,
  useAddSection,
  useAdminCourse,
  useCategories,
  useCourseStudents,
  useDeleteLesson,
  useDeleteSection,
  useRemoveCourseStudent,
  useRenameSection,
  useReorderLessons,
  useReorderSections,
  useUpdateCourse,
  useUpdateLesson,
  type LessonInput,
} from '@/api/hooks'
import type { AdminCourse, AdminLesson, AdminSection, CourseStatus, LessonType } from '@/api/types'
import { ConfirmButton } from '@/components/ConfirmButton'
import { Field, NativeSelect } from '@/components/Field'
import { DeleteButton } from '@/components/DeleteButton'
import { PageHeader } from '@/components/PageHeader'
import { TeacherSelect } from '@/components/TeacherSelect'
import { ErrorState, LoadingRows } from '@/components/States'
import { errorMessage } from '@/lib/error-message'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { formatIstDate, formatPhone, paiseToRupees, rupeesToPaise } from '@/lib/format'
import { VideoUpload } from '@/components/VideoUpload'
import { PdfPicker } from '@/components/PdfPicker'
import { uploadLessonPdf } from '@/lib/upload-pdf'
import { keys } from '@/api/hooks'
import { useQueryClient } from '@tanstack/react-query'

function move<T>(items: T[], index: number, delta: -1 | 1): T[] {
  const next = [...items]
  const [item] = next.splice(index, 1)
  next.splice(index + delta, 0, item!)
  return next
}

function CourseDetailsForm({ course }: { course: AdminCourse }) {
  const categories = useCategories()
  const update = useUpdateCourse(course.id)
  const [form, setForm] = useState({
    title: course.title,
    slug: course.slug,
    categoryId: course.categoryId ?? '',
    shortDescription: course.shortDescription,
    description: course.description,
    teacherId: course.teacherId ?? '',
    price: paiseToRupees(course.pricePaise),
    validityDays: course.validityDays ? String(course.validityDays) : '',
  })
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const pricePaise = rupeesToPaise(form.price)
    if (pricePaise === null) return setError('Enter a price in rupees (0 for free)')
    const validity = form.validityDays.trim() ? Number(form.validityDays) : null
    if (validity !== null && (!Number.isInteger(validity) || validity < 1)) return setError('Access days must be a whole number')
    setError(null)
    update.mutate(
      {
        title: form.title.trim(),
        slug: form.slug.trim(),
        categoryId: form.categoryId || null,
        shortDescription: form.shortDescription.trim(),
        description: form.description.trim(),
        ...(form.teacherId ? { teacherId: form.teacherId } : {}),
        pricePaise,
        validityDays: validity,
      },
      { onSuccess: () => toast.success('Course saved'), onError: (err) => setError(errorMessage(err)) },
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field id="title" label="Title">
            <Input id="title" value={form.title} onChange={set('title')} maxLength={150} />
          </Field>
          <Field id="slug" label="Web address" hint="Used in links, e.g. start-your-home-business">
            <Input id="slug" value={form.slug} onChange={set('slug')} maxLength={100} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="teacher" label="Teacher" hint={course.teacherId ? undefined : `Was typed as “${course.instructorName}”`}>
              <TeacherSelect id="teacher" value={form.teacherId} onChange={set('teacherId')} />
            </Field>
            <Field id="category" label="Category">
              <NativeSelect id="category" value={form.categoryId} onChange={set('categoryId')}>
                <option value="">No category</option>
                {(categories.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="price" label="Price (₹)" hint="0 makes it free">
              <Input id="price" inputMode="decimal" value={form.price} onChange={set('price')} />
            </Field>
            <Field id="validity" label="Access (days)" hint="Leave empty for lifetime access">
              <Input id="validity" inputMode="numeric" value={form.validityDays} onChange={set('validityDays')} />
            </Field>
          </div>
          <Field id="short" label="Short description" hint="One line shown on course cards">
            <Input id="short" value={form.shortDescription} onChange={set('shortDescription')} maxLength={300} />
          </Field>
          <Field id="description" label="About this course">
            <Textarea id="description" rows={6} value={form.description} onChange={set('description')} />
          </Field>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button type="submit" disabled={update.isPending}>
            Save details
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function LessonDialog({
  courseId,
  sectionId,
  lesson,
  open,
  onOpenChange,
}: {
  courseId: string
  sectionId: string
  lesson: AdminLesson | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <LessonForm
          key={lesson?.id ?? 'new'}
          courseId={courseId}
          sectionId={sectionId}
          lesson={lesson}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

// Mounted each time the dialog opens, so it always starts from what is being edited.
function LessonForm({
  courseId,
  sectionId,
  lesson,
  onDone,
}: {
  courseId: string
  sectionId: string
  lesson: AdminLesson | null
  onDone: () => void
}) {
  const add = useAddLesson(courseId)
  const update = useUpdateLesson(courseId)
  const [title, setTitle] = useState(lesson?.title ?? '')
  const [type, setType] = useState<LessonType>(lesson?.type ?? 'video')
  const [minutes, setMinutes] = useState(lesson?.durationSeconds ? String(Math.round(lesson.durationSeconds / 60)) : '')
  const [free, setFree] = useState(lesson?.isFreePreview ?? false)
  const [videoId, setVideoId] = useState(lesson?.bunnyVideoId ?? '')
  const [uploading, setUploading] = useState(false)
  const [showVideoId, setShowVideoId] = useState(false)
  const [body, setBody] = useState(lesson?.body ?? '')
  const [pdf, setPdf] = useState<File | null>(null)
  const [pdfPercent, setPdfPercent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const client = useQueryClient()

  // After the lesson is saved, its PDF (if one was chosen) goes up.
  const afterSave = async (saved: AdminLesson) => {
    if (type === 'pdf' && pdf) {
      setPdfPercent(0)
      try {
        await uploadLessonPdf(saved.id, pdf, setPdfPercent)
      } catch (err) {
        setPdfPercent(null)
        setError(`Lesson saved, but the PDF did not upload: ${errorMessage(err)}`)
        client.invalidateQueries({ queryKey: keys.course(courseId) })
        return
      }
      client.invalidateQueries({ queryKey: keys.course(courseId) })
      toast.success('PDF uploaded')
    }
    onDone()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError('Title is required')
    const mins = minutes.trim() ? Number(minutes) : null
    if (mins !== null && (!Number.isFinite(mins) || mins < 0)) return setError('Duration must be a number of minutes')
    const input: LessonInput = {
      title: title.trim(),
      type,
      durationSeconds: mins === null ? null : Math.round(mins * 60),
      isFreePreview: free,
      bunnyVideoId: type === 'video' ? videoId.trim() || null : null,
      body: type === 'text' ? body : null,
    }
    const done = { onSuccess: (saved: AdminLesson) => void afterSave(saved), onError: (err: unknown) => setError(errorMessage(err)) }
    if (lesson) update.mutate({ id: lesson.id, lesson: input }, done)
    else add.mutate({ sectionId, lesson: input }, done)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{lesson ? 'Edit lesson' : 'New lesson'}</DialogTitle>
        <DialogDescription>
          {type === 'pdf'
            ? 'Upload the PDF here; students read it in the app and cannot download it.'
            : type === 'text'
              ? 'Write the lesson here; students read it in the app.'
              : 'Upload the video here; students watch it in the app.'}
        </DialogDescription>
      </DialogHeader>
      <Field id="lesson-title" label="Lesson title">
        <Input id="lesson-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="lesson-type" label="Type">
          <NativeSelect id="lesson-type" value={type} onChange={(e) => setType(e.target.value as LessonType)}>
            <option value="video">Video</option>
            <option value="text">Reading</option>
            <option value="pdf">PDF</option>
          </NativeSelect>
        </Field>
        <Field id="lesson-minutes" label="Duration (minutes)">
          <Input id="lesson-minutes" inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
      </div>
      {type === 'video' ? (
        <div className="space-y-2">
          <Label>Video</Label>
          <VideoUpload
            title={title}
            hasVideo={Boolean(videoId.trim())}
            onUploaded={setVideoId}
            onUploadingChange={setUploading}
            onDuration={(seconds) => setMinutes((m) => m || String(Math.max(1, Math.round(seconds / 60))))}
          />
          {showVideoId ? (
            <Field id="lesson-video" label="Bunny video ID" hint="Only if the video is already in the Bunny Stream library">
              <Input id="lesson-video" value={videoId} onChange={(e) => setVideoId(e.target.value)} />
            </Field>
          ) : (
            <button type="button" className="text-muted-foreground text-xs underline" onClick={() => setShowVideoId(true)}>
              Already in Bunny? Enter its video ID
            </button>
          )}
        </div>
      ) : null}
      {type === 'pdf' ? (
        <div className="space-y-2">
          <Label>PDF</Label>
          <PdfPicker
            hasFile={Boolean(lesson?.hasFile)}
            file={pdf}
            percent={pdfPercent}
            onChange={(file, problem) => {
              setPdf(file)
              setError(problem ?? null)
            }}
          />
        </div>
      ) : null}
      {type === 'text' ? (
        <Field id="lesson-body" label="Lesson text" hint="Leave a blank line between paragraphs">
          <Textarea id="lesson-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      ) : null}
      <div className="flex items-center gap-3">
        <Switch id="lesson-free" checked={free} onCheckedChange={setFree} />
        <Label htmlFor="lesson-free">Free preview (anyone can watch)</Label>
      </div>
      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={add.isPending || update.isPending || uploading || pdfPercent !== null}>
          {uploading || pdfPercent !== null ? 'Uploading…' : 'Save lesson'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function SectionCard({
  course,
  section,
  index,
}: {
  course: AdminCourse
  section: AdminSection
  index: number
}) {
  const rename = useRenameSection(course.id)
  const remove = useDeleteSection(course.id)
  const reorderSections = useReorderSections(course.id)
  const reorderLessons = useReorderLessons(course.id)
  const removeLesson = useDeleteLesson(course.id)
  const [title, setTitle] = useState(section.title)
  const [editing, setEditing] = useState<AdminLesson | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const sections = course.sections
  const fail = (err: unknown) => toast.error(errorMessage(err))

  const moveSection = (delta: -1 | 1) =>
    reorderSections.mutate(move(sections, index, delta).map((s) => s.id), { onError: fail })
  const moveLesson = (lessonIndex: number, delta: -1 | 1) =>
    reorderLessons.mutate(
      { sectionId: section.id, lessonIds: move(section.lessons, lessonIndex, delta).map((l) => l.id) },
      { onError: fail },
    )

  return (
    <Card className="gap-3 py-4">
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground w-6 text-sm font-semibold">{index + 1}.</span>
          <Input
            aria-label={`Section ${index + 1} title`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() =>
              title.trim() && title.trim() !== section.title
                ? rename.mutate({ id: section.id, title: title.trim() }, { onError: fail })
                : setTitle(section.title)
            }
            className="font-medium"
          />
          <Button variant="ghost" size="icon" aria-label={`Move ${section.title} up`} disabled={index === 0} onClick={() => moveSection(-1)}>
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move ${section.title} down`}
            disabled={index === sections.length - 1}
            onClick={() => moveSection(1)}
          >
            <ArrowDown className="size-4" />
          </Button>
          <ConfirmButton
            trigger={
              <Button variant="ghost" size="icon" aria-label={`Delete ${section.title}`}>
                <Trash2 className="text-destructive size-4" />
              </Button>
            }
            title={`Delete "${section.title}"?`}
            description="Its lessons are deleted too, along with students' progress on them."
            confirmLabel="Delete section"
            onConfirm={() => remove.mutate(section.id, { onError: fail })}
          />
        </div>

        <div className="space-y-1 pl-8">
          {section.lessons.map((lesson, i) => (
            <div key={lesson.id} className="hover:bg-muted/50 flex items-center gap-2 rounded-md px-2 py-1.5">
              {lesson.type === 'video' ? (
                <PlayCircle className="text-primary size-4 shrink-0" />
              ) : (
                <FileText className="text-primary size-4 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm">{lesson.title}</span>
              {lesson.isFreePreview ? <span className="text-brand-green text-xs font-semibold">FREE PREVIEW</span> : null}
              {lesson.type === 'video' && !lesson.bunnyVideoId ? (
                <span className="text-xs text-amber-600">No video yet</span>
              ) : null}
              {lesson.type === 'pdf' && !lesson.hasFile ? <span className="text-xs text-amber-600">No PDF yet</span> : null}
              <span className="text-muted-foreground w-14 text-right text-xs">
                {lesson.durationSeconds ? `${Math.round(lesson.durationSeconds / 60)} min` : ''}
              </span>
              <Button variant="ghost" size="icon" className="size-7" aria-label={`Move ${lesson.title} up`} disabled={i === 0} onClick={() => moveLesson(i, -1)}>
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Move ${lesson.title} down`}
                disabled={i === section.lessons.length - 1}
                onClick={() => moveLesson(i, 1)}
              >
                <ArrowDown className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={`Edit ${lesson.title}`}
                onClick={() => {
                  setEditing(lesson)
                  setDialogOpen(true)
                }}
              >
                <Pencil className="size-3.5" />
              </Button>
              <ConfirmButton
                trigger={
                  <Button variant="ghost" size="icon" className="size-7" aria-label={`Delete ${lesson.title}`}>
                    <Trash2 className="text-destructive size-3.5" />
                  </Button>
                }
                title={`Delete "${lesson.title}"?`}
                description="Students lose their progress on this lesson."
                confirmLabel="Delete lesson"
                onConfirm={() => removeLesson.mutate(lesson.id, { onError: fail })}
              />
            </div>
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="text-primary"
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="size-4" /> Add lesson
          </Button>
        </div>
      </CardContent>
      <LessonDialog courseId={course.id} sectionId={section.id} lesson={editing} open={dialogOpen} onOpenChange={setDialogOpen} />
    </Card>
  )
}

function Curriculum({ course }: { course: AdminCourse }) {
  const addSection = useAddSection(course.id)
  const [title, setTitle] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    addSection.mutate(title.trim(), {
      onSuccess: () => setTitle(''),
      onError: (err) => toast.error(errorMessage(err)),
    })
  }

  const lessonCount = course.sections.reduce((n, s) => n + s.lessons.length, 0)

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Curriculum</h2>
        <p className="text-muted-foreground text-sm">
          {course.sections.length} sections · {lessonCount} lessons
        </p>
      </div>
      {course.sections.map((section, index) => (
        <SectionCard key={section.id} course={course} section={section} index={index} />
      ))}
      <form onSubmit={submit} className="flex gap-2">
        <Input aria-label="New section" placeholder="New section title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} />
        <Button type="submit" variant="outline" disabled={addSection.isPending}>
          <Plus className="size-4" /> Add section
        </Button>
      </form>
    </div>
  )
}

const accessSource = { purchase: 'Bought', free: 'Free', admin_assigned: 'Given by admin' } as const

// Who has this course. Removing someone takes their access away (a purchase is not refunded).
function CourseStudents({ courseId }: { courseId: string }) {
  const students = useCourseStudents(courseId)
  const remove = useRemoveCourseStudent(courseId)
  const [search, setSearch] = useState('')

  if (students.isPending) return <LoadingRows rows={3} />
  if (students.isError) return <ErrorState error={students.error} onRetry={() => students.refetch()} />
  const query = search.trim().toLowerCase()
  const digits = query.replace(/\D/g, '')
  const rows = students.data.filter(
    (r) => !query || (r.student.fullName ?? '').toLowerCase().includes(query) || (digits && (r.student.phone ?? '').includes(digits)),
  )

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-base">Students ({students.data.length})</CardTitle>
        {students.data.length > 5 ? (
          <Input aria-label="Search students" placeholder="Search by name or number" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
        ) : null}
      </CardHeader>
      <CardContent>
        {students.data.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nobody has this course yet. Give access from a student’s page.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Until</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const name = r.student.fullName ?? 'No name yet'
                return (
                  <TableRow key={r.enrollmentId}>
                    <TableCell>
                      <Link to={`/students/${r.student.id}`} className="font-medium hover:underline">
                        {name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm">{formatPhone(r.student.phone)}</TableCell>
                    <TableCell className="text-sm">
                      {accessSource[r.source]} on {formatIstDate(r.startsAt)}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.expiresAt ? (
                        <span className={r.isActive ? undefined : 'text-destructive'}>
                          {r.isActive ? formatIstDate(r.expiresAt) : `Expired ${formatIstDate(r.expiresAt)}`}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">No end date</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <ConfirmButton
                        trigger={
                          <Button variant="ghost" size="icon" aria-label={`Remove ${name} from the course`}>
                            <UserMinus className="text-destructive size-4" />
                          </Button>
                        }
                        title={`Remove ${name} from this course?`}
                        description={
                          r.source === 'purchase'
                            ? 'They paid for it. Removing it does not refund them. They can no longer open it in the app.'
                            : 'They can no longer open it in the app.'
                        }
                        confirmLabel="Remove student"
                        onConfirm={() =>
                          remove.mutate(r.enrollmentId, {
                            onSuccess: () => toast.success(`${name} removed from the course`),
                            onError: (err) => toast.error(errorMessage(err)),
                          })
                        }
                      />
                    </TableCell>
                  </TableRow>
                )
              })}
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground py-6 text-center text-sm">
                    No matching students.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

export function CourseEditorPage() {
  const { id = '' } = useParams()
  const course = useAdminCourse(id)
  const update = useUpdateCourse(id)

  if (course.isPending) return <LoadingRows rows={8} />
  if (course.isError) return <ErrorState error={course.error} onRetry={() => course.refetch()} />
  const c = course.data

  const setStatus = (status: CourseStatus, message: string) =>
    update.mutate({ status }, { onSuccess: () => toast.success(message), onError: (err) => toast.error(errorMessage(err)) })

  return (
    <>
      <Link to="/courses" className="text-muted-foreground mb-3 inline-flex items-center gap-1 text-sm hover:underline">
        <ArrowLeft className="size-4" /> All courses
      </Link>
      <PageHeader
        title={c.title}
        description={`/${c.slug}`}
        actions={
          <>
            <StatusBadge value={c.status} />
            <DeleteButton kind="courses" id={c.id} name={c.title} what="course" consequence="Its lessons, live classes, student access and Q&A are deleted too." goTo="/courses" />
            {c.status === 'published' ? (
              <Button variant="outline" onClick={() => setStatus('draft', 'Course unpublished')}>
                Unpublish
              </Button>
            ) : (
              <Button onClick={() => setStatus('published', 'Course published — students can see it now')}>Publish</Button>
            )}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <CourseDetailsForm key={c.updatedAt} course={c} />
        <Curriculum course={c} />
      </div>
      <div className="mt-6">
        <CourseStudents courseId={c.id} />
      </div>
    </>
  )
}
