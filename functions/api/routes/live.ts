import { Hono } from 'hono';
import { and, asc, desc, eq, gt, inArray, lt, or } from 'drizzle-orm';
import {
  attemptEvents,
  attemptLiveState,
  attempts,
  batches,
  questions,
  responses,
  sections,
  studentProfiles,
  testAssignments,
  tests,
  users,
} from '../../../db/schema.ts';
import { deriveLiveConnectionStatus, isAttemptFlagged } from '../../../shared/liveStatus.ts';
import {
  attemptNoteSchema,
  extendTimeSchema,
  teacherActionMessageSchema,
} from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';
import { finalizeAndScoreAttempt } from './attempts.ts';

export const liveMonitorRoutes = new Hono<AppEnv>();

liveMonitorRoutes.use('*', authenticate, requireRole('ADMIN'));

// ---- Live Test Snapshot (ETag-capable, polls every 3-5s) ----
liveMonitorRoutes.get('/tests/:id/live', async (c) => {
  const testId = c.req.param('id');
  const db = c.get('db');
  const nowMs = Date.now();

  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  // Prune old attempt_events lazily (retention default 30 days)
  const retentionDays = Math.max(1, Number(c.env.EVENT_RETENTION_DAYS ?? 30));
  const cutoffIso = new Date(nowMs - retentionDays * 86_400_000).toISOString();
  await db.delete(attemptEvents).where(lt(attemptEvents.createdAt, cutoffIso)).catch(() => {});

  const secs = await db
    .select()
    .from(sections)
    .where(eq(sections.testId, testId))
    .orderBy(asc(sections.sortOrder));
  const secTitleMap = new Map(secs.map((s) => [s.id, s.title]));

  const qs = await db
    .select({
      id: questions.id,
      sectionId: questions.sectionId,
      sortOrder: questions.sortOrder,
      topic: questions.topic,
    })
    .from(questions)
    .where(eq(questions.testId, testId))
    .orderBy(asc(questions.sortOrder));
  const qIndexMap = new Map(qs.map((q, i) => [q.id, i + 1]));

  // Find all assigned students (direct + via batch)
  const assigns = await db
    .select()
    .from(testAssignments)
    .where(eq(testAssignments.testId, testId));
  const directIds = assigns.map((a) => a.studentId).filter((v): v is string => Boolean(v));
  const batchIds = assigns.map((a) => a.batchId).filter((v): v is string => Boolean(v));

  let assignedStudents: Array<{
    id: string;
    fullName: string;
    username: string;
    avatarKey: string | null;
    batchId: string | null;
    batchName: string | null;
  }> = [];

  if (directIds.length > 0 || batchIds.length > 0) {
    const conds = [];
    if (directIds.length > 0) conds.push(inArray(users.id, directIds));
    if (batchIds.length > 0) conds.push(inArray(studentProfiles.batchId, batchIds));

    assignedStudents = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        avatarKey: users.avatarKey,
        batchId: studentProfiles.batchId,
        batchName: batches.name,
      })
      .from(users)
      .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
      .where(and(eq(users.role, 'STUDENT'), eq(users.status, 'active'), or(...conds)));
  }

  const allAttempts = await db
    .select()
    .from(attempts)
    .where(eq(attempts.testId, testId))
    .orderBy(desc(attempts.createdAt));

  const attemptByStudent = new Map<string, typeof allAttempts[number]>();
  for (const a of allAttempts) {
    if (!attemptByStudent.has(a.studentId)) attemptByStudent.set(a.studentId, a);
  }

  const liveStates = await db
    .select()
    .from(attemptLiveState)
    .where(eq(attemptLiveState.testId, testId));
  const liveByAttempt = new Map(liveStates.map((l) => [l.attemptId, l]));

  const attemptIds = Array.from(attemptByStudent.values()).map((a) => a.id);
  const allResps = attemptIds.length
    ? await db
        .select({
          attemptId: responses.attemptId,
          questionId: responses.questionId,
          answerJson: responses.answerJson,
          isMarkedForReview: responses.isMarkedForReview,
          isVisited: responses.isVisited,
          timeSpentSeconds: responses.timeSpentSeconds,
        })
        .from(responses)
        .where(inArray(responses.attemptId, attemptIds))
    : [];

  const respsByAttempt = new Map<string, typeof allResps>();
  for (const r of allResps) {
    const arr = respsByAttempt.get(r.attemptId) ?? [];
    arr.push(r);
    respsByAttempt.set(r.attemptId, arr);
  }

  // Question heatmap aggregation
  const heatmapMap = new Map<
    string,
    { questionId: string; qNum: number; activeNow: number; answeredCount: number; totalTime: number; samples: number }
  >();
  qs.forEach((q, idx) => {
    heatmapMap.set(q.id, {
      questionId: q.id,
      qNum: idx + 1,
      activeNow: 0,
      answeredCount: 0,
      totalTime: 0,
      samples: 0,
    });
  });

  const counters = {
    totalAssigned: assignedStudents.length,
    notStarted: 0,
    inProgress: 0,
    submitted: 0,
    disconnected: 0,
    flagged: 0,
  };

  const studentsPayload = assignedStudents.map((stu) => {
    const att = attemptByStudent.get(stu.id);
    const live = att ? liveByAttempt.get(att.id) : undefined;
    const stuResps = att ? respsByAttempt.get(att.id) ?? [] : [];
    const respMap = new Map(stuResps.map((r) => [r.questionId, r]));

    const connStatus = deriveLiveConnectionStatus({
      attemptStatus: att?.status ?? null,
      lastHeartbeatAt: live?.lastHeartbeatAt ?? null,
      visibleState: live?.visibleState ?? null,
      tabSwitchCount: live?.tabSwitchCount ?? 0,
      fullscreenExitCount: live?.fullscreenExitCount ?? 0,
      tabSwitchLimit: test.tabSwitchLimit,
      nowMs,
    });

    const flagged = isAttemptFlagged({
      tabSwitchCount: live?.tabSwitchCount ?? 0,
      fullscreenExitCount: live?.fullscreenExitCount ?? 0,
      warningsCount: live?.warningsCount ?? 0,
      tabSwitchLimit: test.tabSwitchLimit,
    });

    if (connStatus === 'not_started') counters.notStarted++;
    else if (connStatus === 'submitted') counters.submitted++;
    else {
      counters.inProgress++;
      if (connStatus === 'disconnected') counters.disconnected++;
    }
    if (flagged) counters.flagged++;

    let elapsedSeconds = 0;
    let remainingSeconds = test.durationMinutes * 60;
    if (att) {
      const startMs = new Date(att.startedAt).getTime();
      const endMs =
        att.submittedAt
          ? new Date(att.submittedAt).getTime()
          : att.status === 'paused' && att.pausedAt
            ? new Date(att.pausedAt).getTime()
            : nowMs;
      elapsedSeconds = Math.max(0, Math.floor((endMs - startMs) / 1000) - att.totalPausedSeconds);
      remainingSeconds = Math.max(
        0,
        test.durationMinutes * 60 + att.extraTimeSeconds - elapsedSeconds,
      );
    }

    // Mini CAT palette statuses
    const palette = qs.map((q) => {
      const r = respMap.get(q.id);
      const hm = heatmapMap.get(q.id)!;
      if (r) {
        hm.totalTime += r.timeSpentSeconds;
        hm.samples += 1;
      }
      const hasAns = r?.answerJson !== null && r?.answerJson !== undefined && r?.answerJson !== 'null' && r?.answerJson !== '""';
      if (hasAns) hm.answeredCount++;
      if (live?.currentQuestionId === q.id && (att?.status === 'in_progress' || att?.status === 'paused')) {
        hm.activeNow++;
      }

      if (!r || !r.isVisited) return 'not_visited';
      if (hasAns && r.isMarkedForReview) return 'answered_marked';
      if (hasAns) return 'answered';
      if (r.isMarkedForReview) return 'marked';
      return 'not_answered';
    });

    return {
      studentId: stu.id,
      fullName: stu.fullName,
      username: stu.username,
      avatarKey: stu.avatarKey,
      batchId: stu.batchId,
      batchName: stu.batchName ?? 'Unassigned',
      attemptId: att?.id ?? null,
      attemptStatus: att?.status ?? null,
      connectionStatus: connStatus,
      currentSectionTitle: live?.currentSectionId ? secTitleMap.get(live.currentSectionId) ?? null : null,
      currentQuestionNumber: live?.currentQuestionId ? qIndexMap.get(live.currentQuestionId) ?? (live.questionIndex + 1) : null,
      totalQuestions: qs.length,
      answeredCount: live?.answeredCount ?? palette.filter((p) => p === 'answered' || p === 'answered_marked').length,
      markedCount: live?.markedCount ?? palette.filter((p) => p === 'marked' || p === 'answered_marked').length,
      elapsedSeconds,
      remainingSeconds,
      lastHeartbeatAt: live?.lastHeartbeatAt ?? null,
      tabSwitchCount: live?.tabSwitchCount ?? 0,
      fullscreenExitCount: live?.fullscreenExitCount ?? 0,
      warningsCount: live?.warningsCount ?? 0,
      flagged,
      teacherNote: att?.teacherNote ?? '',
      palette,
    };
  });

  const heatmap = Array.from(heatmapMap.values()).map((h) => ({
    questionId: h.questionId,
    qNum: h.qNum,
    activeNow: h.activeNow,
    answeredCount: h.answeredCount,
    avgTimeSeconds: h.samples > 0 ? Math.round(h.totalTime / h.samples) : 0,
  }));

  const payload = {
    test: {
      id: test.id,
      title: test.title,
      category: test.category,
      durationMinutes: test.durationMinutes,
      windowStart: test.windowStart,
      windowEnd: test.windowEnd,
      tabSwitchLimit: test.tabSwitchLimit,
    },
    counters,
    students: studentsPayload,
    heatmap,
    serverTime: new Date(nowMs).toISOString(),
  };

  // ETag support for tiny 304 responses when unchanged
  const etagSeed = JSON.stringify({
    c: counters,
    s: studentsPayload.map((x) => [
      x.attemptId,
      x.connectionStatus,
      x.currentQuestionNumber,
      x.answeredCount,
      x.markedCount,
      x.tabSwitchCount,
      x.lastHeartbeatAt,
    ]),
  });
  const hashBuf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(etagSeed));
  const etag = `"${Array.from(new Uint8Array(hashBuf))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}"`;

  if (c.req.header('If-None-Match') === etag) {
    return c.body(null, 304);
  }

  c.header('ETag', etag);
  return c.json(payload);
});

// ---- Student Attempt Event Timeline & Live Responses Drawer ----
liveMonitorRoutes.get('/attempts/:id/events', async (c) => {
  const attemptId = c.req.param('id');
  const after = (c.req.query('after') ?? '').trim();
  const db = c.get('db');

  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  const eventsCond = after
    ? and(eq(attemptEvents.attemptId, attemptId), gt(attemptEvents.createdAt, after))
    : eq(attemptEvents.attemptId, attemptId);

  const events = await db
    .select()
    .from(attemptEvents)
    .where(eventsCond)
    .orderBy(asc(attemptEvents.createdAt))
    .limit(200);

  const qs = await db
    .select({
      id: questions.id,
      type: questions.type,
      promptHtml: questions.promptHtml,
      topic: questions.topic,
      sortOrder: questions.sortOrder,
    })
    .from(questions)
    .where(eq(questions.testId, attempt.testId))
    .orderBy(asc(questions.sortOrder));

  const resps = await db
    .select()
    .from(responses)
    .where(eq(responses.attemptId, attemptId));
  const respMap = new Map(resps.map((r) => [r.questionId, r]));

  const questionStates = qs.map((q, idx) => {
    const r = respMap.get(q.id);
    return {
      qNum: idx + 1,
      questionId: q.id,
      type: q.type,
      topic: q.topic,
      answer: r?.answerJson ? JSON.parse(r.answerJson) : null,
      isMarkedForReview: r?.isMarkedForReview ?? false,
      isVisited: r?.isVisited ?? false,
      timeSpentSeconds: r?.timeSpentSeconds ?? 0,
    };
  });

  return c.json({
    attempt,
    events: events.map((e) => ({
      ...e,
      metadata: JSON.parse(e.metadataJson || '{}'),
    })),
    questionStates,
  });
});

// ---- Teacher Actions ----
liveMonitorRoutes.post('/attempts/:id/message', async (c) => {
  const attemptId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = teacherActionMessageSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  const nowIso = new Date().toISOString();
  await db
    .update(attempts)
    .set({
      pendingCommandJson: JSON.stringify({
        message: parsed.data.message,
        severity: parsed.data.severity,
        sentAt: nowIso,
      }),
    })
    .where(eq(attempts.id, attemptId));

  if (parsed.data.severity === 'warning') {
    const live = (await db
      .select()
      .from(attemptLiveState)
      .where(eq(attemptLiveState.attemptId, attemptId)))[0];
    if (live) {
      await db
        .update(attemptLiveState)
        .set({ warningsCount: live.warningsCount + 1, updatedAt: nowIso })
        .where(eq(attemptLiveState.attemptId, attemptId));
    }
  }

  await db.insert(attemptEvents).values({
    id: generateId('evt'),
    attemptId,
    type: 'warning_issued',
    metadataJson: JSON.stringify(parsed.data),
    createdAt: nowIso,
  });

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'TEACHER_SENT_LIVE_MESSAGE',
    entityType: 'attempt',
    entityId: attemptId,
    details: parsed.data,
  });

  return c.json({ ok: true });
});

liveMonitorRoutes.post('/attempts/:id/extend-time', async (c) => {
  const attemptId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = extendTimeSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  const extraSec = parsed.data.extraMinutes * 60;
  await db
    .update(attempts)
    .set({
      extraTimeSeconds: attempt.extraTimeSeconds + extraSec,
      pendingCommandJson: JSON.stringify({
        message: `Teacher extended your test time by ${parsed.data.extraMinutes} minute(s).`,
        severity: 'info',
        extraTimeSeconds: attempt.extraTimeSeconds + extraSec,
      }),
    })
    .where(eq(attempts.id, attemptId));

  await db.insert(attemptEvents).values({
    id: generateId('evt'),
    attemptId,
    type: 'time_extended',
    metadataJson: JSON.stringify({ extraMinutes: parsed.data.extraMinutes }),
    createdAt: new Date().toISOString(),
  });

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'ATTEMPT_TIME_EXTENDED',
    entityType: 'attempt',
    entityId: attemptId,
    details: { extraMinutes: parsed.data.extraMinutes },
  });

  return c.json({ ok: true });
});

liveMonitorRoutes.post('/tests/:id/extend-time', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = extendTimeSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const active = await db
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.testId, testId),
        or(eq(attempts.status, 'in_progress'), eq(attempts.status, 'paused')),
      ),
    );

  const extraSec = parsed.data.extraMinutes * 60;
  for (const att of active) {
    await db
      .update(attempts)
      .set({
        extraTimeSeconds: att.extraTimeSeconds + extraSec,
        pendingCommandJson: JSON.stringify({
          message: `Teacher extended time for everyone by ${parsed.data.extraMinutes} minute(s).`,
          severity: 'info',
          extraTimeSeconds: att.extraTimeSeconds + extraSec,
        }),
      })
      .where(eq(attempts.id, att.id));
  }

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'TEST_BULK_TIME_EXTENDED',
    entityType: 'test',
    entityId: testId,
    details: { extraMinutes: parsed.data.extraMinutes, affectedAttempts: active.length },
  });

  return c.json({ ok: true, affected: active.length });
});

liveMonitorRoutes.post('/attempts/:id/pause', async (c) => {
  const attemptId = c.req.param('id');
  const db = c.get('db');
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');
  if (attempt.status !== 'in_progress') {
    return apiError(c, 409, 'INVALID_STATE', 'Attempt is not currently running.');
  }

  const nowIso = new Date().toISOString();
  await db
    .update(attempts)
    .set({
      status: 'paused',
      pausedAt: nowIso,
      pendingCommandJson: JSON.stringify({
        paused: true,
        message: 'Your test has been paused by the teacher.',
        severity: 'warning',
      }),
    })
    .where(eq(attempts.id, attemptId));

  await db.insert(attemptEvents).values({
    id: generateId('evt'),
    attemptId,
    type: 'paused',
    metadataJson: '{}',
    createdAt: nowIso,
  });

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'ATTEMPT_PAUSED',
    entityType: 'attempt',
    entityId: attemptId,
  });

  return c.json({ ok: true });
});

liveMonitorRoutes.post('/attempts/:id/resume', async (c) => {
  const attemptId = c.req.param('id');
  const db = c.get('db');
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');
  if (attempt.status !== 'paused') {
    return apiError(c, 409, 'INVALID_STATE', 'Attempt is not paused.');
  }

  const nowMs = Date.now();
  const pausedDuration = attempt.pausedAt
    ? Math.max(0, Math.floor((nowMs - new Date(attempt.pausedAt).getTime()) / 1000))
    : 0;

  await db
    .update(attempts)
    .set({
      status: 'in_progress',
      pausedAt: null,
      totalPausedSeconds: attempt.totalPausedSeconds + pausedDuration,
      pendingCommandJson: JSON.stringify({
        paused: false,
        message: 'Your test has been resumed by the teacher.',
        severity: 'info',
      }),
    })
    .where(eq(attempts.id, attemptId));

  await db.insert(attemptEvents).values({
    id: generateId('evt'),
    attemptId,
    type: 'resumed',
    metadataJson: JSON.stringify({ pausedDuration }),
    createdAt: new Date(nowMs).toISOString(),
  });

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'ATTEMPT_RESUMED',
    entityType: 'attempt',
    entityId: attemptId,
  });

  return c.json({ ok: true });
});

liveMonitorRoutes.post('/attempts/:id/force-submit', async (c) => {
  const attemptId = c.req.param('id');
  const db = c.get('db');
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  await db
    .update(attempts)
    .set({
      pendingCommandJson: JSON.stringify({
        forceSubmit: true,
        reason: 'Force-submitted by teacher',
      }),
    })
    .where(eq(attempts.id, attemptId));

  await finalizeAndScoreAttempt(db, attemptId, 'force_submitted');
  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'ATTEMPT_FORCE_SUBMITTED',
    entityType: 'attempt',
    entityId: attemptId,
  });

  return c.json({ ok: true });
});

liveMonitorRoutes.post('/attempts/:id/note', async (c) => {
  const attemptId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = attemptNoteSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  await db
    .update(attempts)
    .set({ teacherNote: parsed.data.note })
    .where(eq(attempts.id, attemptId));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'ATTEMPT_NOTE_UPDATED',
    entityType: 'attempt',
    entityId: attemptId,
  });

  return c.json({ ok: true });
});
