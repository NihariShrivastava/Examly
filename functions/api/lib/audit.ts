import { auditLogs } from '../../../db/schema.ts';
import type { AppDB } from '../types.ts';
import { generateId } from './crypto.ts';

export async function writeAuditLog(
  db: AppDB,
  input: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  },
) {
  try {
    await db.insert(auditLogs).values({
      id: generateId('aud'),
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      detailsJson: JSON.stringify(input.details ?? {}),
    });
  } catch (err) {
    // Non-fatal audit logging
    console.error('Audit log insert failed:', err);
  }
}
