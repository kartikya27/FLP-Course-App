import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { batches, courses, teachers, type Profile } from '../../db/schema/index.js';

// The courses a teacher teaches: as the course's teacher, or as teacher of a batch on it.
export const taughtCourseIds = (profileId: string) => sql`(
  select c.id from ${courses} c join ${teachers} t on t.id = c.teacher_id
    where t.profile_id = ${profileId} and t.status = 'active'
  union
  select b.course_id from ${batches} b join ${teachers} t on t.id = b.teacher_id
    where t.profile_id = ${profileId} and t.status = 'active' and b.course_id is not null
)`;

export async function teachesCourse(db: Db, profile: Profile, courseId: string): Promise<boolean> {
  if (profile.role !== 'teacher') return false;
  const [row] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.id, courseId), sql`${courses.id} in ${taughtCourseIds(profile.id)}`));
  return Boolean(row);
}
