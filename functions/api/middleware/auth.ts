import { and, eq, gte, sql } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { batches, loginAttempts, studentProfiles, users } from '../../../db/schema.ts';
import type { UserRole } from '../../../shared/constants.ts';
import { apiError } from '../lib/http.ts';
import { verifyAccessToken } from '../lib/jwt.ts';
import { generateId } from '../lib/crypto.ts';
import type { AppDB, AppEnv } from '../types.ts';

export const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookieToken = getCookie(c, 'catalyst_access');
  const token = bearer || cookieToken;

  if (!token) {
    return apiError(c, 401, 'UNAUTHORIZED', 'Authentication required.');
  }

  const payload = await verifyAccessToken(token, c.env.JWT_SECRET);
  if (!payload) {
    return apiError(c, 401, 'INVALID_TOKEN', 'Session expired or invalid.');
  }

  const db = c.get('db');
  const [userRow] = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      email: users.email,
      role: users.role,
      status: users.status,
      avatarKey: users.avatarKey,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);

  if (!userRow || userRow.status !== 'active') {
    return apiError(c, 401, 'ACCOUNT_INACTIVE', 'Account not found or inactive.');
  }

  let batchId: string | null = null;
  let batchName: string | null = null;
  if (userRow.role === 'STUDENT') {
    const [prof] = await db
      .select({ batchId: studentProfiles.batchId, batchName: batches.name })
      .from(studentProfiles)
      .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
      .where(eq(studentProfiles.userId, userRow.id))
      .limit(1);
    batchId = prof?.batchId ?? null;
    batchName = prof?.batchName ?? null;
  }

  c.set('user', {
    id: userRow.id,
    username: userRow.username,
    fullName: userRow.fullName,
    email: userRow.email,
    role: userRow.role,
    status: userRow.status,
    avatarKey: userRow.avatarKey,
    mustChangePassword: userRow.mustChangePassword,
    batchId,
    batchName,
  });

  await next();
};

export function requireRole(...allowedRoles: UserRole[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return apiError(c, 401, 'UNAUTHORIZED', 'Authentication required.');
    }
    if (!allowedRoles.includes(user.role)) {
      return apiError(c, 403, 'FORBIDDEN', 'You do not have permission to perform this action.');
    }
    await next();
  };
}

export async function checkLoginRateLimit(db: AppDB, username: string): Promise<boolean> {
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60_000).toISOString();
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.username, username.toLowerCase()),
        eq(loginAttempts.success, false),
        gte(loginAttempts.attemptedAt, fifteenMinsAgo),
      ),
    )
    .limit(1);

  return Number(row?.count ?? 0) < 10;
}

export async function recordLoginAttempt(
  db: AppDB,
  username: string,
  ipAddress: string,
  success: boolean,
) {
  await db.insert(loginAttempts).values({
    id: generateId('lga'),
    username: username.toLowerCase(),
    ipAddress,
    success,
    attemptedAt: new Date().toISOString(),
  });
}
