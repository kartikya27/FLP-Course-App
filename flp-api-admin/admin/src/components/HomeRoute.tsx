import { Navigate } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'
import { DashboardPage } from '@/pages/DashboardPage'

// Admins start on the dashboard; teachers on their teaching page.
export function HomeRoute() {
  const { status } = useAuth()
  return status === 'teacher' ? <Navigate to="/teaching" replace /> : <DashboardPage />
}
