import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { batches, studentProfiles, users } from '../../../db/schema.ts';
import { changePasswordSchema, loginSchema } from '../../../shared/schemas.ts';
import { hashPassword, verifyPassword } from '../lib/crypto.ts';
import { apiError, zodValidationError } from '../lib/http.ts';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../lib/jwt.ts';
import { generateLazyStudentReminders } from '../lib/notifications.ts';
import {
  authenticate,
  checkLoginRateLimit,
  recordLoginAttempt,
} from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const authRoutes = new Hono<AppEnv>();

function isSecureRequest(c: { req: { url: string; header: (n: string) => string | undefined } }): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto === 'https';
  return c.req.url.startsWith('https://');
}

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const { username, password } = parsed.data;
  const db = c.get('db');
  const ip = c.req.header('CF-Connecting-IP') ?? c.req.header('x-forwarded-for') ?? '127.0.0.1';

  const allowed = await checkLoginRateLimit(db, username);
  if (!allowed) {
    return apiError(c, 429, 'RATE_LIMITED', 'Too many failed login attempts. Please wait 15 minutes and try again.');
  }

  const user = (await db
    .select()
    .from(users)
    .where(eq(users.username, username.toLowerCase())))[0];

  if (!user || user.status !== 'active') {
    await recordLoginAttempt(db, username, ip, false);
    return apiError(c, 401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }

  if (user.isGuest) {
    return apiError(c, 403, 'GUEST_USE_TEST_LINK', 'Guest test takers must sign in using their Guest Test link.');
  }

  const valid = await verifyPassword(password, user.passwordHash, user.passwordSalt);
  if (!valid) {
    await recordLoginAttempt(db, username, ip, false);
    return apiError(c, 401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }

  await recordLoginAttempt(db, username, ip, true);

  let batchId: string | null = null;
  let batchName: string | null = null;
  if (user.role === 'STUDENT') {
    const prof = (await db
      .select({ batchId: studentProfiles.batchId, batchName: batches.name })
      .from(studentProfiles)
      .leftJoin(batches, eq(studentProfiles.batchId, batches.id))
      .where(eq(studentProfiles.userId, user.id)))[0];
    batchId = prof?.batchId ?? null;
    batchName = prof?.batchName ?? null;
    // Compute lazy reminders upon login
    await generateLazyStudentReminders(db, user.id).catch((e) =>
      console.error('Lazy reminder error:', e),
    );
  }

  const accessToken = await signAccessToken(
    { sub: user.id, username: user.username, role: user.role },
    c.env.JWT_SECRET,
  );
  const refreshToken = await signRefreshToken(
    { sub: user.id, role: user.role },
    c.env.REFRESH_SECRET,
  );

  const secure = isSecureRequest(c);
  setCookie(c, 'catalyst_refresh', refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 60 * 60 * 24 * 7,
  });

  return c.json({
    accessToken,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      status: user.status,
      avatarKey: user.avatarKey,
      mustChangePassword: user.mustChangePassword,
      batchId,
      batchName,
    },
  });
});

authRoutes.post('/refresh', async (c) => {
  const refreshCookie = getCookie(c, 'catalyst_refresh');
  if (!refreshCookie) {
    return apiError(c, 401, 'NO_REFRESH_TOKEN', 'Refresh session missing.');
  }

  const payload = await verifyRefreshToken(refreshCookie, c.env.REFRESH_SECRET);
  if (!payload) {
    return apiError(c, 401, 'INVALID_REFRESH_TOKEN', 'Refresh session expired.');
  }

  const db = c.get('db');
  const user = (await db
    .select()
    .from(users)
    .where(eq(users.id, payload.sub)))[0];

  if (!user || user.status !== 'active') {
    return apiError(c, 401, 'ACCOUNT_INACTIVE', 'Account not active.');
  }

  const accessToken = await signAccessToken(
    { sub: user.id, username: user.username, role: user.role },
    c.env.JWT_SECRET,
  );

  return c.json({ accessToken });
});

authRoutes.post('/logout', async (c) => {
  deleteCookie(c, 'catalyst_refresh', { path: '/api/auth' });
  return c.json({ ok: true });
});

authRoutes.patch('/profile', authenticate, async (c) => {
  const body = await c.req.json().catch(() => null);
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Full name must be between 2 and 120 characters.');
  }
  if (email !== undefined && email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Please enter a valid email address.');
  }

  const session = c.get('user')!;
  const db = c.get('db');
  await db
    .update(users)
    .set({
      fullName,
      ...(email !== undefined ? { email: email || null } : {}),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, session.id));

  return c.json({ ok: true, fullName, email: email ?? session.email });
});

authRoutes.get('/me', authenticate, async (c) => {
  const session = c.get('user')!;
  const db = c.get('db');
  let profile = null;
  if (session.role === 'STUDENT') {
    profile = (await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, session.id)))[0];
  }
  return c.json({ user: session, profile });
});

authRoutes.post('/change-password', authenticate, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) return zodValidationError(c, parsed.error);

  const session = c.get('user')!;
  const db = c.get('db');

  const user = (await db.select().from(users).where(eq(users.id, session.id)))[0];
  if (!user) return apiError(c, 404, 'NOT_FOUND', 'User not found.');

  const valid = await verifyPassword(
    parsed.data.currentPassword,
    user.passwordHash,
    user.passwordSalt,
  );
  if (!valid) {
    return apiError(c, 400, 'WRONG_PASSWORD', 'Current password is incorrect.');
  }

  const { hashHex, saltHex } = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({
      passwordHash: hashHex,
      passwordSalt: saltHex,
      mustChangePassword: false,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, session.id));

  return c.json({ ok: true });
});

authRoutes.patch('/profile', authenticate, async (c) => {
  const body = await c.req.json().catch(() => null);
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : undefined;

  if (fullName.length < 2 || fullName.length > 120) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Full name must be between 2 and 120 characters.');
  }
  if (email !== undefined && email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Please enter a valid email address.');
  }

  const session = c.get('user')!;
  const db = c.get('db');
  await db
    .update(users)
    .set({
      fullName,
      ...(email !== undefined ? { email: email || null } : {}),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(users.id, session.id));

  return c.json({ ok: true, fullName, email: email ?? session.email });
});
