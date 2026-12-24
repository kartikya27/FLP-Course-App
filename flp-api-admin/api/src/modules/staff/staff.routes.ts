import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { profileDtoSchema, toProfileDto } from '../profiles/profile.dto.js';
import { teacherSchema, toTeacherDto } from '../teachers/teachers.dto.js';
import type { ZoomApi } from '../zoom/zoom-api.js';

// The admin panel asks who is logged in: an admin (everything) or a teacher (their own batches).
export const staffRoutes: FastifyPluginAsyncZod<{ zoomApi?: ZoomApi }> = async (app, { zoomApi }) => {
  app.get(
    '/v1/staff/me',
    {
      onRequest: [app.authenticate, app.requireStaff],
      schema: {
        response: {
          200: z.object({
            role: z.enum(['admin', 'teacher']),
            profile: profileDtoSchema,
            teacher: teacherSchema.nullable(),
            // Zoom meetings can be created automatically.
            zoomConnected: z.boolean(),
          }),
        },
      },
    },
    async (request) => ({
      role: request.profile.role === 'admin' ? ('admin' as const) : ('teacher' as const),
      profile: toProfileDto(request.profile),
      teacher: request.teacher ? toTeacherDto(request.teacher) : null,
      zoomConnected: Boolean(zoomApi),
    }),
  );
};
