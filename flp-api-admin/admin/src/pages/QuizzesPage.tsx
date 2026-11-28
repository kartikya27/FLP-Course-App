import { ChevronRight, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { useQuizCourses } from '@/api/hooks'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'

// Every course's chapters, with how many quiz questions each has.
export function QuizzesPage() {
  const courses = useQuizCourses()

  return (
    <>
      <PageHeader
        title="Chapter quizzes"
        description="After a chapter, each student answers 3 random questions from its bank. The AI marks the answers and you get the report. Give each chapter a short description so the AI writes good questions."
      />
      {courses.isPending ? (
        <LoadingRows rows={6} />
      ) : courses.isError ? (
        <ErrorState error={courses.error} onRetry={() => courses.refetch()} />
      ) : !courses.data.length ? (
        <p className="text-muted-foreground py-14 text-center text-sm">No courses yet.</p>
      ) : (
        <div className="space-y-6">
          {courses.data.map((course) => (
            <section key={course.id} className="bg-card overflow-hidden rounded-[10px] border">
              <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
                <h2 className="font-semibold">{course.title}</h2>
                <StatusBadge value={course.status} />
              </header>
              {course.chapters.length ? (
                <ul className="divide-y">
                  {course.chapters.map((chapter, i) => (
                    <li key={chapter.id}>
                      <Link
                        to={`/quizzes/chapters/${chapter.id}`}
                        className="hover:bg-muted/50 focus-visible:bg-muted/50 flex items-center gap-3 px-4 py-3 outline-none"
                      >
                        <span className="text-muted-foreground w-6 text-sm">{i + 1}.</span>
                        <span className="flex-1">
                          <span className="font-medium">{chapter.title}</span>
                          {!chapter.hasDescription ? (
                            <span className="ml-2 text-xs text-amber-700">Add a description for better questions</span>
                          ) : null}
                        </span>
                        <span className={chapter.questions >= 3 ? 'text-sm' : 'text-muted-foreground text-sm'}>
                          {chapter.questions ? `${chapter.questions} question${chapter.questions === 1 ? '' : 's'}` : (
                            <span className="inline-flex items-center gap-1">
                              <Sparkles className="size-3.5" /> No quiz yet
                            </span>
                          )}
                        </span>
                        <ChevronRight className="text-muted-foreground size-4" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground px-4 py-3 text-sm">No chapters yet.</p>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  )
}
