import { CalendarClock, IndianRupee, MessageCircleQuestion, ShoppingBag, UserCheck, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useDashboard } from '@/api/hooks'
import { PageHeader } from '@/components/PageHeader'
import { ErrorState, LoadingRows } from '@/components/States'
import { StatusBadge } from '@/components/StatusBadge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatAmount, formatIstDateTime, formatPrice } from '@/lib/format'

function Kpi({ label, value, note, icon }: { label: string; value: string; note?: ReactNode; icon: ReactNode }) {
  return (
    <Card className="gap-2 py-5">
      <CardContent className="space-y-1">
        <div className="text-muted-foreground flex items-center justify-between text-sm">
          {label}
          {icon}
        </div>
        <p className="text-2xl font-semibold tracking-tight">{value}</p>
        {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
      </CardContent>
    </Card>
  )
}

export function DashboardPage() {
  const dashboard = useDashboard()

  return (
    <>
      <PageHeader title="Dashboard" description="Sales, students and what's coming up. Times are in IST." />
      {dashboard.isPending ? (
        <LoadingRows rows={6} />
      ) : dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => dashboard.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Kpi
              label="Revenue today"
              value={formatAmount(dashboard.data.revenue.todayPaise)}
              note={`${dashboard.data.paidOrders.today} paid orders today`}
              icon={<IndianRupee className="size-4" />}
            />
            <Kpi
              label="Revenue this week"
              value={formatAmount(dashboard.data.revenue.weekPaise)}
              note={`${dashboard.data.paidOrders.week} paid orders this week`}
              icon={<ShoppingBag className="size-4" />}
            />
            <Kpi
              label="Revenue this month"
              value={formatAmount(dashboard.data.revenue.monthPaise)}
              note={`${dashboard.data.paidOrders.month} paid orders this month`}
              icon={<ShoppingBag className="size-4" />}
            />
            <Kpi
              label="Students"
              value={String(dashboard.data.students.total)}
              note={`+${dashboard.data.students.newThisWeek} this week`}
              icon={<Users className="size-4" />}
            />
            <Kpi
              label="Active course access"
              value={String(dashboard.data.activeEnrollments)}
              note="Courses and classes students can open now"
              icon={<UserCheck className="size-4" />}
            />
            <Kpi
              label="Open doubts"
              value={String(dashboard.data.openDoubts)}
              note={<Link to="/doubts" className="text-primary font-medium">Answer doubts</Link>}
              icon={<MessageCircleQuestion className="size-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="size-4" /> Next live classes
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {dashboard.data.upcomingLiveClasses.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No classes scheduled.</p>
                ) : (
                  dashboard.data.upcomingLiveClasses.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.title}</p>
                        <p className="text-muted-foreground text-xs">
                          {formatIstDateTime(c.startsAt)} · {c.courseTitle ?? 'Standalone'}
                        </p>
                      </div>
                      <StatusBadge value={c.status} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShoppingBag className="size-4" /> Recent orders
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {dashboard.data.recentOrders.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No orders yet.</p>
                ) : (
                  dashboard.data.recentOrders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{o.itemTitle}</p>
                        <p className="text-muted-foreground text-xs">
                          {o.student.fullName ?? 'Student'} · {formatIstDateTime(o.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{formatPrice(o.amountPaise)}</span>
                        <StatusBadge value={o.status} />
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
