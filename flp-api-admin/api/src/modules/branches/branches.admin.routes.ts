import { asc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { branches } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';

const id = z.object({ id: z.uuid() });
const fields = {
  name: z.string().trim().min(2, 'Enter a branch name').max(80),
  address: z.string().trim().max(300),
};

const branchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string(),
  studentCount: z.number().int(),
  teacherCount: z.number().int(),
  batchCount: z.number().int(),
  createdAt: z.date(),
});

// Who belongs to each branch. Subqueries name the outer table: drizzle leaves single-table columns unqualified.
const counts = {
  studentCount: sql<number>`(select count(*)::int from profiles p where p.branch_id = "branches"."id" and p.role = 'student')`,
  teacherCount: sql<number>`(select count(*)::int from teachers t where t.branch_id = "branches"."id")`,
  batchCount: sql<number>`(select count(*)::int from batches b where b.branch_id = "branches"."id" and b.status <> 'archived')`,
};

// A branch id sent with a student, teacher or batch must exist (null clears it).
export async function assertBranch(db: Db, branchId: string | null | undefined) {
  if (!branchId) return;
  const [row] = await db.select({ id: branches.id }).from(branches).where(eq(branches.id, branchId));
  if (!row) throw new AppError(400, 'VALIDATION_ERROR', 'That branch does not exist');
}

async function assertNameFree(db: Db, name: string, exceptId?: string) {
  const [row] = await db.select({ id: branches.id }).from(branches).where(eq(sql`lower(${branches.name})`, name.toLowerCase()));
  if (row && row.id !== exceptId) throw new AppError(409, 'BRANCH_EXISTS', 'A branch with this name already exists');
}

export const branchesAdminRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };
  const load = async (branchId: string) => {
    const [row] = await db.select({ branch: branches, ...counts }).from(branches).where(eq(branches.id, branchId));
    if (!row) throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found');
    return { ...row.branch, studentCount: row.studentCount, teacherCount: row.teacherCount, batchCount: row.batchCount };
  };

  app.get('/v1/admin/branches', { ...admin, schema: { response: { 200: z.array(branchSchema) } } }, async () => {
    const rows = await db.select({ branch: branches, ...counts }).from(branches).orderBy(asc(branches.name));
    return rows.map((r) => ({ ...r.branch, studentCount: r.studentCount, teacherCount: r.teacherCount, batchCount: r.batchCount }));
  });

  app.post(
    '/v1/admin/branches',
    { ...admin, schema: { body: z.object({ name: fields.name, address: fields.address.default('') }), response: { 201: branchSchema } } },
    async (request, reply) => {
      await assertNameFree(db, request.body.name);
      const [created] = await db.insert(branches).values(request.body).returning();
      await recordAudit(db, { adminId: request.profile.id, action: 'branch.create', entityType: 'branch', entityId: created!.id, details: request.body });
      return reply.status(201).send(await load(created!.id));
    },
  );

  app.patch(
    '/v1/admin/branches/:id',
    { ...admin, schema: { params: id, body: z.object(fields).partial(), response: { 200: branchSchema } } },
    async (request) => {
      const current = await load(request.params.id);
      if (request.body.name) await assertNameFree(db, request.body.name, current.id);
      await db.update(branches).set({ ...request.body, updatedAt: sql`now()` }).where(eq(branches.id, current.id));
      await recordAudit(db, { adminId: request.profile.id, action: 'branch.update', entityType: 'branch', entityId: current.id, details: request.body });
      return load(current.id);
    },
  );

  // Its students, teachers and batches stay; they just have no branch until given another.
  app.delete(
    '/v1/admin/branches/:id',
    { ...admin, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const current = await load(request.params.id);
      await db.delete(branches).where(eq(branches.id, current.id));
      await recordAudit(db, { adminId: request.profile.id, action: 'branch.delete', entityType: 'branch', entityId: current.id, details: { name: current.name } });
      return { ok: true as const };
    },
  );
};
