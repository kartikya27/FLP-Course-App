import { useQuery } from '@tanstack/react-query';
import { useSession } from '../state/session';
import { apiFetch } from './api';

export interface CourseCard {
  id: string;
  title: string;
  slug: string;
  shortDescription: string | null;
  thumbnailUrl: string | null;
  instructorName: string | null;
}

export interface MyCourse extends CourseCard {
  expiresAt: string | null;
}

export interface TeachingCourse extends CourseCard {
  status: 'draft' | 'published' | 'archived';
  studentsCount: number;
}

function useCourseList<T extends CourseCard>(path: string) {
  // Part of the key, so the next person to log in on this phone never sees these courses.
  const userId = useSession(s => s.profile?.id);

  return useQuery({
    queryKey: [path, userId],
    queryFn: async () => (await apiFetch<{ items: T[] }>(path)).items,
    enabled: Boolean(userId),
  });
}

export const useMyCourses = () => useCourseList<MyCourse>('/v1/my/courses');
export const useTeachingCourses = () => useCourseList<TeachingCourse>('/v1/teaching/courses');
