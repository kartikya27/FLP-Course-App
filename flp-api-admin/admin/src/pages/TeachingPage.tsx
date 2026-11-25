import { MessagesSquare, Radio } from 'lucide-react'
import { Link } from 'react-router'
import { useStaffBatches, useStaffLiveClasses } from '@/api/hooks'
import { useAuth } from '@/auth/AuthProvider'
import { ClassActions } from '@/components/ClassActions'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState, ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { formatIstDay, formatIstTime } from '@/lib/format'

function dayPhrase(at: string) {
  const day = formatIstDay(at)
  return day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : `on ${day}`
}

function greeting(now = new Date()) {
  const hour = new Date(now.getTime() + 330 * 60 * 1000).getUTCHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

// A teacher's home: the next classes with their controls, and batches waiting for a reply.
export function TeachingPage() {
  const { profile } = useAuth()
  const classes = useStaffLiveClasses('upcoming')
  const batches = useStaffBatches()
  const soon = (classes.data ?? []).filter((c) => c.status !== 'cancelled').slice(0, 6)

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${(profile?.fullName ?? 'Teacher').split(' ')[0]}`}
        description="Start your classes from here. Classes end at their end time unless you add minutes."
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-3 text-[15px] font-semibold">Your next classes</h2>
          {classes.isPending ? (
            <LoadingRows rows={3} />
          ) : classes.isError ? (
            <ErrorState error={classes.error} onRetry={() => classes.refetch()} />
          ) : soon.length === 0 ? (
            <EmptyState icon={Radio} title="No classes coming up" message="Add classes from one of your batches." />
          ) : (
            <ol className="bg-card divide-y rounded-[10px] border">
              {soon.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="w-24 shrink-0">
                    <p className="font-display text-[22px] leading-none font-semibold">{formatIstTime(c.startsAt).replace(/ (AM|PM)$/, '')}</p>
                    <p className="text-muted-foreground mt-1 text-xs">
                      {formatIstTime(c.startsAt).slice(-2)}, {formatIstDay(c.startsAt)}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.title}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      {c.batch?.name ?? c.course?.title ?? 'Standalone class'}, until {formatIstTime(c.endsAt)}
                    </p>
                  </div>
                  <StatusBadge value={c.status} />
                  <ClassActions liveClass={c} compact />
                </li>
              ))}
            </ol>
          )}
        </section>
        <section>
          <h2 className="mb-3 text-[15px] font-semibold">Your batches</h2>
          {batches.isPending ? (
            <LoadingRows rows={2} />
          ) : !batches.data?.length ? (
            <EmptyState icon={MessagesSquare} title="No batches yet" message="Batches the admin gives you appear here." />
          ) : (
            <ul className="space-y-3">
              {batches.data.map((b) => (
                <li key={b.id}>
                  <Link to={`/batches/${b.id}`} className="bg-card hover:border-primary/40 block rounded-[10px] border px-5 py-4 transition-colors">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-medium">{b.name}</p>
                      {b.unreadCount ? (
                        <span className="bg-brand-green/15 rounded-full px-2 py-0.5 text-xs font-semibold text-[#2f7d5d]">{b.unreadCount} new</span>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs">
                      {b.memberCount} students
                      {b.nextClassAt ? `, next class ${dayPhrase(b.nextClassAt)} at ${formatIstTime(b.nextClassAt)}` : ''}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
