import { Navigate, type RouteObject } from 'react-router'
import { AppLayout } from '@/components/AppLayout'
import { HomeRoute } from '@/components/HomeRoute'
import { AdminOnly, RequireStaff } from '@/components/RequireStaff'
import { AttendancePage } from '@/pages/AttendancePage'
import { BatchDetailPage } from '@/pages/BatchDetailPage'
import { ChapterQuizPage } from '@/pages/ChapterQuizPage'
import { ClassAttendancePage } from '@/pages/ClassAttendancePage'
import { QuizReportPage } from '@/pages/QuizReportPage'
import { QuizReportsPage } from '@/pages/QuizReportsPage'
import { QuizzesPage } from '@/pages/QuizzesPage'
import { BatchesPage } from '@/pages/BatchesPage'
import { BranchesPage } from '@/pages/BranchesPage'
import { CategoriesPage } from '@/pages/CategoriesPage'
import { CourseEditorPage } from '@/pages/CourseEditorPage'
import { CoursesPage } from '@/pages/CoursesPage'
import { DoubtsPage } from '@/pages/DoubtsPage'
import { DoubtThreadPage } from '@/pages/DoubtThreadPage'
import { LiveClassesPage } from '@/pages/LiveClassesPage'
import { LoginPage } from '@/pages/LoginPage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { OrdersPage } from '@/pages/OrdersPage'
import { StudentDetailPage } from '@/pages/StudentDetailPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { StudentsPage } from '@/pages/StudentsPage'
import { TeachersPage } from '@/pages/TeachersPage'
import { TeachingPage } from '@/pages/TeachingPage'

export const appRoutes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireStaff />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomeRoute /> },
          { path: 'teaching', element: <TeachingPage /> },
          { path: 'live-classes', element: <LiveClassesPage /> },
          { path: 'attendance', element: <AttendancePage /> },
          { path: 'attendance/:id', element: <ClassAttendancePage /> },
          { path: 'quizzes', element: <QuizzesPage /> },
          { path: 'quizzes/chapters/:id', element: <ChapterQuizPage /> },
          { path: 'quiz-reports', element: <QuizReportsPage /> },
          { path: 'quiz-reports/:id', element: <QuizReportPage /> },
          { path: 'batches', element: <BatchesPage /> },
          { path: 'batches/:id', element: <BatchDetailPage /> },
          { path: 'settings', element: <SettingsPage /> },
          // Teachers answer doubts in their own courses; the admin sees all.
          { path: 'doubts', element: <DoubtsPage /> },
          { path: 'doubts/:id', element: <DoubtThreadPage /> },
          {
            element: <AdminOnly />,
            children: [
              { path: 'courses', element: <CoursesPage /> },
              { path: 'courses/:id', element: <CourseEditorPage /> },
              { path: 'categories', element: <CategoriesPage /> },
              { path: 'notifications', element: <NotificationsPage /> },
              { path: 'teachers', element: <TeachersPage /> },
              { path: 'branches', element: <BranchesPage /> },
              { path: 'students', element: <StudentsPage /> },
              { path: 'students/:id', element: <StudentDetailPage /> },
              { path: 'orders', element: <OrdersPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]
