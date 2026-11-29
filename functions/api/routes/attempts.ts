import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import {
  attemptEvents,
  attemptLiveState,
  attempts,
  guestTestInvites,
  options,
  questions,
  responses,
  results,
  sections,
  studentProfiles,
  testAssignments,
  tests,
} from '../../../db/schema.ts';
import { toStudentQuestionDTO } from '../../../shared/dto.ts';
import {
  heartbeatSchema,
  saveResponseSchema,
  startAttemptSchema,
} from '../../../shared/schemas.ts';
import { scoreAttempt } from '../../../shared/scoring.ts';
import { generateId, generateToken } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { createNotificationIdempotent } from '../lib/notifications.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppDB, AppEnv } from '../types.ts';

export const studentTestRoutes = new Hono<AppEnv>();
export const attemptRoutes = new Hono<AppEnv>();

studentTestRoutes.use('*', authenticate, requireRole('STUDENT'));
attemptRoutes.use('*', authenticate, requireRole('STUDENT'));

function computeRemainingSeconds(
  attempt: typeof attempts.$inferSelect,
  durationMinutes: number,
  nowMs = Date.now(),
): number {
  const startMs = new Date(attempt.startedAt).getTime();
  const effectiveNow =
    attempt.status === 'paused' && attempt.pausedAt
      ? new Date(attempt.pausedAt).getTime()
      : nowMs;
  const elapsedSeconds = Math.max(
    0,
    Math.floor((effectiveNow - startMs) / 1000) - attempt.totalPausedSeconds,
  );
  const totalAllowed = durationMinutes * 60 + attempt.extraTimeSeconds;
  return Math.max(0, totalAllowed - elapsedSeconds);
}

export async function finalizeAndScoreAttempt(
  db: AppDB,
  attemptId: string,
  finalStatus: 'submitted' | 'auto_submitted' | 'force_submitted',
) {
  const attempt = (await db.select().from(attempts).where(eq(attempts.id, attemptId)))[0];
  if (!attempt) return null;

  const test = (await db.select().from(tests).where(eq(tests.id, attempt.testId)))[0];
  if (!test) return null;

  const nowIso = new Date().toISOString();
  if (attempt.status === 'in_progress' || attempt.status === 'paused') {
    await db
      .update(attempts)
      .set({ status: finalStatus, submittedAt: nowIso })
      .where(eq(attempts.id, attemptId));
  }

  const secs = await db
    .select()
    .from(sections)
    .where(eq(sections.testId, test.id))
    .orderBy(asc(sections.sortOrder));
  const secTitleMap = new Map(secs.map((s) => [s.id, s.title]));

  const qs = await db
    .select()
    .from(questions)
    .where(eq(questions.testId, test.id))
    .orderBy(asc(questions.sortOrder));
  const qIds = qs.map((q) => q.id);

  const opts = qIds.length
    ? await db.select().from(options).where(inArray(options.questionId, qIds))
    : [];
  const optsByQ = new Map<string, Array<{ id: string; label: string; isCorrect: boolean }>>();
  for (const o of opts) {
    const arr = optsByQ.get(o.questionId) ?? [];
    arr.push({ id: o.id, label: o.label, isCorrect: o.isCorrect });
    optsByQ.set(o.questionId, arr);
  }

  const resps = await db
    .select()
    .from(responses)
    .where(eq(responses.attemptId, attemptId));

  const summary = scoreAttempt(
    qs.map((q) => ({
      id: q.id,
      sectionId: q.sectionId,
      sectionTitle: secTitleMap.get(q.sectionId) ?? 'Section',
      type: q.type,
      positiveMarks: q.positiveMarks,
      negativeMarks: q.negativeMarks,
      correctAnswerJson: q.correctAnswerJson,
      topic: q.topic,
      options: optsByQ.get(q.id) ?? [],
    })),
    resps.map((r) => ({
      questionId: r.questionId,
      answerJson: r.answerJson,
      timeSpentSeconds: r.timeSpentSeconds,
      manualMarksAwarded: r.manualMarksAwarded,
    })),
  );

  const existingResult = (await db
    .select()
    .from(results)
    .where(eq(results.attemptId, attemptId)))[0];

  const shouldPublish =
    test.resultsPublished ||
    test.showResultMode === 'immediate' ||
    (test.showResultMode === 'after_window' && new Date().toISOString() >= test.windowEnd);

  const resultId = existingResult?.id ?? generateId('res');
  if (existingResult) {
    await db
      .update(results)
      .set({
        totalScore: summary.totalScore,
        maxScore: summary.maxScore,
        accuracyPct: summary.accuracyPct,
        correctCount: summary.correctCount,
        incorrectCount: summary.incorrectCount,
        unattemptedCount: summary.unattemptedCount,
        sectionBreakdownJson: JSON.stringify(summary.sectionBreakdown),
        topicBreakdownJson: JSON.stringify(summary.topicBreakdown),
        needsManualGrading: summary.needsManualGrading,
        publishedAt: shouldPublish ? existingResult.publishedAt ?? nowIso : null,
        computedAt: nowIso,
      })
      .where(eq(results.id, resultId));
  } else {
    await db.insert(results).values({
      id: resultId,
      attemptId,
      testId: test.id,
      studentId: attempt.studentId,
      totalScore: summary.totalScore,
      maxScore: summary.maxScore,
      accuracyPct: summary.accuracyPct,
      correctCount: summary.correctCount,
      incorrectCount: summary.incorrectCount,
      unattemptedCount: summary.unattemptedCount,
      sectionBreakdownJson: JSON.stringify(summary.sectionBreakdown),
      topicBreakdownJson: JSON.stringify(summary.topicBreakdown),
      needsManualGrading: summary.needsManualGrading,
      publishedAt: shouldPublish ? nowIso : null,
      computedAt: nowIso,
    });
  }

  // Recompute ranks & percentiles for this test
  await recomputeTestRanks(db, test.id);

  if (shouldPublish) {
    await createNotificationIdempotent(db, {
      userId: attempt.studentId,
      type: 'result_published',
      title: `Result Available: ${test.title}`,
      body: `You scored ${summary.totalScore} / ${summary.maxScore} (${summary.accuracyPct}% accuracy).`,
      link: `/student/results/${attemptId}`,
      dedupKey: `res:${attemptId}`,
    });
  }

  return summary;
}

export async function recomputeTestRanks(db: AppDB, testId: string) {
  const allRes = await db
    .select({ id: results.id, totalScore: results.totalScore })
    .from(results)
    .where(eq(results.testId, testId))
    .orderBy(desc(results.totalScore));

  const n = allRes.length;
  if (n === 0) return;

  for (let i = 0; i < n; i++) {
    const rank = i + 1;
    const percentile = n === 1 ? 100 : Number((((n - rank) / (n - 1)) * 100).toFixed(2));
    await db
      .update(results)
      .set({ rank, percentile })
      .where(eq(results.id, allRes[i].id));
  }
}

// ---- Student assigned tests list ----
studentTestRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const nowIso = new Date().toISOString();

  const profile = (await db
    .select({ batchId: studentProfiles.batchId })
    .from(studentProfiles)
    .where(eq(studentProfiles.userId, user.id)))[0];

  const cond = profile?.batchId
    ? or(eq(testAssignments.studentId, user.id), eq(testAssignments.batchId, profile.batchId))
    : eq(testAssignments.studentId, user.id);

  const assignments = await db
    .select({ testId: testAssignments.testId })
    .from(testAssignments)
    .where(cond);

  const testIds = Array.from(new Set(assignments.map((a) => a.testId)));
  if (testIds.length === 0) {
    return c.json({ upcoming: [], ongoing: [], completed: [], missed: [] });
  }

  const assignedTests = await db
    .select({
      id: tests.id,
      title: tests.title,
      description: tests.description,
      instructions: tests.instructions,
      category: tests.category,
      durationMinutes: tests.durationMinutes,
      totalMarks: tests.totalMarks,
      windowStart: tests.windowStart,
      windowEnd: tests.windowEnd,
      singleAttempt: tests.singleAttempt,
      showResultMode: tests.showResultMode,
      showSolutions: tests.showSolutions,
      resultsPublished: tests.resultsPublished,
      tabSwitchLimit: tests.tabSwitchLimit,
    })
    .from(tests)
    .where(and(inArray(tests.id, testIds), eq(tests.status, 'published')))
    .orderBy(asc(tests.windowStart));

  const studentAttempts = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.studentId, user.id), inArray(attempts.testId, testIds)))
    .orderBy(desc(attempts.createdAt));

  const studentResults = await db
    .select()
    .from(results)
    .where(and(eq(results.studentId, user.id), inArray(results.testId, testIds)));

  const attemptByTest = new Map<string, typeof studentAttempts[number]>();
  for (const a of studentAttempts) {
    if (!attemptByTest.has(a.testId)) attemptByTest.set(a.testId, a);
  }
  const resultByAttempt = new Map(studentResults.map((r) => [r.attemptId, r]));

  const upcoming: any[] = [];
  const ongoing: any[] = [];
  const completed: any[] = [];
  const missed: any[] = [];

  for (const t of assignedTests) {
    const att = attemptByTest.get(t.id);
    const res = att ? resultByAttempt.get(att.id) : undefined;
    const item = {
      ...t,
      attempt: att
        ? {
            id: att.id,
            status: att.status,
            startedAt: att.startedAt,
            submittedAt: att.submittedAt,
          }
        : null,
      result:
        res && (res.publishedAt || t.resultsPublished || t.showResultMode === 'immediate')
          ? {
              totalScore: res.totalScore,
              maxScore: res.maxScore,
              accuracyPct: res.accuracyPct,
              rank: res.rank,
              percentile: res.percentile,
            }
          : null,
    };

    if (att && (att.status === 'submitted' || att.status === 'auto_submitted' || att.status === 'force_submitted')) {
      completed.push(item);
    } else if (att && (att.status === 'in_progress' || att.status === 'paused')) {
      ongoing.push(item);
    } else if (nowIso < t.windowStart) {
      upcoming.push(item);
    } else if (nowIso <= t.windowEnd) {
      ongoing.push(item);
    } else {
      missed.push(item);
    }
  }

  return c.json({ upcoming, ongoing, completed, missed });
});

// ---- Start or resume attempt ----
attemptRoutes.post('/start', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = startAttemptSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const user = c.get('user')!;
  const db = c.get('db');
  const { testId } = parsed.data;

  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  const guestInvite = (await db
    .select({ id: guestTestInvites.id })
    .from(guestTestInvites)
    .where(and(eq(guestTestInvites.testId, testId), eq(guestTestInvites.guestUserId, user.id))))[0];

  if (!test || (test.status !== 'published' && !(guestInvite && test.status !== 'archived'))) {
    return apiError(c, 404, 'TEST_NOT_FOUND', 'Test is not available.');
  }

  // Verify assignment
  const assignCond = user.batchId
    ? and(
        eq(testAssignments.testId, testId),
        or(eq(testAssignments.studentId, user.id), eq(testAssignments.batchId, user.batchId)),
      )
    : and(eq(testAssignments.testId, testId), eq(testAssignments.studentId, user.id));

  const assignment = (await db.select().from(testAssignments).where(assignCond))[0];
  if (!assignment) {
    return apiError(c, 403, 'NOT_ASSIGNED', 'You are not assigned to this test.');
  }

  // Check active attempt first
  const existingActive = (await db
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.testId, testId),
        eq(attempts.studentId, user.id),
        or(eq(attempts.status, 'in_progress'), eq(attempts.status, 'paused')),
      ),
    ))[0];

  if (existingActive) {
    // Rotate sessionToken on explicit start/resume to enforce single active session
    const newSessionToken = generateToken(16);
    await db
      .update(attempts)
      .set({ sessionToken: newSessionToken })
      .where(eq(attempts.id, existingActive.id));
    return c.json({ attemptId: existingActive.id, sessionToken: newSessionToken });
  }

  // Strict single-attempt enforcement for all students & guests
  const completed = (await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.testId, testId), eq(attempts.studentId, user.id))))[0];
  if (completed) {
    return apiError(
      c,
      409,
      'ALREADY_ATTEMPTED',
      'You have already attempted this test. A test can only be taken once.',
    );
  }

  const nowIso = new Date().toISOString();
  if (!guestInvite && (nowIso < test.windowStart || nowIso > test.windowEnd)) {
    return apiError(c, 403, 'OUTSIDE_WINDOW', 'This test can only be started within its scheduled window.');
  }

  const attemptId = generateId('att');
  const sessionToken = generateToken(16);

  await db.insert(attempts).values({
    id: attemptId,
    testId,
    studentId: user.id,
    sessionToken,
    status: 'in_progress',
    startedAt: nowIso,
  });
  await db.insert(attemptLiveState).values({
    attemptId,
    testId,
    studentId: user.id,
    questionIndex: 0,
    answeredCount: 0,
    markedCount: 0,
    lastHeartbeatAt: nowIso,
    visibleState: 'visible',
    tabSwitchCount: 0,
    fullscreenExitCount: 0,
    warningsCount: 0,
    updatedAt: nowIso,
  });

  return c.json({ attemptId, sessionToken }, 201);
});

// ---- Fetch attempt state & student-safe questions (NO ANSWER KEYS!) ----
attemptRoutes.get('/:id', async (c) => {
  const attemptId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.studentId, user.id))))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  const test = (await db.select().from(tests).where(eq(tests.id, attempt.testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const remainingSeconds = computeRemainingSeconds(attempt, test.durationMinutes);
  if (
    (attempt.status === 'in_progress' || attempt.status === 'paused') &&
    attempt.status !== 'paused' &&
    remainingSeconds <= 0
  ) {
    await finalizeAndScoreAttempt(db, attempt.id, 'auto_submitted');
    return c.json({ autoSubmitted: true, attemptId: attempt.id });
  }

  const secs = await db
    .select()
    .from(sections)
    .where(eq(sections.testId, test.id))
    .orderBy(asc(sections.sortOrder));

  // STRICT: Never SELECT correctAnswerJson or explanationHtml here!
  const qs = await db
    .select({
      id: questions.id,
      sectionId: questions.sectionId,
      passageGroupId: questions.passageGroupId,
      passageContent: questions.passageContent,
      type: questions.type,
      promptHtml: questions.promptHtml,
      positiveMarks: questions.positiveMarks,
      negativeMarks: questions.negativeMarks,
      topic: questions.topic,
      subtopic: questions.subtopic,
      difficulty: questions.difficulty,
      sortOrder: questions.sortOrder,
    })
    .from(questions)
    .where(eq(questions.testId, test.id))
    .orderBy(asc(questions.sortOrder));

  const qIds = qs.map((q) => q.id);
  // STRICT: Never SELECT isCorrect here!
  const opts = qIds.length
    ? await db
        .select({
          id: options.id,
          questionId: options.questionId,
          label: options.label,
          contentHtml: options.contentHtml,
          sortOrder: options.sortOrder,
        })
        .from(options)
        .where(inArray(options.questionId, qIds))
        .orderBy(asc(options.sortOrder))
    : [];

  const optsByQ = new Map<string, typeof opts>();
  for (const o of opts) {
    const arr = optsByQ.get(o.questionId) ?? [];
    arr.push(o);
    optsByQ.set(o.questionId, arr);
  }

  const resps = await db
    .select()
    .from(responses)
    .where(eq(responses.attemptId, attemptId));

  const studentQuestions = qs.map((q) =>
    toStudentQuestionDTO({ ...q, options: optsByQ.get(q.id) ?? [] }),
  );

  return c.json({
    attempt: {
      id: attempt.id,
      testId: attempt.testId,
      status: attempt.status,
      startedAt: attempt.startedAt,
      extraTimeSeconds: attempt.extraTimeSeconds,
      remainingSeconds,
      sessionToken: attempt.sessionToken,
    },
    test: {
      id: test.id,
      title: test.title,
      instructions: test.instructions,
      category: test.category,
      durationMinutes: test.durationMinutes,
      totalMarks: test.totalMarks,
      tabSwitchLimit: test.tabSwitchLimit,
      autoSubmitOnTabLimit: test.autoSubmitOnTabLimit,
      shuffleQuestions: test.shuffleQuestions,
      shuffleOptions: test.shuffleOptions,
    },
    sections: secs,
    questions: studentQuestions,
    responses: resps.map((r) => ({
      questionId: r.questionId,
      answer: r.answerJson ? JSON.parse(r.answerJson) : null,
      isMarkedForReview: r.isMarkedForReview,
      isVisited: r.isVisited,
      timeSpentSeconds: r.timeSpentSeconds,
    })),
  });
});

// ---- Autosave response ----
attemptRoutes.post('/:id/response', async (c) => {
  const attemptId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = saveResponseSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const user = c.get('user')!;
  const db = c.get('db');

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.studentId, user.id))))[0];

  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');
  if (attempt.status !== 'in_progress') {
    return apiError(c, 409, 'ATTEMPT_LOCKED', `Attempt is ${attempt.status}.`);
  }

  const d = parsed.data;
  const existing = (await db
    .select()
    .from(responses)
    .where(and(eq(responses.attemptId, attemptId), eq(responses.questionId, d.questionId))))[0];

  const answerJson = d.answer === null || d.answer === undefined ? null : JSON.stringify(d.answer);
  const nowIso = new Date().toISOString();

  if (existing) {
    await db
      .update(responses)
      .set({
        answerJson,
        isMarkedForReview: d.isMarkedForReview ?? existing.isMarkedForReview,
        isVisited: d.isVisited ?? true,
        timeSpentSeconds: existing.timeSpentSeconds + d.timeSpentDeltaSeconds,
        updatedAt: nowIso,
      })
      .where(eq(responses.id, existing.id));
  } else {
    await db.insert(responses).values({
      id: generateId('rsp'),
      attemptId,
      questionId: d.questionId,
      answerJson,
      isMarkedForReview: d.isMarkedForReview ?? false,
      isVisited: d.isVisited ?? true,
      timeSpentSeconds: d.timeSpentDeltaSeconds,
      updatedAt: nowIso,
    });
  }

  return c.json({ ok: true, savedAt: nowIso });
});

// ---- Heartbeat + Batched Live Events ----
attemptRoutes.post('/:id/heartbeat', async (c) => {
  const attemptId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = heartbeatSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const user = c.get('user')!;
  const db = c.get('db');
  const d = parsed.data;

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.studentId, user.id))))[0];

  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  if (attempt.sessionToken !== d.sessionToken) {
    return apiError(c, 409, 'SESSION_SUPERSEDED', 'Another session is active for this attempt.');
  }

  const test = (await db.select().from(tests).where(eq(tests.id, attempt.testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const remainingSeconds = computeRemainingSeconds(attempt, test.durationMinutes);
  if (attempt.status === 'in_progress' && remainingSeconds <= 0) {
    await finalizeAndScoreAttempt(db, attemptId, 'auto_submitted');
    return c.json({
      status: 'auto_submitted',
      remainingSeconds: 0,
      command: { forceSubmit: true, reason: 'Time expired' },
    });
  }

  const nowIso = new Date().toISOString();
  const live = (await db
    .select()
    .from(attemptLiveState)
    .where(eq(attemptLiveState.attemptId, attemptId)))[0];

  let tabDelta = 0;
  let fsDelta = 0;
  let warnDelta = 0;
  for (const ev of d.events) {
    if (ev.type === 'tab_hidden') tabDelta++;
    if (ev.type === 'fullscreen_exited') fsDelta++;
    if (ev.type === 'warning_issued') warnDelta++;
  }

  if (live) {
    await db
      .update(attemptLiveState)
      .set({
        currentQuestionId: d.currentQuestionId ?? live.currentQuestionId,
        currentSectionId: d.currentSectionId ?? live.currentSectionId,
        questionIndex: d.questionIndex,
        answeredCount: d.answeredCount,
        markedCount: d.markedCount,
        lastHeartbeatAt: nowIso,
        visibleState: d.visibleState,
        tabSwitchCount: live.tabSwitchCount + tabDelta,
        fullscreenExitCount: live.fullscreenExitCount + fsDelta,
        warningsCount: live.warningsCount + warnDelta,
        updatedAt: nowIso,
      })
      .where(eq(attemptLiveState.attemptId, attemptId));
  }

  if (d.events.length > 0) {
    const eventRows = d.events.map((ev) => ({
      id: generateId('evt'),
      attemptId,
      clientEventId: ev.clientEventId ?? null,
      type: ev.type,
      questionId: ev.questionId ?? null,
      metadataJson: JSON.stringify(ev.metadata ?? {}),
      createdAt: ev.createdAt ?? nowIso,
    }));
    await db.insert(attemptEvents).values(eventRows).onConflictDoNothing();
  }

  // Deliver and clear pending teacher command
  let pendingCommand: Record<string, unknown> | null = null;
  if (attempt.pendingCommandJson) {
    try {
      pendingCommand = JSON.parse(attempt.pendingCommandJson);
    } catch {
      pendingCommand = null;
    }
    await db
      .update(attempts)
      .set({ pendingCommandJson: null })
      .where(eq(attempts.id, attemptId));
  }

  // Auto-submit if tab switch limit exceeded and configured
  const newTabCount = (live?.tabSwitchCount ?? 0) + tabDelta;
  if (
    test.autoSubmitOnTabLimit &&
    attempt.status === 'in_progress' &&
    newTabCount >= test.tabSwitchLimit
  ) {
    await finalizeAndScoreAttempt(db, attemptId, 'auto_submitted');
    return c.json({
      status: 'auto_submitted',
      remainingSeconds: 0,
      command: { forceSubmit: true, reason: 'Tab-switch limit exceeded' },
    });
  }

  return c.json({
    status: attempt.status,
    remainingSeconds,
    extraTimeSeconds: attempt.extraTimeSeconds,
    command: pendingCommand,
  });
});

// ---- Submit attempt ----
attemptRoutes.post('/:id/submit', async (c) => {
  const attemptId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');
  const body = await c.req.json().catch(() => ({}));
  const isDisqualified = body?.reason === 'tab_switch_disqualified';
  const finalStatus = isDisqualified
    ? 'force_submitted'
    : body?.auto === true
      ? 'auto_submitted'
      : 'submitted';

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.studentId, user.id))))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  if (isDisqualified) {
    await db
      .update(attempts)
      .set({ teacherNote: 'Disqualified: switched tab/window after 2 warnings.' })
      .where(eq(attempts.id, attemptId));
  }

  await db.insert(attemptEvents).values({
    id: generateId('evt'),
    attemptId,
    type: finalStatus,
    metadataJson: JSON.stringify({ reason: body?.reason ?? (body?.auto ? 'time_expired' : 'manual') }),
    createdAt: new Date().toISOString(),
  });

  const summary = await finalizeAndScoreAttempt(db, attemptId, finalStatus);
  return c.json({ ok: true, status: finalStatus, summary });
});

// ---- View result (strictly checks result publication & showSolutions flag) ----
attemptRoutes.get('/:id/result', async (c) => {
  const attemptId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const attempt = (await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.studentId, user.id))))[0];
  if (!attempt) return apiError(c, 404, 'NOT_FOUND', 'Attempt not found.');

  if (attempt.status === 'in_progress' || attempt.status === 'paused') {
    return apiError(c, 403, 'ATTEMPT_ACTIVE', 'Results are not available while the attempt is in progress.');
  }

  const test = (await db.select().from(tests).where(eq(tests.id, attempt.testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const result = (await db
    .select()
    .from(results)
    .where(eq(results.attemptId, attemptId)))[0];
  if (!result) return apiError(c, 404, 'RESULT_NOT_READY', 'Result is still being processed.');

  const nowIso = new Date().toISOString();
  const canViewResult =
    Boolean(result.publishedAt) ||
    test.resultsPublished ||
    test.showResultMode === 'immediate' ||
    (test.showResultMode === 'after_window' && nowIso >= test.windowEnd);

  if (!canViewResult) {
    return c.json({
      published: false,
      message: 'Results will be released by your teacher after evaluation.',
      test: { id: test.id, title: test.title, category: test.category },
    });
  }

  const canViewSolutions = test.showSolutions && nowIso >= test.windowEnd ? true : test.showSolutions && test.showResultMode === 'immediate';

  const secs = await db
    .select()
    .from(sections)
    .where(eq(sections.testId, test.id))
    .orderBy(asc(sections.sortOrder));

  const resps = await db
    .select()
    .from(responses)
    .where(eq(responses.attemptId, attemptId));
  const respMap = new Map(resps.map((r) => [r.questionId, r]));

  let reviewQuestions: any[] = [];
  if (canViewSolutions) {
    const qs = await db
      .select()
      .from(questions)
      .where(eq(questions.testId, test.id))
      .orderBy(asc(questions.sortOrder));
    const qIds = qs.map((q) => q.id);
    const opts = qIds.length
      ? await db
          .select()
          .from(options)
          .where(inArray(options.questionId, qIds))
          .orderBy(asc(options.sortOrder))
      : [];
    const optsByQ = new Map<string, typeof opts>();
    for (const o of opts) {
      const arr = optsByQ.get(o.questionId) ?? [];
      arr.push(o);
      optsByQ.set(o.questionId, arr);
    }

    const summary = scoreAttempt(
      qs.map((q) => ({
        id: q.id,
        sectionId: q.sectionId,
        type: q.type,
        positiveMarks: q.positiveMarks,
        negativeMarks: q.negativeMarks,
        correctAnswerJson: q.correctAnswerJson,
        topic: q.topic,
        options: (optsByQ.get(q.id) ?? []).map((o) => ({
          id: o.id,
          label: o.label,
          isCorrect: o.isCorrect,
        })),
      })),
      resps.map((r) => ({
        questionId: r.questionId,
        answerJson: r.answerJson,
        timeSpentSeconds: r.timeSpentSeconds,
        manualMarksAwarded: r.manualMarksAwarded,
      })),
    );
    const evalMap = new Map(summary.evaluations.map((e) => [e.questionId, e]));

    reviewQuestions = qs.map((q) => {
      const r = respMap.get(q.id);
      const ev = evalMap.get(q.id);
      const qOpts = optsByQ.get(q.id) ?? [];
      return {
        id: q.id,
        sectionId: q.sectionId,
        type: q.type,
        passageContent: q.passageContent,
        promptHtml: q.promptHtml,
        positiveMarks: q.positiveMarks,
        negativeMarks: q.negativeMarks,
        topic: q.topic,
        difficulty: q.difficulty,
        options: qOpts,
        correctAnswer: JSON.parse(q.correctAnswerJson || 'null'),
        explanationHtml: q.explanationHtml,
        studentAnswer: r?.answerJson ? JSON.parse(r.answerJson) : null,
        timeSpentSeconds: r?.timeSpentSeconds ?? 0,
        status: ev?.status ?? 'unattempted',
        marksAwarded: ev?.marksAwarded ?? 0,
      };
    });
  }

  return c.json({
    published: true,
    showSolutions: canViewSolutions,
    test: {
      id: test.id,
      title: test.title,
      category: test.category,
      durationMinutes: test.durationMinutes,
      totalMarks: test.totalMarks,
    },
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
    },
    result: {
      ...result,
      sectionBreakdown: JSON.parse(result.sectionBreakdownJson),
      topicBreakdown: JSON.parse(result.topicBreakdownJson),
    },
    sections: secs,
    questions: reviewQuestions,
  });
});
