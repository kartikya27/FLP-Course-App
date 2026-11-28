import type { Profile } from '../../db/schema/index.js';

// Public Q&A shows students as "First L." and staff (admin, teachers) by name with a badge
// (spec FR-D3).
export function publicAuthor(profile: Pick<Profile, 'fullName' | 'role'>) {
  if (profile.role === 'admin') return { displayName: profile.fullName ?? 'FLP team', isStaff: true };
  if (profile.role === 'teacher') return { displayName: profile.fullName ?? 'Your teacher', isStaff: true };
  const parts = (profile.fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { displayName: 'Student', isStaff: false };
  if (parts.length === 1) return { displayName: parts[0]!, isStaff: false };
  return { displayName: `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`, isStaff: false };
}
