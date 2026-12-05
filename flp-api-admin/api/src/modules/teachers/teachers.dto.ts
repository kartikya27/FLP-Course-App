import { z } from 'zod';
import type { Teacher } from '../../db/schema/index.js';

export const teacherSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  headline: z.string(),
  bio: z.string(),
  photoUrl: z.string().nullable(),
  zoomUser: z.string().nullable(),
  status: z.enum(['active', 'inactive']),
  branchId: z.uuid().nullable(),
  hasLogin: z.boolean(),
  createdAt: z.date(),
});

export function toTeacherDto(t: Teacher) {
  return {
    id: t.id,
    fullName: t.fullName,
    email: t.email,
    phone: t.phone,
    headline: t.headline,
    bio: t.bio,
    photoUrl: t.photoUrl,
    zoomUser: t.zoomUser,
    status: t.status,
    branchId: t.branchId,
    hasLogin: Boolean(t.profileId),
    createdAt: t.createdAt,
  };
}

// What students see about a teacher.
export const publicTeacherSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  headline: z.string(),
  photoUrl: z.string().nullable(),
});
