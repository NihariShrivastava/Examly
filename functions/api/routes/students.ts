import { Hono } from 'hono';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { batches, studentProfiles, users } from '../../../db/schema.ts';
import {
  createStudentSchema,
  csvImportStudentsSchema,
  resetPasswordSchema,
  updateStudentSchema,
} from '../../../shared/schemas.ts';
import { writeAuditLog } from '../lib/audit.ts';
import { generateId, generateToken, hashPassword } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import { authenticate, requireRole } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const studentRoutes = new Hono<AppEnv>();

studentRoutes.use('*', authenticate, requireRole('ADMIN'));

studentRoutes.get('/', async (c) => {
  const db = c.get('db');
  const search = (c.req.query('search') ?? '').trim();
  const batchId = (c.req.query('batchId') ?? '').trim();
  const status = (c.req.query('status') ?? '').trim();
  const page = Math.max(1, Number(c.req.query('page') ?? 1));
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20)));
  const offset = (page - 1) * limit;

  const conditions = [eq(users.role, 'STUDENT'), eq(users.isGuest, false)];
  if (status === 'active' || status === 'inactive') {
    conditions.push(eq(users.status, status));
  }
  if (batchId) {
    conditions.push(eq(studentProfiles.batchId, batchId));
  }
  if (search) {
    const q = `%${search}%`;
    conditions.push(
      or(
        ilike(users.fullName, q),
        ilike(users.username, q),
        ilike(users.email, q),
        ilike(studentProfiles.phone, q),
      )!,
    );
  }

  const whereClause = and(...conditions);

  const countRow = (await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .where(whereClause))[0];

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      email: users.email,
      status: users.status,
      avatarKey: users.avatarKey,
      mustChangePassword: users.mustChangePassword,
      parentAccessToken: users.parentAccessToken,
      createdAt: users.createdAt,
      batchId: studentProfiles.batchId,
      batchName: batches.name,
      phone: studentProfiles.phone,
      parentName: studentProfiles.parentName,
      parentPhone: studentProfiles.parentPhone,
      dob: studentProfiles.dob,
      address: studentProfiles.address,
      targetPercentile: studentProfiles.targetPercentile,
      targetCollege: studentProfiles.targetCollege,
      enrollmentDate: studentProfiles.enrollmentDate,
    })
    .from(users)
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(whereClause)
    .orderBy(asc(users.fullName))
    .limit(limit)
    .offset(offset);

  return c.json({
    students: rows,
    pagination: {
      page,
      limit,
      total: countRow?.count ?? 0,
      totalPages: Math.max(1, Math.ceil((countRow?.count ?? 0) / limit)),
    },
  });
});

studentRoutes.get('/export', async (c) => {
  const db = c.get('db');
  const rows = await db
    .select({
      fullName: users.fullName,
      username: users.username,
      email: users.email,
      status: users.status,
      batchName: batches.name,
      phone: studentProfiles.phone,
      parentName: studentProfiles.parentName,
      parentPhone: studentProfiles.parentPhone,
      targetPercentile: studentProfiles.targetPercentile,
      targetCollege: studentProfiles.targetCollege,
      enrollmentDate: studentProfiles.enrollmentDate,
    })
    .from(users)
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
    .where(eq(users.role, 'STUDENT'))
    .orderBy(asc(users.fullName));

  const header = [
    'Full Name',
    'Username',
    'Email',
    'Status',
    'Batch',
    'Phone',
    'Parent Name',
    'Parent Phone',
    'Target Percentile',
    'Target College',
    'Enrollment Date',
  ].join(',');

  const escapeCsv = (val: unknown) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = rows.map((r) =>
    [
      r.fullName,
      r.username,
      r.email,
      r.status,
      r.batchName,
      r.phone,
      r.parentName,
      r.parentPhone,
      r.targetPercentile,
      r.targetCollege,
      r.enrollmentDate,
    ]
      .map(escapeCsv)
      .join(','),
  );

  return new Response([header, ...lines].join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="catalyst-students.csv"',
    },
  });
});

studentRoutes.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createStudentSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const data = parsed.data;
  const normalizedUsername = data.username.toLowerCase();

  const existing = (await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, normalizedUsername)))[0];
  if (existing) {
    return apiError(c, 409, 'USERNAME_EXISTS', `Username "${data.username}" is already taken.`);
  }

  const id = generateId('stu');
  const { hashHex, saltHex } = await hashPassword(data.password);
  const parentAccessToken = generateToken(16);

  await db.insert(users).values({
    id,
    username: normalizedUsername,
    email: data.email || null,
    fullName: data.fullName,
    role: 'STUDENT',
    passwordHash: hashHex,
    passwordSalt: saltHex,
    avatarKey: data.avatarKey ?? null,
    status: data.status,
    mustChangePassword: data.mustChangePassword,
    parentAccessToken,
  });
  await db.insert(studentProfiles).values({
    userId: id,
    batchId: data.batchId,
    phone: data.phone ?? '',
    parentName: data.parentName ?? '',
    parentPhone: data.parentPhone ?? '',
    dob: data.dob ?? '',
    address: data.address ?? '',
    targetPercentile: data.targetPercentile ?? null,
    targetCollege: data.targetCollege ?? '',
    enrollmentDate: data.enrollmentDate,
  });

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'STUDENT_CREATED',
    entityType: 'student',
    entityId: id,
    details: { username: normalizedUsername, batchId: data.batchId },
  });

  return c.json({ id, username: normalizedUsername }, 201);
});

studentRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateStudentSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const existing = (await db
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.role, 'STUDENT'))))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Student not found.');

  const existingProfile = (await db
    .select()
    .from(studentProfiles)
    .where(eq(studentProfiles.userId, id)))[0];

  const d = parsed.data;
  if (d.username && d.username.toLowerCase() !== existing.username) {
    const dup = (await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, d.username.toLowerCase())))[0];
    if (dup) return apiError(c, 409, 'USERNAME_EXISTS', 'Username is already taken.');
  }

  const now = new Date().toISOString();
  await db
    .update(users)
    .set({
      fullName: d.fullName ?? existing.fullName,
      username: d.username ? d.username.toLowerCase() : existing.username,
      email: d.email !== undefined ? d.email || null : existing.email,
      status: d.status ?? existing.status,
      avatarKey: d.avatarKey !== undefined ? d.avatarKey : existing.avatarKey,
      mustChangePassword: d.mustChangePassword ?? existing.mustChangePassword,
      updatedAt: now,
    })
    .where(eq(users.id, id));
  await db
    .update(studentProfiles)
    .set({
      batchId: d.batchId !== undefined ? d.batchId : existingProfile?.batchId ?? null,
      phone: d.phone !== undefined ? d.phone : existingProfile?.phone ?? '',
      parentName: d.parentName !== undefined ? d.parentName : existingProfile?.parentName ?? '',
      parentPhone: d.parentPhone !== undefined ? d.parentPhone : existingProfile?.parentPhone ?? '',
      dob: d.dob !== undefined ? d.dob : existingProfile?.dob ?? '',
      address: d.address !== undefined ? d.address : existingProfile?.address ?? '',
      targetPercentile:
        d.targetPercentile !== undefined
          ? d.targetPercentile
          : existingProfile?.targetPercentile ?? null,
      targetCollege: d.targetCollege !== undefined ? d.targetCollege : existingProfile?.targetCollege ?? '',
      enrollmentDate: d.enrollmentDate ?? existingProfile?.enrollmentDate ?? now.slice(0, 10),
    })
    .where(eq(studentProfiles.userId, id));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'STUDENT_UPDATED',
    entityType: 'student',
    entityId: id,
  });

  return c.json({ ok: true });
});

studentRoutes.post('/:id/reset-password', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const existing = (await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, id), eq(users.role, 'STUDENT'))))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Student not found.');

  const { hashHex, saltHex } = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({
      passwordHash: hashHex,
      passwordSalt: saltHex,
      mustChangePassword: parsed.data.mustChangePassword,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, id));

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'STUDENT_PASSWORD_RESET',
    entityType: 'student',
    entityId: id,
  });

  return c.json({ ok: true });
});

studentRoutes.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');

  const existing = (await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.id, id), eq(users.role, 'STUDENT'))))[0];
  if (!existing) return apiError(c, 404, 'NOT_FOUND', 'Student not found.');

  await db.delete(users).where(eq(users.id, id));
  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'STUDENT_DELETED',
    entityType: 'student',
    entityId: id,
    details: { fullName: existing.fullName },
  });

  return c.json({ ok: true });
});

function makeUniqueUsername(fullName: string, used: Set<string>): string {
  const baseRaw = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24);
  const base = baseRaw.length >= 3 ? baseRaw : `student.${baseRaw || 'user'}`;
  if (!used.has(base)) return base;
  let suffix = 1;
  while (used.has(`${base}${suffix}`)) suffix++;
  return `${base}${suffix}`;
}

function makeRandomPassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

studentRoutes.post('/import', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = csvImportStudentsSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const db = c.get('db');
  const allBatches = await db.select().from(batches);
  const batchByName = new Map(allBatches.map((b) => [b.name.toLowerCase(), b.id]));
  const existingUsers = await db.select({ username: users.username }).from(users);
  const usedUsernames = new Set(existingUsers.map((u) => u.username.toLowerCase()));

  const errors: Array<{ rowNumber: number; username: string; reason: string }> = [];
  const createdBatches: string[] = [];
  const createdCredentials: Array<{
    rowNumber: number;
    fullName: string;
    username: string;
    password: string;
    batchName: string;
    parentAccessToken: string;
  }> = [];
  let importedCount = 0;

  for (const row of parsed.data.rows) {
    const rawUsername = (row.username ?? '').trim();
    const uname = rawUsername
      ? rawUsername.toLowerCase()
      : makeUniqueUsername(row.fullName, usedUsernames);

    if (rawUsername && (rawUsername.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(rawUsername))) {
      errors.push({ rowNumber: row.rowNumber, username: rawUsername, reason: 'Username must be >= 3 chars (letters, numbers, ., _, -)' });
      continue;
    }
    if (usedUsernames.has(uname)) {
      errors.push({ rowNumber: row.rowNumber, username: uname, reason: 'Username already exists' });
      continue;
    }

    const rawPassword = (row.password ?? '').trim();
    if (rawPassword && rawPassword.length < 6) {
      errors.push({ rowNumber: row.rowNumber, username: uname, reason: 'Password must be at least 6 characters (or leave blank to auto-generate)' });
      continue;
    }
    const plainPassword = rawPassword || makeRandomPassword(8);

    const batchName = (row.batchName ?? '').trim() || 'General';
    let batchId = batchByName.get(batchName.toLowerCase());
    if (!batchId) {
      // Auto-create missing batch on Excel/CSV import
      batchId = generateId('bat');
      await db.insert(batches).values({
        id: batchId,
        name: batchName,
        description: 'Created via Excel/CSV import',
        startDate: new Date().toISOString().slice(0, 10),
        isActive: true,
      });
      batchByName.set(batchName.toLowerCase(), batchId);
      createdBatches.push(batchName);
    }

    const id = generateId('stu');
    const { hashHex, saltHex } = await hashPassword(plainPassword);
    const parentToken = generateToken(16);
    const pctNum = row.targetPercentile !== null && row.targetPercentile !== '' ? Number(row.targetPercentile) : null;

    await db.insert(users).values({
      id,
      username: uname,
      email: row.email || null,
      fullName: row.fullName,
      role: 'STUDENT',
      passwordHash: hashHex,
      passwordSalt: saltHex,
      status: 'active',
      mustChangePassword: true,
      parentAccessToken: parentToken,
    });
    await db.insert(studentProfiles).values({
      userId: id,
      batchId,
      phone: row.phone ?? '',
      parentName: row.parentName ?? '',
      parentPhone: row.parentPhone ?? '',
      dob: row.dob ?? '',
      address: row.address ?? '',
      targetPercentile: pctNum !== null && !Number.isNaN(pctNum) ? pctNum : null,
      targetCollege: row.targetCollege ?? '',
      enrollmentDate: row.enrollmentDate || new Date().toISOString().slice(0, 10),
    });

    usedUsernames.add(uname);
    createdCredentials.push({
      rowNumber: row.rowNumber,
      fullName: row.fullName,
      username: uname,
      password: plainPassword,
      batchName,
      parentAccessToken: parentToken,
    });
    importedCount++;
  }

  await writeAuditLog(db, {
    actorId: c.get('user')!.id,
    action: 'STUDENTS_BULK_IMPORT',
    entityType: 'student',
    entityId: 'bulk',
    details: { importedCount, createdBatchesCount: createdBatches.length, errorCount: errors.length },
  });

  return c.json({
    importedCount,
    createdBatchesCount: createdBatches.length,
    createdBatches,
    createdCredentials,
    errorCount: errors.length,
    errors,
  });
});
