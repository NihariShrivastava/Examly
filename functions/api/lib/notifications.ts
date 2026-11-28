import { and, eq, inArray, or } from 'drizzle-orm';
import {
  attendanceRecords,
  notifications,
  payments,
  studentProfiles,
  testAssignments,
  tests,
} from '../../../db/schema.ts';
import type { NotificationType } from '../../../shared/constants.ts';
import type { AppDB } from '../types.ts';
import { generateId } from './crypto.ts';

export async function createNotificationIdempotent(
  db: AppDB,
  input: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    link?: string | null;
    dedupKey?: string | null;
  },
) {
  await db
    .insert(notifications)
    .values({
      id: generateId('ntf'),
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      isRead: false,
      dedupKey: input.dedupKey ?? null,
    })
    .onConflictDoNothing();
}

export async function notifyUsersBatch(
  db: AppDB,
  userIds: string[],
  input: {
    type: NotificationType;
    title: string;
    body: string;
    link?: string | null;
    dedupPrefix?: string;
  },
) {
  const uniqueIds = Array.from(new Set(userIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;

  const rows = uniqueIds.map((uid) => ({
    id: generateId('ntf'),
    userId: uid,
    type: input.type,
    title: input.title,
    body: input.body,
    link: input.link ?? null,
    isRead: false,
    dedupKey: input.dedupPrefix ? `${input.dedupPrefix}:${uid}` : null,
  }));

  // D1 has parameter limits; chunk inserts in batches of 25
  for (let i = 0; i < rows.length; i += 25) {
    await db
      .insert(notifications)
      .values(rows.slice(i, i + 25))
      .onConflictDoNothing();
  }
}

/**
 * Lazy reminder generator (runs on /api/notifications and student login):
 * - Upcoming tests starting within 60 mins or 15 mins
 * - Attendance dropping below 75%
 * - Overdue/upcoming pending fee reminders
 */
export async function generateLazyStudentReminders(db: AppDB, studentId: string) {
  const now = Date.now();
  const [profile] = await db
    .select({ batchId: studentProfiles.batchId })
    .from(studentProfiles)
    .where(eq(studentProfiles.userId, studentId))
    .limit(1);

  const assignCond = profile?.batchId
    ? or(eq(testAssignments.studentId, studentId), eq(testAssignments.batchId, profile.batchId))
    : eq(testAssignments.studentId, studentId);

  const assigned = await db
    .select({ testId: testAssignments.testId })
    .from(testAssignments)
    .where(assignCond);

  const testIds = Array.from(new Set(assigned.map((a) => a.testId)));
  if (testIds.length > 0) {
    const activeTests = await db
      .select({
        id: tests.id,
        title: tests.title,
        windowStart: tests.windowStart,
      })
      .from(tests)
      .where(and(inArray(tests.id, testIds), eq(tests.status, 'published')));

    for (const t of activeTests) {
      const startMs = new Date(t.windowStart).getTime();
      if (Number.isNaN(startMs)) continue;
      const minsUntil = (startMs - now) / 60_000;
      if (minsUntil > 0 && minsUntil <= 15) {
        await createNotificationIdempotent(db, {
          userId: studentId,
          type: 'test_reminder_15m',
          title: `Test starting in ${Math.ceil(minsUntil)}m`,
          body: `"${t.title}" opens very soon. Get ready to begin.`,
          link: '/student/tests',
          dedupKey: `rem15m:${t.id}`,
        });
      } else if (minsUntil > 15 && minsUntil <= 60) {
        await createNotificationIdempotent(db, {
          userId: studentId,
          type: 'test_reminder_1h',
          title: `Test starting within 1 hour`,
          body: `"${t.title}" starts in about ${Math.ceil(minsUntil)} minutes.`,
          link: '/student/tests',
          dedupKey: `rem1h:${t.id}`,
        });
      }
    }
  }

  // Attendance < 75% alert (weekly dedup key)
  const att = await db
    .select({ status: attendanceRecords.status })
    .from(attendanceRecords)
    .where(eq(attendanceRecords.studentId, studentId));

  if (att.length >= 4) {
    const attended = att.filter((a) => a.status === 'present' || a.status === 'late').length;
    const pct = (attended / att.length) * 100;
    if (pct < 75) {
      const weekKey = new Date().toISOString().slice(0, 10);
      await createNotificationIdempotent(db, {
        userId: studentId,
        type: 'attendance_alert',
        title: 'Attendance Below 75%',
        body: `Your overall attendance is ${pct.toFixed(1)}%. Attend upcoming classes to stay on track.`,
        link: '/student/attendance',
        dedupKey: `att-risk:${weekKey}`,
      });
    }
  }

  // Pending / overdue fees
  const today = new Date().toISOString().slice(0, 10);
  const dueFees = await db
    .select({ id: payments.id, title: payments.title, dueDate: payments.dueDate, status: payments.status })
    .from(payments)
    .where(and(eq(payments.studentId, studentId), or(eq(payments.status, 'pending'), eq(payments.status, 'overdue'))));

  for (const fee of dueFees) {
    if (fee.dueDate <= today || fee.status === 'overdue') {
      await createNotificationIdempotent(db, {
        userId: studentId,
        type: 'fee_reminder',
        title: 'Fee Payment Due',
        body: `"${fee.title}" was due on ${fee.dueDate}. Please clear it with the institute office.`,
        link: '/student',
        dedupKey: `fee-due:${fee.id}:${today.slice(0, 7)}`,
      });
    }
  }
}
