import { Hono } from 'hono';
import { and, desc, eq, ilike, isNull, or } from 'drizzle-orm';
import { batches, studentProfiles, studyMaterials, users } from '../../../db/schema.ts';
import { createMaterialSchema } from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { notifyUsersBatch } from '../lib/notifications.ts';
import { deleteStorageObject } from '../lib/storage.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const materialRoutes = new Hono<AppEnv>();

materialRoutes.use('*', authenticate);

materialRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const subject = (c.req.query('subject') ?? '').trim();
  const search = (c.req.query('search') ?? '').trim();
  const batchId = (c.req.query('batchId') ?? '').trim();

  const conds = [];
  if (subject) conds.push(eq(studyMaterials.subject, subject));
  if (search) {
    const q = `%${search}%`;
    conds.push(
      or(
        ilike(studyMaterials.title, q),
        ilike(studyMaterials.topic, q),
        ilike(studyMaterials.description, q),
      )!,
    );
  }

  if (user.role === 'STUDENT') {
    if (user.batchId) {
      conds.push(or(isNull(studyMaterials.batchId), eq(studyMaterials.batchId, user.batchId))!);
    } else {
      conds.push(isNull(studyMaterials.batchId));
    }
  } else if (batchId) {
    conds.push(eq(studyMaterials.batchId, batchId));
  }

  const rows = await db
    .select({
      id: studyMaterials.id,
      title: studyMaterials.title,
      description: studyMaterials.description,
      subject: studyMaterials.subject,
      topic: studyMaterials.topic,
      fileType: studyMaterials.fileType,
      r2Key: studyMaterials.r2Key,
      externalUrl: studyMaterials.externalUrl,
      fileSize: studyMaterials.fileSize,
      batchId: studyMaterials.batchId,
      batchName: batches.name,
      createdAt: studyMaterials.createdAt,
    })
    .from(studyMaterials)
    .leftJoin(batches, eq(studyMaterials.batchId, batches.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(studyMaterials.createdAt));

  return c.json({ materials: rows });
});

materialRoutes.post('/', requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createMaterialSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const d = parsed.data;
  const id = generateId('mat');

  await db.insert(studyMaterials).values({
    id,
    title: d.title,
    description: d.description,
    subject: d.subject,
    topic: d.topic,
    fileType: d.fileType,
    r2Key: d.r2Key ?? null,
    externalUrl: d.externalUrl || null,
    fileSize: d.fileSize,
    batchId: d.batchId || null,
    uploadedBy: actor.id,
  });

  // Notify students in batch (or all active students)
  const targetStudents = d.batchId
    ? await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(studentProfiles, eq(users.id, studentProfiles.userId))
        .where(and(eq(studentProfiles.batchId, d.batchId), eq(users.status, 'active')))
    : await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'STUDENT'), eq(users.status, 'active')));

  await notifyUsersBatch(
    db,
    targetStudents.map((s) => s.id),
    {
      type: 'material_uploaded',
      title: `New ${d.subject} Study Material`,
      body: `"${d.title}" (${d.topic}) has been uploaded.`,
      link: '/student/materials',
    },
  );

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'MATERIAL_CREATED',
    entityType: 'study_material',
    entityId: id,
    details: { title: d.title, subject: d.subject },
  });

  return c.json({ id }, 201);
});

materialRoutes.delete('/:id', requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  const [existing] = await db.select().from(studyMaterials).where(eq(studyMaterials.id, id)).limit(1);
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Material not found.');

  if (existing.r2Key) {
    await deleteStorageObject(c.env, existing.r2Key).catch(() => {});
  }
  await db.delete(studyMaterials).where(eq(studyMaterials.id, id));
  return c.json({ ok: true });
});
