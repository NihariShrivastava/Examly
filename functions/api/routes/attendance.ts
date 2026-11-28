import { Hono } from 'hono';
import { and, asc, eq, like } from 'drizzle-orm';
import { attendanceRecords, studentProfiles, users } from '../../../db/schema.ts';
import { markAttendanceSchema } from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { createNotificationIdempotent } from '../lib/notifications.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const attendanceRoutes = new Hono<AppEnv>();

attendanceRoutes.use('*', authenticate);

// Student calendar / summary OR Admin sheet fetch
attendanceRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const month = (c.req.query('month') ?? '').trim(); // YYYY-MM
  const date = (c.req.query('date') ?? '').trim(); // YYYY-MM-DD
  const batchId = (c.req.query('batchId') ?? '').trim();
  const subject = (c.req.query('subject') ?? '').trim();
  const studentIdQuery = (c.req.query('studentId') ?? '').trim();

  if (user.role === 'STUDENT') {
    const conds = [eq(attendanceRecords.studentId, user.id)];
    if (month) conds.push(like(attendanceRecords.date, `${month}%`));
    if (subject) conds.push(eq(attendanceRecords.subject, subject));

    const records = await db
      .select()
      .from(attendanceRecords)
      .where(and(...conds))
      .orderBy(asc(attendanceRecords.date));

    // Overall summary across all records for the student
    const allRecords = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.studentId, user.id));

    const totalClasses = allRecords.length;
    const classesAttended = allRecords.filter(
      (r) => r.status === 'present' || r.status === 'late',
    ).length;
    const absentCount = allRecords.filter((r) => r.status === 'absent').length;
    const overallPct =
      totalClasses > 0 ? Number(((classesAttended / totalClasses) * 100).toFixed(1)) : 100;

    // Course-wise breakdown
    const bySubject = new Map<string, { subject: string; total: number; attended: number; pct: number }>();
    for (const r of allRecords) {
      const cur = bySubject.get(r.subject) ?? { subject: r.subject, total: 0, attended: 0, pct: 100 };
      cur.total++;
      if (r.status === 'present' || r.status === 'late') cur.attended++;
      cur.pct = Number(((cur.attended / cur.total) * 100).toFixed(1));
      bySubject.set(r.subject, cur);
    }

    return c.json({
      records,
      summary: {
        totalCourses: bySubject.size,
        totalClasses,
        classesAttended,
        absentCount,
        overallPct,
        atRisk: totalClasses > 0 && overallPct < 75,
        bySubject: Array.from(bySubject.values()),
      },
    });
  }

  // ADMIN view
  const conds = [];
  if (date) conds.push(eq(attendanceRecords.date, date));
  if (month) conds.push(like(attendanceRecords.date, `${month}%`));
  if (batchId) conds.push(eq(attendanceRecords.batchId, batchId));
  if (subject) conds.push(eq(attendanceRecords.subject, subject));
  if (studentIdQuery) conds.push(eq(attendanceRecords.studentId, studentIdQuery));

  const rows = await db
    .select({
      id: attendanceRecords.id,
      studentId: attendanceRecords.studentId,
      studentName: users.fullName,
      username: users.username,
      batchId: attendanceRecords.batchId,
      date: attendanceRecords.date,
      subject: attendanceRecords.subject,
      status: attendanceRecords.status,
      updatedAt: attendanceRecords.updatedAt,
    })
    .from(attendanceRecords)
    .innerJoin(users, eq(attendanceRecords.studentId, users.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(attendanceRecords.date), asc(users.fullName));

  return c.json({ records: rows });
});

// Admin mark / update attendance
attendanceRoutes.post('/mark', requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = markAttendanceSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const { date, batchId, subject, records } = parsed.data;
  const nowIso = new Date().toISOString();

  for (const r of records) {
    const existing = (await db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.studentId, r.studentId),
          eq(attendanceRecords.date, date),
          eq(attendanceRecords.subject, subject),
        ),
      ))[0];

    if (existing) {
      await db
        .update(attendanceRecords)
        .set({ status: r.status, markedBy: actor.id, updatedAt: nowIso })
        .where(eq(attendanceRecords.id, existing.id));
    } else {
      await db.insert(attendanceRecords).values({
        id: generateId('attd'),
        studentId: r.studentId,
        batchId,
        date,
        subject,
        status: r.status,
        markedBy: actor.id,
        updatedAt: nowIso,
      });
    }
  }

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'ATTENDANCE_MARKED',
    entityType: 'attendance',
    entityId: `${batchId}:${date}:${subject}`,
    details: { count: records.length },
  });

  return c.json({ ok: true, count: records.length });
});

// Admin report per student (highlights < 75%)
attendanceRoutes.get('/reports', requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const batchId = (c.req.query('batchId') ?? '').trim();

  const studentConds = [eq(users.role, 'STUDENT'), eq(users.status, 'active')];
  if (batchId) studentConds.push(eq(studentProfiles.batchId, batchId));

  const students = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      batchId: studentProfiles.batchId,
    })
    .from(users)
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .where(and(...studentConds))
    .orderBy(asc(users.fullName));

  const records = await db.select().from(attendanceRecords);
  const byStudent = new Map<string, { total: number; present: number; late: number; absent: number }>();
  for (const r of records) {
    const cur = byStudent.get(r.studentId) ?? { total: 0, present: 0, late: 0, absent: 0 };
    cur.total++;
    if (r.status === 'present') cur.present++;
    else if (r.status === 'late') cur.late++;
    else cur.absent++;
    byStudent.set(r.studentId, cur);
  }

  const report = students.map((s) => {
    const stats = byStudent.get(s.id) ?? { total: 0, present: 0, late: 0, absent: 0 };
    const attended = stats.present + stats.late;
    const pct = stats.total > 0 ? Number(((attended / stats.total) * 100).toFixed(1)) : 100;
    return {
      studentId: s.id,
      fullName: s.fullName,
      username: s.username,
      batchId: s.batchId,
      ...stats,
      attended,
      percentage: pct,
      atRisk: stats.total > 0 && pct < 75,
    };
  });

  return c.json({ report });
});

attendanceRoutes.get('/export', requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const rows = await db
    .select({
      date: attendanceRecords.date,
      subject: attendanceRecords.subject,
      status: attendanceRecords.status,
      fullName: users.fullName,
      username: users.username,
    })
    .from(attendanceRecords)
    .innerJoin(users, eq(attendanceRecords.studentId, users.id))
    .orderBy(asc(attendanceRecords.date));

  const lines = [
    'Date,Subject,Student Name,Username,Status',
    ...rows.map((r) => `${r.date},"${r.subject}","${r.fullName}",${r.username},${r.status}`),
  ];
  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="catalyst-attendance.csv"',
    },
  });
});

attendanceRoutes.post('/warn-low', requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const studentIds: string[] = Array.isArray(body?.studentIds) ? body.studentIds : [];
  if (studentIds.length === 0) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Provide at least one studentId.');
  }

  const db = c.get('db');
  const today = new Date().toISOString().slice(0, 10);
  for (const sid of studentIds) {
    await createNotificationIdempotent(db, {
      userId: sid,
      type: 'attendance_alert',
      title: 'Low Attendance Warning',
      body: 'Your teacher flagged your attendance below 75%. Please attend upcoming sessions regularly.',
      link: '/student/attendance',
      dedupKey: `manual-att-warn:${today}`,
    });
  }

  return c.json({ ok: true, warnedCount: studentIds.length });
});
