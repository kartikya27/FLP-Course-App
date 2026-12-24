import { Navigate, Outlet } from 'react-router'
import { useAuth } from '@/auth/AuthProvider'

// Admins and teachers get past the login page.
export function RequireStaff() {
  const { status } = useAuth()

  if (status === 'loading') {
    return <p className="text-muted-foreground p-8 text-sm">Loading…</p>
  }
  if (status !== 'admin' && status !== 'teacher') return <Navigate to="/login" replace />
  return <Outlet />
}

// Pages only an admin uses; a teacher lands on their own teaching page instead.
export function AdminOnly() {
  const { status } = useAuth()
  return status === 'admin' ? <Outlet /> : <Navigate to="/teaching" replace />
}
