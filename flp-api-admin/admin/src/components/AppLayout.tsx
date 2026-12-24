import {
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MessageCircleQuestion,
  MessagesSquare,
  Radio,
  Receipt,
  Settings,
  Sparkles,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { useQuizReports, useStaffBatches } from '@/api/hooks'
import { useAuth } from '@/auth/AuthProvider'
import { Logo } from '@/components/Logo'
import { Toaster } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  badge?: number
}

function NavGroup({ title, items }: { title: string; items: NavItem[] }) {
  return (
    <div className="mt-6 first:mt-0">
      <p className="mb-1.5 px-3 text-[11.5px] font-medium text-white/40">{title}</p>
      <div className="flex flex-col gap-0.5">
        {items.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'relative flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] font-medium transition-colors',
                'focus-visible:ring-sidebar-ring outline-none focus-visible:ring-2',
                isActive
                  ? 'bg-sidebar-accent text-white before:bg-brand-green before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[3px] before:rounded-full'
                  : 'text-sidebar-foreground hover:bg-white/5 hover:text-white',
              )
            }
          >
            <Icon className="size-4 shrink-0 opacity-90" />
            <span className="flex-1">{label}</span>
            {badge ? (
              <span className="bg-brand-green text-sidebar-primary-foreground rounded-full px-1.5 text-[11px] leading-[18px] font-semibold">
                {badge}
              </span>
            ) : null}
          </NavLink>
        ))}
      </div>
    </div>
  )
}

export function AppLayout() {
  const { status, profile, signOut } = useAuth()
  const isAdmin = status === 'admin'
  const batches = useStaffBatches()
  const unread = (batches.data ?? []).reduce((n, b) => n + (b.unreadCount ?? 0), 0)
  // Chapter quiz reports waiting for the teacher.
  const quizCounts = useQuizReports('todo').data?.counts
  const quizTodo = quizCounts ? quizCounts.needsReview + quizCounts.unreviewed : 0

  const groups: Array<{ title: string; items: NavItem[] }> = isAdmin
    ? [
        {
          title: 'Run the day',
          items: [
            { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
            { to: '/live-classes', label: 'Live classes', icon: Radio },
            { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
            { to: '/batches', label: 'Batches', icon: MessagesSquare, badge: unread },
            { to: '/doubts', label: 'Doubts', icon: MessageCircleQuestion },
            { to: '/quiz-reports', label: 'Quiz reports', icon: FileCheck2, badge: quizTodo },
            { to: '/notifications', label: 'Notifications', icon: Bell },
          ],
        },
        {
          title: 'Catalogue',
          items: [
            { to: '/courses', label: 'Courses', icon: BookOpen },
            { to: '/categories', label: 'Categories', icon: Tags },
            { to: '/quizzes', label: 'Chapter quizzes', icon: Sparkles },
            { to: '/teachers', label: 'Teachers', icon: GraduationCap },
          ],
        },
        {
          title: 'Students and sales',
          items: [
            { to: '/students', label: 'Students', icon: Users },
            { to: '/branches', label: 'Branches', icon: Building2 },
            { to: '/orders', label: 'Orders', icon: Receipt },
          ],
        },
        { title: 'Account', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
      ]
    : [
        {
          title: 'Teaching',
          items: [
            { to: '/teaching', label: 'Today', icon: CalendarClock },
            { to: '/batches', label: 'My batches', icon: MessagesSquare, badge: unread },
            { to: '/live-classes', label: 'My classes', icon: Radio },
            { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
            { to: '/doubts', label: 'Doubts', icon: MessageCircleQuestion },
            { to: '/quiz-reports', label: 'Quiz reports', icon: FileCheck2, badge: quizTodo },
            { to: '/quizzes', label: 'Chapter quizzes', icon: Sparkles },
          ],
        },
        { title: 'Account', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
      ]

  return (
    <div className="flex min-h-screen">
      <aside className="bg-sidebar text-sidebar-foreground sticky top-0 flex h-screen w-64 shrink-0 flex-col px-4 py-5">
        <div className="shrink-0 rounded-lg bg-white px-4 py-3 shadow-[0_1px_0_rgb(0_0_0/0.25)]">
          <Logo className="h-9" />
        </div>
        <p className="mt-3 mb-6 shrink-0 px-1 text-[12px] text-white/45">{isAdmin ? 'Course admin' : 'Teacher workspace'}</p>
        {/* The menu scrolls on short screens so the account block below stays inside the sidebar. */}
        <nav className="-mr-2 flex min-h-0 flex-1 flex-col overflow-y-auto pr-2 [scrollbar-color:rgb(255_255_255/0.2)_transparent] [scrollbar-width:thin]">
          {groups.map((g) => (
            <NavGroup key={g.title} title={g.title} items={g.items} />
          ))}
        </nav>
        <div className="border-sidebar-border mt-4 shrink-0 border-t pt-4">
          <div className="mb-3 flex items-center gap-3 px-1">
            <div className="bg-brand-blue flex size-9 items-center justify-center rounded-full text-[13px] font-semibold text-white">
              {(profile?.fullName ?? 'A').slice(0, 1)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-medium text-white">{profile?.fullName ?? 'Admin'}</p>
              <p className="truncate text-[12px] text-white/45">{isAdmin ? 'Admin' : 'Teacher'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-sidebar-foreground flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium hover:bg-white/5 hover:text-white"
          >
            <LogOut className="size-4" />
            Log out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-10 py-9">
        <div className="mx-auto max-w-[1180px]">
          <Outlet />
        </div>
      </main>
      <Toaster richColors position="top-right" />
    </div>
  )
}
