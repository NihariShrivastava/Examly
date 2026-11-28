import { Hono } from 'hono';
import { asc, eq, sql } from 'drizzle-orm';
import { batches, studentProfiles } from '../../../db/schema.ts';
import { batchInputSchema } from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const batchRoutes = new Hono<AppEnv>();

batchRoutes.use('*', authenticate);

batchRoutes.get('/', async (c) => {
  const db = c.get('db');
  const rows = await db
    .select({
      id: batches.id,
      name: batches.name,
      description: batches.description,
      startDate: batches.startDate,
      endDate: batches.endDate,
      isActive: batches.isActive,
      createdAt: batches.createdAt,
      studentCount: sql<number>`(SELECT count(*)::int FROM student_profiles WHERE batch_id = ${batches.id})`,
    })
    .from(batches)
    .orderBy(asc(batches.name));

  return c.json({ batches: rows });
});

batchRoutes.post('/', requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = batchInputSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const id = generateId('bat');

  await db.insert(batches).values({
    id,
    name: parsed.data.name,
    description: parsed.data.description,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate ?? null,
    isActive: parsed.data.isActive,
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'BATCH_CREATED',
    entityType: 'batch',
    entityId: id,
    details: { name: parsed.data.name },
  });

  const [created] = await db.select().from(batches).where(eq(batches.id, id)).limit(1);
  return c.json({ batch: created }, 201);
});

batchRoutes.patch('/:id', requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = batchInputSchema.partial().safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const [existing] = await db.select().from(batches).where(eq(batches.id, id)).limit(1);
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Batch not found.');

  await db
    .update(batches)
    .set({
      name: parsed.data.name ?? existing.name,
      description: parsed.data.description ?? existing.description,
      startDate: parsed.data.startDate ?? existing.startDate,
      endDate: parsed.data.endDate !== undefined ? parsed.data.endDate : existing.endDate,
      isActive: parsed.data.isActive ?? existing.isActive,
    })
    .where(eq(batches.id, id));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'BATCH_UPDATED',
    entityType: 'batch',
    entityId: id,
  });

  const [updated] = await db.select().from(batches).where(eq(batches.id, id)).limit(1);
  return c.json({ batch: updated });
});

batchRoutes.delete('/:id', requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');

  const [existing] = await db.select().from(batches).where(eq(batches.id, id)).limit(1);
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Batch not found.');

  await db.update(studentProfiles).set({ batchId: null }).where(eq(studentProfiles.batchId, id));
  await db.delete(batches).where(eq(batches.id, id));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'BATCH_DELETED',
    entityType: 'batch',
    entityId: id,
    details: { name: existing.name },
  });

  return c.json({ ok: true });
});
