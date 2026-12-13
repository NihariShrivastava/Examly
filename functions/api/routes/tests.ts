import { Hono } from 'hono';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import {
  options,
  questionBank,
  questions,
  sections,
  studentProfiles,
  testAssignments,
  testRepositoryFiles,
  tests,
  users,
} from '../../../db/schema.ts';
import {
  assignTestSchema,
  importDocxTestSchema,
  questionInputSchema,
  sectionInputSchema,
  testInputSchema,
} from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { notifyUsersBatch } from '../lib/notifications.ts';
import { deleteStorageObject } from '../lib/storage.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppDB, AppEnv } from '../types.ts';

export const testRoutes = new Hono<AppEnv>();
export const questionBankRoutes = new Hono<AppEnv>();

testRoutes.use('*', authenticate, requireRole('ADMIN'));
questionBankRoutes.use('*', authenticate, requireRole('ADMIN'));

async function recomputeTestTotalMarks(db: AppDB, testId: string) {
  const row = (await db
    .select({ total: sql<number>`coalesce(sum(${questions.positiveMarks}), 0)` })
    .from(questions)
    .where(eq(questions.testId, testId)))[0];
  await db
    .update(tests)
    .set({ totalMarks: row?.total ?? 0, updatedAt: new Date().toISOString() })
    .where(eq(tests.id, testId));
}

// ---- Question Bank ----
questionBankRoutes.get('/', async (c) => {
  const db = c.get('db');
  const search = (c.req.query('search') ?? '').trim();
  const topic = (c.req.query('topic') ?? '').trim();
  const difficulty = (c.req.query('difficulty') ?? '').trim();
  const page = Math.max(1, Number(c.req.query('page') ?? 1));
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 30)));

  const conds = [];
  if (topic) conds.push(eq(questionBank.topic, topic));
  if (difficulty === 'easy' || difficulty === 'medium' || difficulty === 'hard') {
    conds.push(eq(questionBank.difficulty, difficulty));
  }
  if (search) {
    const q = `%${search}%`;
    conds.push(or(ilike(questionBank.promptHtml, q), ilike(questionBank.topic, q), ilike(questionBank.subtopic, q)));
  }

  const where = conds.length > 0 ? and(...conds) : undefined;
  const rows = await db
    .select()
    .from(questionBank)
    .where(where)
    .orderBy(desc(questionBank.createdAt))
    .limit(limit)
    .offset((page - 1) * limit);

  return c.json({ items: rows });
});

questionBankRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = questionInputSchema.omit({ sectionId: true }).safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const id = generateId('qb');
  const d = parsed.data;
  await db.insert(questionBank).values({
    id,
    type: d.type,
    promptHtml: d.promptHtml,
    passageContent: d.passageContent ?? null,
    optionsJson: JSON.stringify(d.options ?? []),
    correctAnswerJson: d.correctAnswerJson ?? 'null',
    explanationHtml: d.explanationHtml ?? '',
    positiveMarks: d.positiveMarks,
    negativeMarks: d.negativeMarks,
    topic: d.topic,
    subtopic: d.subtopic,
    difficulty: d.difficulty,
    createdBy: c.get('user')!.id,
  });

  return c.json({ id }, 201);
});

questionBankRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  await db.delete(questionBank).where(eq(questionBank.id, id));
  return c.json({ ok: true });
});

// ---- Test File Repository (.docx / .pdf) ----
testRoutes.get('/repo', async (c) => {
  const db = c.get('db');
  const rows = await db
    .select()
    .from(testRepositoryFiles)
    .orderBy(desc(testRepositoryFiles.createdAt));
  return c.json({ files: rows });
});

testRoutes.post('/repo', async (c) => {
  const body = await c.req.json().catch(() => null);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : '';
  const fileType = body?.fileType === 'pdf' ? 'pdf' : 'docx';
  const r2Key = typeof body?.r2Key === 'string' ? body.r2Key.trim() : '';
  const fileSize = Number(body?.fileSize ?? 0);
  const category = typeof body?.category === 'string' && body.category.trim() ? body.category.trim() : 'Mixed';
  const questionCount = Number(body?.questionCount ?? 0);

  if (!title || !fileName || !r2Key) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'title, fileName, and r2Key are required.');
  }

  const db = c.get('db');
  const actor = c.get('user')!;
  const id = generateId('repo');

  await db.insert(testRepositoryFiles).values({
    id,
    title,
    fileName,
    fileType,
    r2Key,
    fileSize,
    category,
    questionCount,
    uploadedBy: actor.id,
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'TEST_REPO_UPLOADED',
    entityType: 'test_repository',
    entityId: id,
    details: { fileName, fileType, questionCount },
  });

  return c.json({ id }, 201);
});

testRoutes.delete('/repo/:repoId', async (c) => {
  const repoId = c.req.param('repoId');
  const db = c.get('db');
  const existing = (await db
    .select()
    .from(testRepositoryFiles)
    .where(eq(testRepositoryFiles.id, repoId)))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Repository file not found.');

  if (existing.r2Key) {
    await deleteStorageObject(c.env, existing.r2Key).catch(() => {});
  }
  await db.delete(testRepositoryFiles).where(eq(testRepositoryFiles.id, repoId));
  return c.json({ ok: true });
});

// ---- Tests CRUD ----
testRoutes.get('/', async (c) => {
  const db = c.get('db');
  const status = (c.req.query('status') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const conds = [];
  if (status === 'draft' || status === 'published' || status === 'archived') {
    conds.push(eq(tests.status, status));
  }
  if (category) {
    conds.push(eq(tests.category, category as 'Quant'));
  }

  const rows = await db
    .select({
      id: tests.id,
      title: tests.title,
      description: tests.description,
      category: tests.category,
      durationMinutes: tests.durationMinutes,
      totalMarks: tests.totalMarks,
      status: tests.status,
      windowStart: tests.windowStart,
      windowEnd: tests.windowEnd,
      resultsPublished: tests.resultsPublished,
      createdAt: tests.createdAt,
      questionCount: sql<number>`(SELECT count(*)::int FROM questions WHERE test_id = ${tests.id})`,
      assignmentCount: sql<number>`(SELECT count(*)::int FROM test_assignments WHERE test_id = ${tests.id})`,
      activeAttempts: sql<number>`(SELECT count(*)::int FROM attempts WHERE test_id = ${tests.id} AND status IN ('in_progress', 'paused'))`,
    })
    .from(tests)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(tests.createdAt));

  return c.json({ tests: rows });
});

testRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = testInputSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const testId = generateId('tst');
  const defaultSecId = generateId('sec');
  const d = parsed.data;

  await db.insert(tests).values({
    id: testId,
    title: d.title,
    description: d.description,
    instructions: d.instructions,
    category: d.category,
    durationMinutes: d.durationMinutes,
    totalMarks: 0,
    cutoffMarks: d.cutoffMarks ?? null,
    status: 'draft',
    windowStart: d.windowStart,
    windowEnd: d.windowEnd,
    shuffleQuestions: d.shuffleQuestions,
    shuffleOptions: d.shuffleOptions,
    singleAttempt: d.singleAttempt,
    showResultMode: d.showResultMode,
    showSolutions: d.showSolutions,
    resultsPublished: d.showResultMode === 'immediate',
    tabSwitchLimit: d.tabSwitchLimit,
    autoSubmitOnTabLimit: d.autoSubmitOnTabLimit,
    createdBy: actor.id,
  });
  await db.insert(sections).values({
    id: defaultSecId,
    testId,
    title: d.category === 'Full Mock' ? 'VARC' : 'Section 1',
    description: '',
    timeLimitMinutes: null,
    sortOrder: 0,
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'TEST_CREATED',
    entityType: 'test',
    entityId: testId,
    details: { title: d.title },
  });

  return c.json({ id: testId, defaultSectionId: defaultSecId }, 201);
});

testRoutes.post('/import-docx', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = importDocxTestSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const { test: t, sectionTitle, questions: qs } = parsed.data;

  const testId = generateId('tst');
  const totalMarks = qs.reduce((sum, q) => sum + q.positiveMarks, 0);

  // Auto-create sections in order of appearance from imported questions
  const sectionIdByTitle = new Map<string, string>();
  const sectionRows: Array<{ id: string; testId: string; title: string; description: string; sortOrder: number }> = [];
  for (const q of qs) {
    const title = (q.sectionTitle || sectionTitle).trim() || sectionTitle;
    if (!sectionIdByTitle.has(title)) {
      const id = generateId('sec');
      sectionIdByTitle.set(title, id);
      sectionRows.push({
        id,
        testId,
        title,
        description: '',
        sortOrder: sectionRows.length,
      });
    }
  }

  const stmts: any[] = [
    db.insert(tests).values({
      id: testId,
      title: t.title,
      description: t.description,
      instructions: t.instructions,
      category: t.category,
      durationMinutes: t.durationMinutes,
      totalMarks,
      status: 'draft',
      windowStart: t.windowStart,
      windowEnd: t.windowEnd,
      shuffleQuestions: t.shuffleQuestions,
      shuffleOptions: t.shuffleOptions,
      singleAttempt: t.singleAttempt,
      showResultMode: t.showResultMode,
      showSolutions: t.showSolutions,
      resultsPublished: t.showResultMode === 'immediate',
      tabSwitchLimit: t.tabSwitchLimit,
      autoSubmitOnTabLimit: t.autoSubmitOnTabLimit,
      createdBy: actor.id,
    }),
    ...sectionRows.map((sec) => db.insert(sections).values(sec)),
  ];

  qs.forEach((q, idx) => {
    const qId = generateId('que');
    const secId = sectionIdByTitle.get((q.sectionTitle || sectionTitle).trim() || sectionTitle) ?? sectionRows[0].id;
    stmts.push(
      db.insert(questions).values({
        id: qId,
        testId,
        sectionId: secId,
        passageGroupId: q.passageGroupId ?? null,
        passageContent: q.passageContent ?? null,
        type: q.type,
        promptHtml: q.promptHtml,
        positiveMarks: q.positiveMarks,
        negativeMarks: q.negativeMarks,
        correctAnswerJson: q.correctAnswerJson,
        explanationHtml: q.explanationHtml,
        topic: q.topic,
        subtopic: q.subtopic,
        difficulty: q.difficulty,
        sortOrder: idx,
      }),
    );

    (q.options ?? []).forEach((opt, optIdx) => {
      stmts.push(
        db.insert(options).values({
          id: generateId('opt'),
          questionId: qId,
          label: opt.label,
          contentHtml: opt.contentHtml,
          isCorrect: opt.isCorrect,
          sortOrder: optIdx,
        }),
      );
    });
  });

  for (const stmt of stmts) {
    await stmt;
  }

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'TEST_IMPORTED_DOCX',
    entityType: 'test',
    entityId: testId,
    details: { title: t.title, questionCount: qs.length },
  });

  return c.json({ id: testId, questionCount: qs.length }, 201);
});

testRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  const test = (await db.select().from(tests).where(eq(tests.id, id)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const secs = await db
    .select()
    .from(sections)
    .where(eq(sections.testId, id))
    .orderBy(asc(sections.sortOrder));

  const qs = await db
    .select()
    .from(questions)
    .where(eq(questions.testId, id))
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

  return c.json({
    test,
    sections: secs,
    questions: qs.map((q) => ({ ...q, options: optsByQ.get(q.id) ?? [] })),
  });
});

testRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = testInputSchema.partial().safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const existing = (await db.select().from(tests).where(eq(tests.id, id)))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  const d = parsed.data;
  await db
    .update(tests)
    .set({
      ...d,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(tests.id, id));

  return c.json({ ok: true });
});

testRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  await db.delete(tests).where(eq(tests.id, id));
  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'TEST_DELETED',
    entityType: 'test',
    entityId: id,
  });
  return c.json({ ok: true });
});

testRoutes.post('/:id/publish', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  const status = body?.status === 'draft' || body?.status === 'archived' ? body.status : 'published';
  const db = c.get('db');

  await db
    .update(tests)
    .set({ status, updatedAt: new Date().toISOString() })
    .where(eq(tests.id, id));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'TEST_STATUS_CHANGED',
    entityType: 'test',
    entityId: id,
    details: { status },
  });

  return c.json({ ok: true, status });
});

// ---- Sections ----
testRoutes.post('/:id/sections', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = sectionInputSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const id = generateId('sec');
  await db.insert(sections).values({
    id,
    testId,
    title: parsed.data.title,
    description: parsed.data.description,
    timeLimitMinutes: parsed.data.timeLimitMinutes ?? null,
    sortOrder: parsed.data.sortOrder,
  });
  return c.json({ id }, 201);
});

testRoutes.patch('/:id/sections/reorder', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const items: Array<{ id: string; sortOrder: number; title?: string; timeLimitMinutes?: number | null }> =
    Array.isArray(body?.sections) ? body.sections : [];
  const db = c.get('db');

  for (const s of items) {
    await db
      .update(sections)
      .set({
        sortOrder: s.sortOrder,
        ...(s.title ? { title: s.title } : {}),
        ...(s.timeLimitMinutes !== undefined ? { timeLimitMinutes: s.timeLimitMinutes } : {}),
      })
      .where(and(eq(sections.id, s.id), eq(sections.testId, testId)));
  }
  return c.json({ ok: true });
});

testRoutes.delete('/:id/sections/:secId', async (c) => {
  const testId = c.req.param('id');
  const secId = c.req.param('secId');
  const db = c.get('db');
  await db.delete(sections).where(and(eq(sections.id, secId), eq(sections.testId, testId)));
  await recomputeTestTotalMarks(db, testId);
  return c.json({ ok: true });
});

// ---- Questions ----
testRoutes.post('/:id/questions', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = questionInputSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const d = parsed.data;
  const qId = generateId('que');

  const stmts: any[] = [
    db.insert(questions).values({
      id: qId,
      testId,
      sectionId: d.sectionId,
      passageGroupId: d.passageGroupId ?? null,
      passageContent: d.passageContent ?? null,
      type: d.type,
      promptHtml: d.promptHtml,
      positiveMarks: d.positiveMarks,
      negativeMarks: d.negativeMarks,
      correctAnswerJson: d.correctAnswerJson,
      explanationHtml: d.explanationHtml,
      topic: d.topic,
      subtopic: d.subtopic,
      difficulty: d.difficulty,
      sortOrder: d.sortOrder,
      bankQuestionId: d.bankQuestionId ?? null,
    }),
  ];

  (d.options ?? []).forEach((o, idx) => {
    stmts.push(
      db.insert(options).values({
        id: generateId('opt'),
        questionId: qId,
        label: o.label,
        contentHtml: o.contentHtml,
        isCorrect: o.isCorrect,
        sortOrder: idx,
      }),
    );
  });

  if (d.saveToBank) {
    stmts.push(
      db.insert(questionBank).values({
        id: generateId('qb'),
        type: d.type,
        promptHtml: d.promptHtml,
        passageContent: d.passageContent ?? null,
        optionsJson: JSON.stringify(d.options ?? []),
        correctAnswerJson: d.correctAnswerJson,
        explanationHtml: d.explanationHtml,
        positiveMarks: d.positiveMarks,
        negativeMarks: d.negativeMarks,
        topic: d.topic,
        subtopic: d.subtopic,
        difficulty: d.difficulty,
        createdBy: c.get('user')!.id,
      }),
    );
  }

  for (const stmt of stmts) {
    await stmt;
  }
  await recomputeTestTotalMarks(db, testId);

  return c.json({ id: qId }, 201);
});

testRoutes.patch('/:id/questions/:qid', async (c) => {
  const testId = c.req.param('id');
  const qid = c.req.param('qid');
  const body = await c.req.json().catch(() => null);
  const parsed = questionInputSchema.partial().safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const d = parsed.data;

  await db
    .update(questions)
    .set({
      ...(d.sectionId !== undefined ? { sectionId: d.sectionId } : {}),
      ...(d.passageGroupId !== undefined ? { passageGroupId: d.passageGroupId } : {}),
      ...(d.passageContent !== undefined ? { passageContent: d.passageContent } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.promptHtml !== undefined ? { promptHtml: d.promptHtml } : {}),
      ...(d.positiveMarks !== undefined ? { positiveMarks: d.positiveMarks } : {}),
      ...(d.negativeMarks !== undefined ? { negativeMarks: d.negativeMarks } : {}),
      ...(d.correctAnswerJson !== undefined ? { correctAnswerJson: d.correctAnswerJson } : {}),
      ...(d.explanationHtml !== undefined ? { explanationHtml: d.explanationHtml } : {}),
      ...(d.topic !== undefined ? { topic: d.topic } : {}),
      ...(d.subtopic !== undefined ? { subtopic: d.subtopic } : {}),
      ...(d.difficulty !== undefined ? { difficulty: d.difficulty } : {}),
      ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
    })
    .where(and(eq(questions.id, qid), eq(questions.testId, testId)));

  if (d.options) {
    await db.delete(options).where(eq(options.questionId, qid));
    if (d.options.length > 0) {
      await db.insert(options).values(
        d.options.map((o, idx) => ({
          id: generateId('opt'),
          questionId: qid,
          label: o.label,
          contentHtml: o.contentHtml,
          isCorrect: o.isCorrect,
          sortOrder: idx,
        })),
      );
    }
  }

  await recomputeTestTotalMarks(db, testId);
  return c.json({ ok: true });
});

testRoutes.patch('/:id/questions/reorder', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const items: Array<{ id: string; sectionId: string; sortOrder: number }> = Array.isArray(body?.items)
    ? body.items
    : [];
  const db = c.get('db');

  for (const item of items) {
    await db
      .update(questions)
      .set({ sectionId: item.sectionId, sortOrder: item.sortOrder })
      .where(and(eq(questions.id, item.id), eq(questions.testId, testId)));
  }
  return c.json({ ok: true });
});

testRoutes.post('/:id/questions/bulk-marks', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const pos = Number(body?.positiveMarks ?? 3);
  const neg = Number(body?.negativeMarks ?? 1);
  const fromQ = body?.fromQuestion ? Number(body.fromQuestion) : null;
  const toQ = body?.toQuestion ? Number(body.toQuestion) : null;
  const db = c.get('db');

  if (fromQ && toQ && fromQ >= 1 && toQ >= fromQ) {
    const allQs = await db
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.testId, testId))
      .orderBy(asc(questions.sortOrder));
    const targetIds = allQs.slice(fromQ - 1, toQ).map((q) => q.id);
    if (targetIds.length > 0) {
      await db
        .update(questions)
        .set({ positiveMarks: pos, negativeMarks: neg })
        .where(and(eq(questions.testId, testId), inArray(questions.id, targetIds)));
    }
  } else {
    await db
      .update(questions)
      .set({ positiveMarks: pos, negativeMarks: neg })
      .where(eq(questions.testId, testId));
  }
  await recomputeTestTotalMarks(db, testId);
  return c.json({ ok: true });
});

testRoutes.delete('/:id/questions/:qid', async (c) => {
  const testId = c.req.param('id');
  const qid = c.req.param('qid');
  const db = c.get('db');
  await db.delete(questions).where(and(eq(questions.id, qid), eq(questions.testId, testId)));
  await recomputeTestTotalMarks(db, testId);
  return c.json({ ok: true });
});

// ---- Assignments ----
testRoutes.get('/:id/assignments', async (c) => {
  const testId = c.req.param('id');
  const db = c.get('db');
  const rows = await db
    .select()
    .from(testAssignments)
    .where(eq(testAssignments.testId, testId));

  return c.json({
    studentIds: rows.map((r) => r.studentId).filter(Boolean),
    batchIds: rows.map((r) => r.batchId).filter(Boolean),
  });
});

testRoutes.post('/:id/assignments', async (c) => {
  const testId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = assignTestSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const actor = c.get('user')!;
  const test = (await db.select().from(tests).where(eq(tests.id, testId)))[0];
  if (!test) return apiError(c, 404, 'NOT_FOUND', 'Test not found.');

  await db.delete(testAssignments).where(eq(testAssignments.testId, testId));

  const newRows: Array<typeof testAssignments.$inferInsert> = [];
  for (const sid of parsed.data.studentIds) {
    newRows.push({
      id: generateId('asn'),
      testId,
      studentId: sid,
      batchId: null,
      assignedBy: actor.id,
    });
  }
  for (const bid of parsed.data.batchIds) {
    newRows.push({
      id: generateId('asn'),
      testId,
      studentId: null,
      batchId: bid,
      assignedBy: actor.id,
    });
  }

  for (let i = 0; i < newRows.length; i += 25) {
    await db.insert(testAssignments).values(newRows.slice(i, i + 25));
  }

  // Notify all affected active students
  const notifyIds = new Set<string>(parsed.data.studentIds);
  if (parsed.data.batchIds.length > 0) {
    const batchStudents = await db
      .select({ userId: studentProfiles.userId })
      .from(studentProfiles)
      .innerJoin(users, eq(studentProfiles.userId, users.id))
      .where(
        and(
          inArray(studentProfiles.batchId, parsed.data.batchIds),
          eq(users.status, 'active'),
        ),
      );
    for (const s of batchStudents) notifyIds.add(s.userId);
  }

  await notifyUsersBatch(db, Array.from(notifyIds), {
    type: 'test_assigned',
    title: 'New Test Assigned',
    body: `"${test.title}" (${test.category}, ${test.durationMinutes} min) has been assigned to you.`,
    link: '/student/tests',
    dedupPrefix: `assigned:${testId}`,
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'TEST_ASSIGNED',
    entityType: 'test',
    entityId: testId,
    details: { studentCount: parsed.data.studentIds.length, batchCount: parsed.data.batchIds.length },
  });

  return c.json({ ok: true, notifiedCount: notifyIds.size });
});
