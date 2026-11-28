import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  attempts,
  guestTestInvites,
  results,
  testAssignments,
  tests,
  users,
} from '../../../db/schema.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId, hashPassword } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { signAccessToken } from '../lib/jwt.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const guestRoutes = new Hono<AppEnv>();

const createGuestInviteSchema = z.object({
  testId: z.string().min(1),
  guestName: z.string().trim().min(2).max(120),
  username: z.string().trim().max(60).optional().default(''),
  passkey: z.string().trim().max(40).optional().default(''),
});

const guestLoginSchema = z.object({
  testId: z.string().min(1),
  username: z.string().trim().min(1),
  passkey: z.string().trim().min(1),
});

function generatePasskey(len = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function generateGuestUsername(guestName: string): string {
  const slug = guestName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 10) || 'guest';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `guest_${slug}_${rand}`;
}

// ---- Public: Test info for Guest Portal ----
guestRoutes.get('/test-info/:testId', async (c) => {
  const testId = c.req.param('testId');
  const db = c.get('db');
  const test = (await db
    .select({
      id: tests.id,
      title: tests.title,
      description: tests.description,
      instructions: tests.instructions,
      category: tests.category,
      durationMinutes: tests.durationMinutes,
      totalMarks: tests.totalMarks,
      cutoffMarks: tests.cutoffMarks,
      windowStart: tests.windowStart,
      windowEnd: tests.windowEnd,
      status: tests.status,
    })
    .from(tests)
    .where(eq(tests.id, testId)))[0];

  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');
  return c.json({ test });
});

// ---- Public: Guest Login (Username + Passkey for specific test) ----
guestRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = guestLoginSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const { testId, username, passkey } = parsed.data;
  const db = c.get('db');

  const invite = (await db
    .select()
    .from(guestTestInvites)
    .where(
      and(
        eq(guestTestInvites.testId, testId),
        eq(guestTestInvites.username, username.trim().toLowerCase()),
        eq(guestTestInvites.passkey, passkey.trim()),
      ),
    ))[0];

  if (!invite) {
    return apiError(c, 401, 'INVALID_GUEST_CREDENTIALS', 'Invalid username or passkey for this test.');
  }

  const user = (await db.select().from(users).where(eq(users.id, invite.guestUserId)))[0];
  if (!user || user.status !== 'active') {
    return apiError(c, 403, 'GUEST_DISABLED', 'This guest invite is no longer active.');
  }

  const accessToken = await signAccessToken(
    { sub: user.id, username: user.username, role: user.role },
    c.env.JWT_SECRET,
  );

  return c.json({
    accessToken,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      isGuest: true,
    },
    invite: {
      id: invite.id,
      testId: invite.testId,
      guestName: invite.guestName,
      username: invite.username,
      resultReleased: invite.resultReleased,
    },
  });
});

// ---- Authenticated Guest: Dashboard for their assigned test ----
guestRoutes.get('/dashboard/:testId', authenticate, async (c) => {
  const testId = c.req.param('testId');
  const user = c.get('user')!;
  const db = c.get('db');

  const invite = (await db
    .select()
    .from(guestTestInvites)
    .where(and(eq(guestTestInvites.testId, testId), eq(guestTestInvites.guestUserId, user.id))))[0];

  if (!invite) {
    return apiError(c, 403, 'FORBIDDEN', 'You do not have guest access to this test.');
  }

  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.testId, testId), eq(attempts.studentId, user.id)))
    .orderBy(desc(attempts.startedAt)))[0];

  const resultRow = (await db
    .select()
    .from(results)
    .where(and(eq(results.testId, testId), eq(results.studentId, user.id)))
    .orderBy(desc(results.computedAt)))[0];

  const canViewResult = Boolean(
    invite.resultReleased || test.resultsPublished || test.showResultMode === 'immediate',
  );
  const passed =
    resultRow && test.cutoffMarks !== null && test.cutoffMarks !== undefined
      ? resultRow.totalScore >= test.cutoffMarks
      : null;

  return c.json({
    invite: {
      id: invite.id,
      guestName: invite.guestName,
      username: invite.username,
      resultReleased: invite.resultReleased,
    },
    test: {
      id: test.id,
      title: test.title,
      description: test.description,
      instructions: test.instructions,
      category: test.category,
      durationMinutes: test.durationMinutes,
      totalMarks: test.totalMarks,
      cutoffMarks: test.cutoffMarks,
      windowStart: test.windowStart,
      windowEnd: test.windowEnd,
      status: test.status,
    },
    attempt: attempt
      ? {
          id: attempt.id,
          status: attempt.status,
          startedAt: attempt.startedAt,
          submittedAt: attempt.submittedAt,
        }
      : null,
    result:
      canViewResult && resultRow
        ? {
            attemptId: resultRow.attemptId,
            totalScore: resultRow.totalScore,
            maxScore: resultRow.maxScore,
            cutoffMarks: test.cutoffMarks,
            passed,
            accuracyPct: resultRow.accuracyPct,
            correctCount: resultRow.correctCount,
            incorrectCount: resultRow.incorrectCount,
            unattemptedCount: resultRow.unattemptedCount,
            rank: resultRow.rank,
            percentile: resultRow.percentile,
            computedAt: resultRow.computedAt,
          }
        : null,
    resultPending: Boolean(
      attempt && attempt.status !== 'in_progress' && attempt.status !== 'paused' && !canViewResult,
    ),
  });
});

// ---- Admin: List Guest Invites & Score History ----
guestRoutes.get('/invites', authenticate, requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const testIdFilter = (c.req.query('testId') ?? '').trim();

  const rows = await db
    .select({
      id: guestTestInvites.id,
      testId: guestTestInvites.testId,
      guestUserId: guestTestInvites.guestUserId,
      guestName: guestTestInvites.guestName,
      username: guestTestInvites.username,
      passkey: guestTestInvites.passkey,
      resultReleased: guestTestInvites.resultReleased,
      createdAt: guestTestInvites.createdAt,
      testTitle: tests.title,
      testCategory: tests.category,
      cutoffMarks: tests.cutoffMarks,
      totalMarks: tests.totalMarks,
      attemptId: attempts.id,
      attemptStatus: attempts.status,
      submittedAt: attempts.submittedAt,
      totalScore: results.totalScore,
      maxScore: results.maxScore,
      accuracyPct: results.accuracyPct,
    })
    .from(guestTestInvites)
    .innerJoin(tests, eq(guestTestInvites.testId, tests.id))
    .leftJoin(
      attempts,
      and(eq(attempts.testId, guestTestInvites.testId), eq(attempts.studentId, guestTestInvites.guestUserId)),
    )
    .leftJoin(
      results,
      and(eq(results.testId, guestTestInvites.testId), eq(results.studentId, guestTestInvites.guestUserId)),
    )
    .where(testIdFilter ? eq(guestTestInvites.testId, testIdFilter) : undefined)
    .orderBy(desc(guestTestInvites.createdAt));

  return c.json({
    invites: rows.map((r) => ({
      ...r,
      passed:
        r.totalScore !== null && r.totalScore !== undefined && r.cutoffMarks !== null && r.cutoffMarks !== undefined
          ? r.totalScore >= r.cutoffMarks
          : null,
    })),
  });
});

// ---- Admin: Create Guest Invite ----
guestRoutes.post('/invites', authenticate, requireRole('ADMIN'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createGuestInviteSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const { testId, guestName } = parsed.data;
  const db = c.get('db');
  const actor = c.get('user')!;

  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  let username = parsed.data.username.trim().toLowerCase() || generateGuestUsername(guestName);
  const existingUser = (await db.select({ id: users.id }).from(users).where(eq(users.username, username)))[0];
  if (existingUser) {
    if (parsed.data.username.trim()) {
      return apiError(c, 409, 'USERNAME_EXISTS', 'That username is already taken. Leave blank to auto-generate.');
    }
    username = generateGuestUsername(guestName);
  }

  const passkey = parsed.data.passkey.trim() || generatePasskey(8);
  const { hashHex, saltHex } = await hashPassword(passkey);

  const guestUserId = generateId('usr');
  const inviteId = generateId('gst');
  const assignId = generateId('asg');

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: guestUserId,
      username,
      email: null,
      fullName: guestName,
      role: 'STUDENT',
      passwordHash: hashHex,
      passwordSalt: saltHex,
      status: 'active',
      isGuest: true,
      mustChangePassword: false,
    });
    await tx.insert(testAssignments).values({
      id: assignId,
      testId,
      studentId: guestUserId,
      batchId: null,
      assignedBy: actor.id,
    });
    await tx.insert(guestTestInvites).values({
      id: inviteId,
      testId,
      guestUserId,
      guestName,
      username,
      passkey,
      resultReleased: false,
      createdBy: actor.id,
    });
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'GUEST_INVITE_CREATED',
    entityType: 'guest_invite',
    entityId: inviteId,
    details: { testId, guestName, username },
  });

  return c.json(
    {
      invite: {
        id: inviteId,
        testId,
        testTitle: test.title,
        guestUserId,
        guestName,
        username,
        passkey,
        resultReleased: false,
      },
    },
    201,
  );
});

// ---- Admin: Release / Hide Result for Guest ----
guestRoutes.post('/invites/:id/release-result', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const release = body?.release !== false;
  const db = c.get('db');

  const invite = (await db.select().from(guestTestInvites).where(eq(guestTestInvites.id, id)))[0];
  if (!invite) return apiError(c, 404, 'NOT_FOUND', 'Guest invite not found.');

  const nowIso = new Date().toISOString();
  await db
    .update(guestTestInvites)
    .set({ resultReleased: release })
    .where(eq(guestTestInvites.id, id));

  if (release) {
    await db
      .update(results)
      .set({ publishedAt: nowIso })
      .where(and(eq(results.testId, invite.testId), eq(results.studentId, invite.guestUserId)));
  }

  return c.json({ ok: true, resultReleased: release });
});

// ---- Admin: Delete Guest Invite ----
guestRoutes.delete('/invites/:id', authenticate, requireRole('ADMIN'), async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');

  const invite = (await db.select().from(guestTestInvites).where(eq(guestTestInvites.id, id)))[0];
  if (!invite) return apiError(c, 404, 'NOT_FOUND', 'Guest invite not found.');

  await db.delete(users).where(eq(users.id, invite.guestUserId));
  return c.json({ ok: true });
});
