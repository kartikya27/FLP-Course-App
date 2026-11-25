import type { Db } from '../../db/client.js';
import { adminAuditLog } from '../../db/schema/index.js';

export async function recordAudit(
  db: Db,
  entry: { adminId: string; action: string; entityType: string; entityId?: string | null; details?: unknown },
): Promise<void> {
  await db.insert(adminAuditLog).values({
    adminId: entry.adminId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    details: entry.details ?? null,
  });
}
