import { z } from 'zod';

export const courseCardSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  thumbnailUrl: z.string().nullable(),
  instructorName: z.string(),
  pricePaise: z.number().int(),
  validityDays: z.number().int().nullable(),
  category: z.object({ name: z.string(), slug: z.string() }).nullable(),
  lessonCount: z.number().int(),
  totalDurationSeconds: z.number().int(),
  isEnrolled: z.boolean(),
});
export type CourseCard = z.infer<typeof courseCardSchema>;

export const progressSchema = z.object({ completedLessons: z.number().int(), totalLessons: z.number().int() });

export const courseDetailSchema = courseCardSchema.extend({
  description: z.string(),
  // The course's teacher, when one is assigned (instructorName is the display name either way).
  teacher: z
    .object({ name: z.string(), headline: z.string(), bio: z.string(), photoUrl: z.string().nullable() })
    .nullable(),
  expiresAt: z.date().nullable(),
  progress: progressSchema.nullable(),
  sections: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      // The chapter quiz, for students of the course; null when the chapter has none.
      quiz: z
        .object({
          // Questions asked per attempt.
          questions: z.number().int(),
          // Every lesson of the chapter is completed.
          unlocked: z.boolean(),
          attemptsUsed: z.number().int(),
          attemptsLeft: z.number().int(),
          last: z
            .object({
              id: z.uuid(),
              status: z.enum(['open', 'grading', 'graded', 'needs_review']),
              correct: z.number().int().nullable(),
              partly: z.number().int().nullable(),
              total: z.number().int(),
            })
            .nullable(),
        })
        .nullable(),
      lessons: z.array(
        z.object({
          id: z.uuid(),
          title: z.string(),
          type: z.enum(['video', 'pdf', 'text']),
          durationSeconds: z.number().int().nullable(),
          isFreePreview: z.boolean(),
          isLocked: z.boolean(),
          // Why a lesson is locked: the course isn't bought, or an earlier lesson isn't finished.
          lockReason: z.enum(['buy', 'finish_previous']).nullable(),
          isCompleted: z.boolean(),
        }),
      ),
    }),
  ),
  liveClasses: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      startsAt: z.date(),
      durationMinutes: z.number().int(),
      status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
    }),
  ),
});
