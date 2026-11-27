import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { lessons } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';
import type { FileStorage } from './bunny-storage.js';

export const MAX_PDF_BYTES = 30 * 1024 * 1024;

// Admin: upload the PDF of a PDF lesson. The file goes to the private Bunny Storage zone.
export const adminLessonFilesRoutes: FastifyPluginAsyncZod<{ db: Db; storage?: FileStorage }> = async (
  app,
  { db, storage },
) => {
  // The browser sends the file itself as the request body.
  app.addContentTypeParser('application/pdf', { parseAs: 'buffer', bodyLimit: MAX_PDF_BYTES }, (_req, body, done) =>
    done(null, body),
  );

  app.put(
    '/v1/admin/lessons/:id/pdf',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      bodyLimit: MAX_PDF_BYTES,
      schema: {
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ hasFile: z.boolean(), sizeBytes: z.number().int() }) },
      },
    },
    async (request) => {
      if (!storage) {
        throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'PDF uploads need the Bunny Storage zone set up on the server');
      }
      const file = request.body as unknown;
      if (!Buffer.isBuffer(file) || file.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Choose a PDF file to upload');
      }
      if (file.subarray(0, 5).toString('latin1') !== '%PDF-') {
        throw new AppError(400, 'NOT_A_PDF', 'That file is not a PDF');
      }
      const [lesson] = await db.select().from(lessons).where(eq(lessons.id, request.params.id));
      if (!lesson) throw new AppError(404, 'LESSON_NOT_FOUND', 'This lesson no longer exists');
      if (lesson.type !== 'pdf') throw new AppError(400, 'NOT_A_PDF_LESSON', 'Set the lesson type to PDF first');

      const path = `lessons/${lesson.id}/${randomUUID()}.pdf`;
      await storage.put(path, file, 'application/pdf');
      await db.update(lessons).set({ filePath: path }).where(eq(lessons.id, lesson.id));
      if (lesson.filePath) await storage.remove(lesson.filePath).catch(() => undefined);
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'lesson.pdf_upload',
        entityType: 'lesson',
        entityId: lesson.id,
        details: { sizeBytes: file.length },
      });
      return { hasFile: true, sizeBytes: file.length };
    },
  );
};
