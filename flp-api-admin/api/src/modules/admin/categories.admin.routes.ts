import { asc, count, eq, max } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { categories, courses } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { slugify, slugPattern } from '../../lib/slug.js';
import { recordAudit } from './audit.js';

const id = z.object({ id: z.uuid() });

const fields = {
  name: z.string().trim().min(2, 'Name must be 2–60 characters').max(60, 'Name must be 2–60 characters'),
  slug: z.string().trim().max(60).regex(slugPattern, 'Use lowercase letters, numbers and dashes'),
  sortOrder: z.number().int().min(0).max(10_000),
};

const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  sortOrder: z.number().int(),
  courseCount: z.number().int(),
});

async function assertSlugFree(db: Db, slug: string, exceptId?: string) {
  const [row] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug));
  if (row && row.id !== exceptId) throw new AppError(409, 'SLUG_TAKEN', 'Another category already uses that slug');
}

// Course categories (the topics students browse by). Admins only; students read /v1/categories.
export const adminCategoriesRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  const list = async () => {
    const rows = await db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        sortOrder: categories.sortOrder,
        courseCount: count(courses.id),
      })
      .from(categories)
      .leftJoin(courses, eq(courses.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    return rows.map((r) => ({ ...r, courseCount: Number(r.courseCount) }));
  };
  const one = async (categoryId: string) => {
    const row = (await list()).find((c) => c.id === categoryId);
    if (!row) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
    return row;
  };

  app.get('/v1/admin/categories', { ...admin, schema: { response: { 200: z.array(categorySchema) } } }, list);

  app.post(
    '/v1/admin/categories',
    {
      ...admin,
      schema: {
        body: z.object({ name: fields.name, slug: fields.slug.optional(), sortOrder: fields.sortOrder.optional() }),
        response: { 201: categorySchema },
      },
    },
    async (req, reply) => {
      const slug = req.body.slug || slugify(req.body.name);
      await assertSlugFree(db, slug);
      // New categories go to the end unless a position is given.
      const [last] = await db.select({ value: max(categories.sortOrder) }).from(categories);
      const [row] = await db
        .insert(categories)
        .values({ name: req.body.name, slug, sortOrder: req.body.sortOrder ?? (last?.value ?? -1) + 1 })
        .returning({ id: categories.id });
      await recordAudit(db, { adminId: req.profile.id, action: 'category.create', entityType: 'category', entityId: row!.id });
      return reply.code(201).send(await one(row!.id));
    },
  );

  app.patch(
    '/v1/admin/categories/:id',
    {
      ...admin,
      schema: { params: id, body: z.object(fields).partial(), response: { 200: categorySchema } },
    },
    async (req) => {
      await one(req.params.id);
      if (req.body.slug) await assertSlugFree(db, req.body.slug, req.params.id);
      if (Object.keys(req.body).length) {
        await db.update(categories).set(req.body).where(eq(categories.id, req.params.id));
      }
      await recordAudit(db, {
        adminId: req.profile.id,
        action: 'category.update',
        entityType: 'category',
        entityId: req.params.id,
        details: req.body,
      });
      return one(req.params.id);
    },
  );

  // Courses in a deleted category stay, with no category (the foreign key sets it to null).
  app.delete(
    '/v1/admin/categories/:id',
    { ...admin, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const existing = await one(req.params.id);
      await db.delete(categories).where(eq(categories.id, req.params.id));
      await recordAudit(db, {
        adminId: req.profile.id,
        action: 'category.delete',
        entityType: 'category',
        entityId: req.params.id,
        details: { name: existing.name, courseCount: existing.courseCount },
      });
      return { ok: true as const };
    },
  );
};
