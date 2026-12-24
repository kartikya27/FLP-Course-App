import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import type { BunnyStream } from '../bunny/bunny-stream.js';

// Lesson videos go from the admin's browser straight to Bunny Stream. The API only creates the
// empty video and signs the upload, so large files never pass through this server.
export const adminVideoUploadRoutes: FastifyPluginAsyncZod<{ bunny?: BunnyStream }> = async (app, { bunny }) => {
  app.post(
    '/v1/admin/videos/uploads',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        body: z.object({ title: z.string().trim().min(1).max(200) }),
        response: {
          201: z.object({
            videoId: z.string(),
            libraryId: z.string(),
            expiresAt: z.number().int(),
            signature: z.string(),
            endpoint: z.string(),
          }),
        },
      },
    },
    async (req, reply) => {
      if (!bunny) {
        throw new AppError(503, 'BUNNY_NOT_CONFIGURED', 'Video uploads need the Bunny Stream keys set on the server');
      }
      let upload;
      try {
        upload = await bunny.createUpload(req.body.title);
      } catch (err) {
        req.log.error({ err }, 'bunny: could not create the upload');
        throw new AppError(502, 'BUNNY_UNAVAILABLE', 'Bunny Stream could not start the upload. Please try again.');
      }
      return reply.code(201).send(upload);
    },
  );
};
