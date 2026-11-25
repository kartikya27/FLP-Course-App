import type { SelectHTMLAttributes } from 'react'
import { useTeachers } from '@/api/hooks'
import { NativeSelect } from '@/components/Field'

// Teachers are picked from the list the admin keeps, never typed.
export function TeacherSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const teachers = useTeachers(true)
  return (
    <NativeSelect {...props}>
      <option value="">{teachers.isPending ? 'Loading teachers…' : 'Choose a teacher'}</option>
      {(teachers.data ?? []).map((t) => (
        <option key={t.id} value={t.id}>
          {t.fullName}
          {t.headline ? ` (${t.headline.split('·')[0]!.trim()})` : ''}
        </option>
      ))}
    </NativeSelect>
  )
}
