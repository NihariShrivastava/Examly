import { Hono } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import { batches, studentProfiles, timetableSlots, users } from '../../../db/schema.ts';
import { timetableSlotSchema } from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { notifyUsersBatch } from '../lib/notifications.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const timetableRoutes = new Hono<AppEnv>();

timetableRoutes.use('*', authenticate);

timetableRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const batchIdParam = c.req.query('batchId');

  const targetBatchId = user.role === 'STUDENT' ? user.batchId : batchIdParam;

  const rows = await db
    .select({
      id: timetableSlots.id,
      batchId: timetableSlots.batchId,
      batchName: batches.name,
      subject: timetableSlots.subject,
      topic: timetableSlots.topic,
      teacherName: timetableSlots.teacherName,
      roomOrLink: timetableSlots.roomOrLink,
      dayOfWeek: timetableSlots.dayOfWeek,
      specificDate: timetableSlots.specificDate,
      startTime: timetableSlots.startTime,
      endTime: timetableSlots.endTime,
      color: timetableSlots.color,
      isCancelled: timetableSlots.isCancelled,
      isRecurring: timetableSlots.isRecurring,
    })
    .from(timetableSlots)
    .leftJoin(batches, eq(timetableSlots.batchId, batches.id))
    .where(targetBatchId ? eq(timetableSlots.batchId, targetBatchId) : undefined)
    .orderBy(asc(timetableSlots.dayOfWeek), asc(timetableSlots.startTime));

  return c.json({ slots: rows });
});

timetableRoutes.post('/', requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = timetableSlotSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const id = generateId('tts');
  const d = parsed.data;

  await db.insert(timetableSlots).values({
    id,
    batchId: d.batchId,
    subject: d.subject,
    topic: d.topic,
    teacherName: d.teacherName,
    roomOrLink: d.roomOrLink,
    dayOfWeek: d.dayOfWeek,
    specificDate: d.specificDate ?? null,
    startTime: d.startTime,
    endTime: d.endTime,
    color: d.color,
    isCancelled: d.isCancelled,
    isRecurring: d.isRecurring,
  });

  const batchStudents = await db
    .select({ userId: studentProfiles.userId })
    .from(studentProfiles)
    .innerJoin(users, eq(studentProfiles.userId, users.id))
    .where(and(eq(studentProfiles.batchId, d.batchId), eq(users.status, 'active')));

  await notifyUsersBatch(
    db,
    batchStudents.map((s) => s.userId),
    {
      type: 'timetable_changed',
      title: 'Timetable Updated',
      body: `New ${d.subject} class scheduled (${d.startTime} - ${d.endTime})${d.topic ? `: ${d.topic}` : ''}.`,
      link: '/student',
    },
  );

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'TIMETABLE_SLOT_CREATED',
    entityType: 'timetable_slot',
    entityId: id,
    details: { batchId: d.batchId, subject: d.subject },
  });

  return c.json({ id }, 201);
});

timetableRoutes.patch('/:id', requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = timetableSlotSchema.partial().safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const [existing] = await db.select().from(timetableSlots).where(eq(timetableSlots.id, id)).limit(1);
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Timetable slot not found.');

  await db.update(timetableSlots).set(parsed.data).where(eq(timetableSlots.id, id));

  const batchId = parsed.data.batchId ?? existing.batchId;
  const batchStudents = await db
    .select({ userId: studentProfiles.userId })
    .from(studentProfiles)
    .where(eq(studentProfiles.batchId, batchId));

  await notifyUsersBatch(
    db,
    batchStudents.map((s) => s.userId),
    {
      type: 'timetable_changed',
      title: parsed.data.isCancelled ? 'Class Cancelled' : 'Class Schedule Updated',
      body: `${parsed.data.subject ?? existing.subject} (${parsed.data.startTime ?? existing.startTime}) has been updated.`,
      link: '/student',
    },
  );

  return c.json({ ok: true });
});

timetableRoutes.delete('/:id', requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  await db.delete(timetableSlots).where(eq(timetableSlots.id, id));
  return c.json({ ok: true });
});
