import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { Db } from '../../db/client.js';
import { batches, type Batch } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

export async function findBatch(db: Db, id: string): Promise<Batch> {
  const [row] = await db.select().from(batches).where(eq(batches.id, id));
  if (!row) throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
  return row;
}

// Staff routes: an admin may act on any batch, a teacher only on their own.
export function assertTeachesBatch(request: FastifyRequest, batch: Batch): void {
  if (request.profile.role === 'admin') return;
  if (request.teacher && request.teacher.id === batch.teacherId) return;
  throw new AppError(403, 'FORBIDDEN', 'This batch belongs to another teacher');
}
