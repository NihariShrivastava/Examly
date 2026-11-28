import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import {
  announcements,
  attendanceRecords,
  auditLogs,
  batches,
  doubts,
  notifications,
  payments,
  results,
  studentProfiles,
  tests,
  timetableSlots,
  users,
} from '../../../db/schema.ts';
import {
  announcementSchema,
  createDoubtSchema,
  feeRecordSchema,
  replyDoubtSchema,
} from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import {
  createNotificationIdempotent,
  generateLazyStudentReminders,
  notifyUsersBatch,
} from '../lib/notifications.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const communityRoutes = new Hono<AppEnv>();

// ---- Parent Read-Only Access (public via secret token) ----
communityRoutes.get('/parent/:token', async (c) => {
  const token = c.req.param('token');
  const db = c.get('db');

  const student = (await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      batchId: studentProfiles.batchId,
      batchName: batches.name,
      targetPercentile: studentProfiles.targetPercentile,
      targetCollege: studentProfiles.targetCollege,
      enrollmentDate: studentProfiles.enrollmentDate,
    })
    .from(users)
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(and(eq(users.parentAccessToken, token), eq(users.role, 'STUDENT'))))[0];

  if (!student) {
    return apiError(c, 404, 'INVALID_PARENT_LINK', 'Parent access link is invalid or expired.');
  }

  const att = await db
    .select()
    .from(attendanceRecords)
    .where(eq(attendanceRecords.studentId, student.id))
    .orderBy(desc(attendanceRecords.date))
    .limit(60);

  const totalClasses = att.length;
  const attended = att.filter((a) => a.status === 'present' || a.status === 'late').length;
  const attendancePct = totalClasses > 0 ? Number(((attended / totalClasses) * 100).toFixed(1)) : 100;

  const studentResults = await db
    .select({
      id: results.id,
      testTitle: tests.title,
      category: tests.category,
      totalScore: results.totalScore,
      maxScore: results.maxScore,
      accuracyPct: results.accuracyPct,
      rank: results.rank,
      percentile: results.percentile,
      computedAt: results.computedAt,
    })
    .from(results)
    .innerJoin(tests, eq(results.testId, tests.id))
    .where(eq(results.studentId, student.id))
    .orderBy(desc(results.computedAt));

  const schedule = student.batchId
    ? await db
        .select()
        .from(timetableSlots)
        .where(eq(timetableSlots.batchId, student.batchId))
        .orderBy(asc(timetableSlots.dayOfWeek), asc(timetableSlots.startTime))
    : [];

  return c.json({
    student,
    attendanceSummary: { totalClasses, attended, percentage: attendancePct, recent: att.slice(0, 15) },
    results: studentResults,
    schedule,
  });
});

// ---- Notifications ----
communityRoutes.get('/notifications', authenticate, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  if (user.role === 'STUDENT') {
    await generateLazyStudentReminders(db, user.id).catch(() => {});
  }

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  const unreadCount = rows.filter((r) => !r.isRead).length;
  return c.json({ notifications: rows, unreadCount });
});

communityRoutes.patch('/notifications/:id/read', authenticate, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));

  return c.json({ ok: true });
});

communityRoutes.post('/notifications/read-all', authenticate, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.userId, user.id));
  return c.json({ ok: true });
});

// ---- Announcements ----
communityRoutes.get('/announcements', authenticate, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  if (user.role === 'ADMIN') {
    const rows = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        targetType: announcements.targetType,
        targetBatchId: announcements.targetBatchId,
        targetStudentId: announcements.targetStudentId,
        createdAt: announcements.createdAt,
        authorName: users.fullName,
      })
      .from(announcements)
      .leftJoin(users, eq(announcements.createdBy, users.id))
      .orderBy(desc(announcements.createdAt))
      .limit(50);
    return c.json({ announcements: rows });
  }

  const cond = user.batchId
    ? or(
        eq(announcements.targetType, 'all'),
        and(eq(announcements.targetType, 'batch'), eq(announcements.targetBatchId, user.batchId)),
        and(eq(announcements.targetType, 'student'), eq(announcements.targetStudentId, user.id)),
      )
    : or(
        eq(announcements.targetType, 'all'),
        and(eq(announcements.targetType, 'student'), eq(announcements.targetStudentId, user.id)),
      );

  const rows = await db
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      targetType: announcements.targetType,
      createdAt: announcements.createdAt,
      authorName: users.fullName,
    })
    .from(announcements)
    .leftJoin(users, eq(announcements.createdBy, users.id))
    .where(cond)
    .orderBy(desc(announcements.createdAt))
    .limit(50);

  return c.json({ announcements: rows });
});

communityRoutes.post('/announcements', authenticate, requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = announcementSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const d = parsed.data;
  const id = generateId('ann');

  await db.insert(announcements).values({
    id,
    title: d.title,
    body: d.body,
    targetType: d.targetType,
    targetBatchId: d.targetType === 'batch' ? d.targetBatchId ?? null : null,
    targetStudentId: d.targetType === 'student' ? d.targetStudentId ?? null : null,
    createdBy: actor.id,
  });

  let targetUserIds: string[] = [];
  if (d.targetType === 'all') {
    const all = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), eq(users.status, 'active')));
    targetUserIds = all.map((u) => u.id);
  } else if (d.targetType === 'batch' && d.targetBatchId) {
    const bat = await db
      .select({ id: users.id })
      .from(users)
      .innerJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .where(and(eq(studentProfiles.batchId, d.targetBatchId), eq(users.status, 'active')));
    targetUserIds = bat.map((u) => u.id);
  } else if (d.targetType === 'student' && d.targetStudentId) {
    targetUserIds = [d.targetStudentId];
  }

  await notifyUsersBatch(db, targetUserIds, {
    type: 'announcement',
    title: d.title,
    body: d.body.slice(0, 140),
    link: '/student/notifications',
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'ANNOUNCEMENT_POSTED',
    entityType: 'announcement',
    entityId: id,
    details: { targetType: d.targetType },
  });

  return c.json({ id }, 201);
});

communityRoutes.delete('/announcements/:id', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  await db.delete(announcements).where(eq(announcements.id, id));
  return c.json({ ok: true });
});

// ---- Doubts ----
communityRoutes.get('/doubts', authenticate, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db
    .select({
      id: doubts.id,
      studentId: doubts.studentId,
      studentName: users.fullName,
      subject: doubts.subject,
      topic: doubts.topic,
      title: doubts.title,
      questionText: doubts.questionText,
      attachmentKey: doubts.attachmentKey,
      status: doubts.status,
      replyText: doubts.replyText,
      repliedAt: doubts.repliedAt,
      createdAt: doubts.createdAt,
    })
    .from(doubts)
    .innerJoin(users, eq(doubts.studentId, users.id))
    .where(user.role === 'STUDENT' ? eq(doubts.studentId, user.id) : undefined)
    .orderBy(desc(doubts.createdAt));

  return c.json({ doubts: rows });
});

communityRoutes.post('/doubts', authenticate, requireRole('STUDENT'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createDoubtSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const user = c.get('user')!;
  const id = generateId('dbt');
  await db.insert(doubts).values({
    id,
    studentId: user.id,
    subject: parsed.data.subject,
    topic: parsed.data.topic,
    title: parsed.data.title,
    questionText: parsed.data.questionText,
    attachmentKey: parsed.data.attachmentKey ?? null,
    status: 'open',
  });

  return c.json({ id }, 201);
});

communityRoutes.post('/doubts/:id/reply', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = replyDoubtSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const existing = (await db.select().from(doubts).where(eq(doubts.id, id)))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Doubt not found.');

  await db
    .update(doubts)
    .set({
      replyText: parsed.data.replyText,
      repliedBy: c.get('user')!.id,
      repliedAt: new Date().toISOString(),
      status: 'answered',
    })
    .where(eq(doubts.id, id));

  await createNotificationIdempotent(db, {
    userId: existing.studentId,
    type: 'doubt_replied',
    title: 'Doubt Answered by Teacher',
    body: `Your doubt "${existing.title}" has a new reply.`,
    link: '/student/doubts',
  });

  return c.json({ ok: true });
});

// ---- Fees (Admin Only) ----
communityRoutes.get('/fees', authenticate, requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const status = (c.req.query('status') ?? '').trim();

  const rows = await db
    .select({
      id: payments.id,
      studentId: payments.studentId,
      studentName: users.fullName,
      username: users.username,
      title: payments.title,
      amount: payments.amount,
      dueDate: payments.dueDate,
      paidDate: payments.paidDate,
      status: payments.status,
      notes: payments.notes,
      lastReminderAt: payments.lastReminderAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .innerJoin(users, eq(payments.studentId, users.id))
    .where(status ? eq(payments.status, status as 'pending') : undefined)
    .orderBy(desc(payments.dueDate));

  return c.json({ fees: rows });
});

communityRoutes.post('/fees', authenticate, requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = feeRecordSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const id = generateId('fee');
  const d = parsed.data;

  await db.insert(payments).values({
    id,
    studentId: d.studentId,
    title: d.title,
    amount: d.amount,
    dueDate: d.dueDate,
    paidDate: d.paidDate ?? null,
    status: d.status,
    notes: d.notes,
  });

  return c.json({ id }, 201);
});

communityRoutes.patch('/fees/:id', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = feeRecordSchema.partial().safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  await db.update(payments).set(parsed.data).where(eq(payments.id, id));
  return c.json({ ok: true });
});

communityRoutes.post('/fees/:id/remind', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  const fee = (await db.select().from(payments).where(eq(payments.id, id)))[0];
  if (!fee) return apiError(c, 404, 'NOT_FOUND', 'Fee record not found.');

  const nowIso = new Date().toISOString();
  await db.update(payments).set({ lastReminderAt: nowIso }).where(eq(payments.id, id));

  await createNotificationIdempotent(db, {
    userId: fee.studentId,
    type: 'fee_reminder',
    title: 'Fee Payment Reminder',
    body: `Reminder: "${fee.title}" (₹${fee.amount}) is due on ${fee.dueDate}.`,
    link: '/student',
  });

  return c.json({ ok: true });
});

// ---- Audit Logs (Admin Only) ----
communityRoutes.get('/audit-logs', authenticate, requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const limit = Math.min(200, Math.max(10, Number(c.req.query('limit') ?? 60)));
  const rows = await db
    .select({
      id: auditLogs.id,
      actorId: auditLogs.actorId,
      actorName: users.fullName,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      detailsJson: auditLogs.detailsJson,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorId, users.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  return c.json({ logs: rows });
});
