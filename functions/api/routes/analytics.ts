import { Hono } from 'hono';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  attendanceRecords,
  attempts,
  batches,
  options,
  questions,
  responses,
  results,
  studentProfiles,
  tests,
  users,
} from '../../../db/schema.ts';
import { manualGradeSchema } from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';
import { finalizeAndScoreAttempt } from './attempts.ts';

export const analyticsRoutes = new Hono<AppEnv>();
export const adminResultsRoutes = new Hono<AppEnv>();

analyticsRoutes.use('*', authenticate);
adminResultsRoutes.use('*', authenticate, requireRole('ADMIN'));

// ---- Admin Overview Dashboard ----
analyticsRoutes.get('/admin-overview', requireRole('ADMIN'), async (c) => {
  const db = c.get('db');
  const nowIso = new Date().toISOString();
  const batchIdFilter = (c.req.query('batchId') ?? '').trim();
  const testIdFilter = (c.req.query('testId') ?? '').trim();

  const totalStudentsRow = (await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, 'STUDENT'), eq(users.status, 'active'), eq(users.isGuest, false))))[0];

  const activeBatchesRow = (await db
    .select({ count: sql<number>`count(*)::int` })
    .from(batches)
    .where(eq(batches.isActive, true)))[0];

  const testsCreatedRow = (await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tests))[0];

  const runningTests = await db
    .select({
      id: tests.id,
      title: tests.title,
      category: tests.category,
      windowEnd: tests.windowEnd,
      activeCount: sql<number>`(SELECT count(*)::int FROM attempts WHERE test_id = ${tests.id} AND status IN ('in_progress', 'paused'))`,
    })
    .from(tests)
    .where(
      and(
        eq(tests.status, 'published'),
        or(
          sql`${tests.windowStart} <= ${nowIso} AND ${tests.windowEnd} >= ${nowIso}`,
          sql`EXISTS (SELECT 1 FROM attempts WHERE test_id = ${tests.id} AND status IN ('in_progress', 'paused'))`,
        ),
      ),
    );

  const allAtt = await db.select({ status: attendanceRecords.status }).from(attendanceRecords);
  const attPresent = allAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
  const avgAttendancePct = allAtt.length > 0 ? Number(((attPresent / allAtt.length) * 100).toFixed(1)) : 100;

  const [batchOptions, testOptions, allResults] = await Promise.all([
    db
      .select({ id: batches.id, name: batches.name })
      .from(batches)
      .where(eq(batches.isActive, true))
      .orderBy(asc(batches.name)),
    db
      .select({ id: tests.id, title: tests.title, cutoffMarks: tests.cutoffMarks, totalMarks: tests.totalMarks })
      .from(tests)
      .orderBy(desc(tests.createdAt)),
    db
      .select({
        testId: results.testId,
        testTitle: tests.title,
        cutoffMarks: tests.cutoffMarks,
        studentId: results.studentId,
        studentName: users.fullName,
        totalScore: results.totalScore,
        maxScore: results.maxScore,
        accuracyPct: results.accuracyPct,
        batchId: studentProfiles.batchId,
        batchName: batches.name,
      })
      .from(results)
      .innerJoin(tests, eq(results.testId, tests.id))
      .innerJoin(users, eq(results.studentId, users.id))
      .leftJoin(studentProfiles, eq(results.studentId, studentProfiles.userId))
      .leftJoin(batches, eq(studentProfiles.batchId, batches.id)),
  ]);

  const avgScorePct =
    allResults.length > 0
      ? Number(
          (
            allResults.reduce((s, r) => s + (r.maxScore > 0 ? (r.totalScore / r.maxScore) * 100 : 0), 0) /
            allResults.length
          ).toFixed(1),
        )
      : 0;

  // Apply Batch & Test filters for the two overview charts
  const filteredResults = allResults.filter((r) => {
    if (batchIdFilter && r.batchId !== batchIdFilter) return false;
    if (testIdFilter && r.testId !== testIdFilter) return false;
    return true;
  });

  // 1. Cutoff breakdown (Above, On, Below)
  let aboveCount = 0;
  let onCount = 0;
  let belowCount = 0;
  let noCutoffCount = 0;

  for (const r of filteredResults) {
    if (r.cutoffMarks === null || r.cutoffMarks === undefined) {
      noCutoffCount++;
    } else if (r.totalScore > r.cutoffMarks) {
      aboveCount++;
    } else if (r.totalScore === r.cutoffMarks) {
      onCount++;
    } else {
      belowCount++;
    }
  }

  const cutoffBreakdown = [
    { category: 'Above Cutoff', count: aboveCount, fill: '#10b981' },
    { category: 'On Cutoff', count: onCount, fill: '#f59e0b' },
    { category: 'Below Cutoff', count: belowCount, fill: '#ef4444' },
  ];

  const selectedTestObj = testIdFilter ? testOptions.find((t) => t.id === testIdFilter) ?? null : null;

  // 2. Student Performance (toppers & student marks)
  let studentPerformance: Array<{
    studentName: string;
    batchName: string;
    score: number;
    maxScore: number;
    pct: number;
    isTopper: boolean;
  }> = [];

  if (testIdFilter) {
    const sorted = [...filteredResults].sort((a, b) => b.totalScore - a.totalScore).slice(0, 12);
    const topScore = sorted[0]?.totalScore ?? 0;
    studentPerformance = sorted.map((r) => ({
      studentName: r.studentName,
      batchName: r.batchName ?? 'Unassigned',
      score: Number(r.totalScore.toFixed(1)),
      maxScore: r.maxScore,
      pct: r.maxScore > 0 ? Number(((r.totalScore / r.maxScore) * 100).toFixed(1)) : 0,
      isTopper: r.totalScore === topScore && topScore > 0,
    }));
  } else {
    const byStudent = new Map<
      string,
      { studentName: string; batchName: string; sumScore: number; sumMax: number; sumPct: number; count: number }
    >();
    for (const r of filteredResults) {
      const cur = byStudent.get(r.studentId) ?? {
        studentName: r.studentName,
        batchName: r.batchName ?? 'Unassigned',
        sumScore: 0,
        sumMax: 0,
        sumPct: 0,
        count: 0,
      };
      cur.sumScore += r.totalScore;
      cur.sumMax += r.maxScore;
      cur.sumPct += r.maxScore > 0 ? (r.totalScore / r.maxScore) * 100 : 0;
      cur.count++;
      byStudent.set(r.studentId, cur);
    }
    const aggregated = Array.from(byStudent.values())
      .map((s) => ({
        studentName: s.studentName,
        batchName: s.batchName,
        score: Number((s.sumScore / s.count).toFixed(1)),
        maxScore: Number((s.sumMax / s.count).toFixed(1)),
        pct: Number((s.sumPct / s.count).toFixed(1)),
      }))
      .sort((a, b) => b.pct - a.pct || b.score - a.score)
      .slice(0, 12);
    const topPct = aggregated[0]?.pct ?? 0;
    studentPerformance = aggregated.map((s) => ({
      ...s,
      isTopper: s.pct === topPct && topPct > 0,
    }));
  }

  const topper = studentPerformance[0] ?? null;

  return c.json({
    stats: {
      totalStudents: totalStudentsRow?.count ?? 0,
      activeBatches: activeBatchesRow?.count ?? 0,
      testsCreated: testsCreatedRow?.count ?? 0,
      testsRunningNow: runningTests.length,
      avgAttendancePct,
      avgScorePct,
    },
    runningTests,
    batches: batchOptions,
    tests: testOptions,
    cutoffBreakdown,
    cutoffSummary: {
      totalEvaluated: aboveCount + onCount + belowCount,
      aboveCount,
      onCount,
      belowCount,
      noCutoffCount,
      selectedTestCutoff: selectedTestObj?.cutoffMarks ?? null,
      selectedTestTitle: selectedTestObj?.title ?? null,
    },
    studentPerformance,
    topper,
  });
});

// ---- Student Overview Dashboard (Performance, Score Trend, Weak Topics) ----
analyticsRoutes.get('/student-overview', requireRole('STUDENT'), async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  const studentResults = await db
    .select({
      id: results.id,
      attemptId: results.attemptId,
      testId: results.testId,
      testTitle: tests.title,
      category: tests.category,
      cutoffMarks: tests.cutoffMarks,
      totalScore: results.totalScore,
      maxScore: results.maxScore,
      accuracyPct: results.accuracyPct,
      rank: results.rank,
      percentile: results.percentile,
      topicBreakdownJson: results.topicBreakdownJson,
      computedAt: results.computedAt,
    })
    .from(results)
    .innerJoin(tests, eq(results.testId, tests.id))
    .where(eq(results.studentId, user.id))
    .orderBy(asc(results.computedAt));

  // Weak-topic aggregation across tests
  const topicAgg = new Map<string, { topic: string; correct: number; incorrect: number; unattempted: number }>();
  for (const res of studentResults) {
    const topics: Array<{ topic: string; correct: number; incorrect: number; unattempted: number }> = JSON.parse(
      res.topicBreakdownJson || '[]',
    );
    for (const t of topics) {
      const cur = topicAgg.get(t.topic) ?? { topic: t.topic, correct: 0, incorrect: 0, unattempted: 0 };
      cur.correct += t.correct;
      cur.incorrect += t.incorrect;
      cur.unattempted += t.unattempted;
      topicAgg.set(t.topic, cur);
    }
  }

  const weakTopics = Array.from(topicAgg.values())
    .map((t) => {
      const att = t.correct + t.incorrect;
      const accuracyPct = att > 0 ? Number(((t.correct / att) * 100).toFixed(1)) : 0;
      return { ...t, accuracyPct };
    })
    .sort((a, b) => a.accuracyPct - b.accuracyPct);

  const withPassStatus = studentResults.map((r) => ({
    ...r,
    passed: r.cutoffMarks !== null && r.cutoffMarks !== undefined ? r.totalScore >= r.cutoffMarks : null,
  }));

  const latest = withPassStatus[withPassStatus.length - 1] ?? null;

  return c.json({
    latestResult: latest,
    recentResults: [...withPassStatus].reverse().slice(0, 8).map((r) => ({
      attemptId: r.attemptId,
      testId: r.testId,
      testTitle: r.testTitle,
      category: r.category,
      totalScore: r.totalScore,
      maxScore: r.maxScore,
      cutoffMarks: r.cutoffMarks,
      passed: r.passed,
      rank: r.rank,
      percentile: r.percentile,
      computedAt: r.computedAt,
    })),
    scoreTrend: withPassStatus.map((r) => ({
      testTitle: r.testTitle,
      score: r.totalScore,
      maxScore: r.maxScore,
      cutoffMarks: r.cutoffMarks,
      passed: r.passed,
      pct: r.maxScore > 0 ? Number(((r.totalScore / r.maxScore) * 100).toFixed(1)) : 0,
      percentile: r.percentile ?? 0,
    })),
    weakTopics,
  });
});

// ---- Leaderboard ----
analyticsRoutes.get('/leaderboard', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const testId = (c.req.query('testId') ?? '').trim();
  const batchId = (c.req.query('batchId') ?? '').trim();

  if (testId) {
    const rows = await db
      .select({
        studentId: results.studentId,
        fullName: users.fullName,
        username: users.username,
        batchName: batches.name,
        totalScore: results.totalScore,
        maxScore: results.maxScore,
        accuracyPct: results.accuracyPct,
        rank: results.rank,
        percentile: results.percentile,
      })
      .from(results)
      .innerJoin(users, eq(results.studentId, users.id))
      .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
      .where(
        batchId
          ? and(eq(results.testId, testId), eq(studentProfiles.batchId, batchId))
          : eq(results.testId, testId),
      )
      .orderBy(desc(results.totalScore))
      .limit(50);

    return c.json({
      entries: rows.map((r, idx) => ({
        ...r,
        rank: idx + 1,
        isSelf: r.studentId === user.id,
      })),
    });
  }

  // Overall average leaderboard
  const rows = await db
    .select({
      studentId: results.studentId,
      fullName: users.fullName,
      batchName: batches.name,
      avgScorePct: sql<number>`round((avg(case when ${results.maxScore} > 0 then (${results.totalScore} * 100.0 / ${results.maxScore}) else 0 end))::numeric, 1)::float`,
      testsTaken: sql<number>`count(*)::int`,
      avgAccuracy: sql<number>`round((avg(${results.accuracyPct}))::numeric, 1)::float`,
    })
    .from(results)
    .innerJoin(users, eq(results.studentId, users.id))
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(batchId ? eq(studentProfiles.batchId, batchId) : undefined)
    .groupBy(results.studentId, users.fullName, batches.name)
    .orderBy(desc(sql`avg(case when ${results.maxScore} > 0 then (${results.totalScore} * 100.0 / ${results.maxScore}) else 0 end)`))
    .limit(50);

  return c.json({
    entries: rows.map((r, idx) => ({
      ...r,
      rank: idx + 1,
      isSelf: r.studentId === user.id,
    })),
  });
});

// ---- Admin Test Results & Question Analysis ----
adminResultsRoutes.get('/tests/:id/results', async (c) => {
  const testId = c.req.param('id');
  const db = c.get('db');

  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const rankTable = await db
    .select({
      resultId: results.id,
      attemptId: results.attemptId,
      studentId: results.studentId,
      fullName: users.fullName,
      username: users.username,
      batchName: batches.name,
      totalScore: results.totalScore,
      maxScore: results.maxScore,
      accuracyPct: results.accuracyPct,
      correctCount: results.correctCount,
      incorrectCount: results.incorrectCount,
      unattemptedCount: results.unattemptedCount,
      rank: results.rank,
      percentile: results.percentile,
      needsManualGrading: results.needsManualGrading,
      publishedAt: results.publishedAt,
    })
    .from(results)
    .innerJoin(users, eq(results.studentId, users.id))
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(eq(results.testId, testId))
    .orderBy(asc(results.rank));

  const qs = await db
    .select()
    .from(questions)
    .where(eq(questions.testId, testId))
    .orderBy(asc(questions.sortOrder));

  const qIds = qs.map((q) => q.id);
  const opts = qIds.length
    ? await db.select().from(options).where(inArray(options.questionId, qIds))
    : [];
  const optsByQ = new Map<string, typeof opts>();
  for (const o of opts) {
    const arr = optsByQ.get(o.questionId) ?? [];
    arr.push(o);
    optsByQ.set(o.questionId, arr);
  }

  const attemptIds = rankTable.map((r) => r.attemptId);
  const allResps = attemptIds.length
    ? await db.select().from(responses).where(inArray(responses.attemptId, attemptIds))
    : [];

  // Subjective responses awaiting manual grade
  const subjectivePending = allResps
    .filter((r) => {
      const q = qs.find((qq) => qq.id === r.questionId);
      return q?.type === 'long_answer' && r.answerJson && r.answerJson !== 'null';
    })
    .map((r) => {
      const row = rankTable.find((rt) => rt.attemptId === r.attemptId);
      const q = qs.find((qq) => qq.id === r.questionId);
      return {
        responseId: r.id,
        attemptId: r.attemptId,
        studentName: row?.fullName ?? 'Student',
        questionPrompt: q?.promptHtml ?? '',
        maxMarks: q?.positiveMarks ?? 3,
        answer: r.answerJson ? JSON.parse(r.answerJson) : '',
        manualMarksAwarded: r.manualMarksAwarded,
      };
    });

  // Question-wise accuracy & skip rates
  const questionStats = qs.map((q, idx) => {
    const qResps = allResps.filter((r) => r.questionId === q.id);
    const totalAttempts = Math.max(1, rankTable.length);
    let skipped = 0;
    let correct = 0;
    const correctIds = (optsByQ.get(q.id) ?? []).filter((o) => o.isCorrect).map((o) => o.id);

    for (const r of qResps) {
      const ans = r.answerJson ? JSON.parse(r.answerJson) : null;
      if (ans === null || ans === '' || (Array.isArray(ans) && ans.length === 0)) {
        skipped++;
      } else if (correctIds.length > 0 && correctIds.includes(String(ans))) {
        correct++;
      }
    }
    const unrecordedSkips = Math.max(0, totalAttempts - qResps.length);
    skipped += unrecordedSkips;

    return {
      questionId: q.id,
      qNum: idx + 1,
      topic: q.topic,
      type: q.type,
      difficulty: q.difficulty,
      correctPct: Number(((correct / totalAttempts) * 100).toFixed(1)),
      skippedPct: Number(((skipped / totalAttempts) * 100).toFixed(1)),
    };
  });

  return c.json({ test, rankTable, questionStats, subjectivePending });
});

adminResultsRoutes.patch('/responses/:id/grade', async (c) => {
  const responseId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = manualGradeSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const resp = (await db.select().from(responses).where(eq(responses.id, responseId)))[0];
  if (!resp) return apiError(c, 404, 'NOT_FOUND', 'Response not found.');

  await db
    .update(responses)
    .set({ manualMarksAwarded: parsed.data.marksAwarded })
    .where(eq(responses.id, responseId));

  const att = (await db.select().from(attempts).where(eq(attempts.id, resp.attemptId)))[0];
  if (att) {
    await finalizeAndScoreAttempt(
      db,
      att.id,
      att.status === 'force_submitted' ? 'force_submitted' : 'submitted',
    );
  }

  return c.json({ ok: true });
});

adminResultsRoutes.post('/tests/:id/publish-results', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const publish = body?.publish !== false;
  const db = c.get('db');
  const nowIso = new Date().toISOString();

  await db
    .update(tests)
    .set({ resultsPublished: publish, updatedAt: nowIso })
    .where(eq(tests.id, testId));

  await db
    .update(results)
    .set({ publishedAt: publish ? nowIso : null })
    .where(eq(results.testId, testId));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: publish ? 'RESULTS_PUBLISHED' : 'RESULTS_UNPUBLISHED',
    entityType: 'test',
    entityId: testId,
  });

  return c.json({ ok: true, published: publish });
});

adminResultsRoutes.get('/tests/:id/results/export', async (c) => {
  const testId = c.req.param('id');
  const db = c.get('db');
  const rows = await db
    .select({
      rank: results.rank,
      fullName: users.fullName,
      username: users.username,
      batchName: batches.name,
      totalScore: results.totalScore,
      maxScore: results.maxScore,
      accuracyPct: results.accuracyPct,
      percentile: results.percentile,
      correctCount: results.correctCount,
      incorrectCount: results.incorrectCount,
      unattemptedCount: results.unattemptedCount,
    })
    .from(results)
    .innerJoin(users, eq(results.studentId, users.id))
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(eq(results.testId, testId))
    .orderBy(asc(results.rank));

  const lines = [
    'Rank,Full Name,Username,Batch,Score,Max Score,Accuracy %,Percentile,Correct,Incorrect,Unattempted',
    ...rows.map(
      (r) =>
        `${r.rank ?? ''},"${r.fullName}",${r.username},"${r.batchName ?? ''}",${r.totalScore},${r.maxScore},${r.accuracyPct},${r.percentile ?? ''},${r.correctCount},${r.incorrectCount},${r.unattemptedCount}`,
    ),
  ];
  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="test-${testId}-results.csv"`,
    },
  });
});
