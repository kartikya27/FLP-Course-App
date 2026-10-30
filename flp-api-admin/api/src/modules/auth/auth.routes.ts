import { eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { profiles } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { profileDtoSchema, toProfileDto } from '../profiles/profile.dto.js';
import { ensureProfile } from '../profiles/profiles.repo.js';
import { DEMO_TOKEN_TTL_SECONDS, type DemoAuth, type ProvisionAuthUser } from './demo-auth.js';

export interface DemoLogin {
  auth: DemoAuth;
  provisionAuthUser: ProvisionAuthUser;
}

export const authRoutes: FastifyPluginAsyncZod<{ db: Db; demo?: DemoLogin }> = async (
  app,
  { db, demo },
) => {
  app.get(
    '/v1/auth/options',
    { schema: { response: { 200: z.object({ demoOtp: z.boolean() }) } } },
    async () => ({ demoOtp: Boolean(demo) }),
  );

  app.post(
    '/v1/auth/demo-otp',
    {
      schema: {
        body: z.object({ phone: z.string().max(20), code: z.string().max(10) }),
        response: {
          200: z.object({
            accessToken: z.string(),
            tokenType: z.literal('bearer'),
            expiresIn: z.number(),
            profile: profileDtoSchema,
          }),
        },
      },
    },
    async (request) => {
      if (!demo) throw new AppError(404, 'NOT_FOUND', 'Route not found');

      const phone = normalizeIndianPhone(request.body.phone);
      if (!phone) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
      }
      if (!demo.auth.codeMatches(request.body.code)) {
        throw new AppError(401, 'INVALID_OTP', 'Wrong code. Please try again.');
      }

      const [existing] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.phone, phone));
      const id = existing?.id ?? (await demo.provisionAuthUser(phone));
      const profile = await ensureProfile(db, { id, phone, email: null });

      return {
        accessToken: await demo.auth.issueToken({ id, phone }),
        tokenType: 'bearer' as const,
        expiresIn: DEMO_TOKEN_TTL_SECONDS,
        profile: toProfileDto(profile),
      };
    },
  );
};
