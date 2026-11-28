import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-pages';
import * as schema from '../../db/schema.ts';
import { apiError } from './lib/http.ts';
import { adminResultsRoutes, analyticsRoutes } from './routes/analytics.ts';
import { attemptRoutes, studentTestRoutes } from './routes/attempts.ts';
import { attendanceRoutes } from './routes/attendance.ts';
import { authRoutes } from './routes/auth.ts';
import { batchRoutes } from './routes/batches.ts';
import { communityRoutes } from './routes/community.ts';
import { fileRoutes } from './routes/files.ts';
import { guestRoutes } from './routes/guest.ts';
import { liveMonitorRoutes } from './routes/live.ts';
import { materialRoutes } from './routes/materials.ts';
import { studentRoutes } from './routes/students.ts';
import { questionBankRoutes, testRoutes } from './routes/tests.ts';
import { timetableRoutes } from './routes/timetable.ts';
import type { AppEnv } from './types.ts';

export const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  const dbUrl = c.env.DATABASE_URL;
  if (!dbUrl) {
    return apiError(
      c,
      500,
      'DATABASE_UNCONFIGURED',
      'DATABASE_URL (Supabase PostgreSQL connection string) is not configured.',
    );
  }

  const client = postgres(dbUrl, {
    prepare: false,
    max: 1,
    idle_timeout: 20,
    connect_timeout: 15,
  });
  const db = drizzle(client, { schema });
  c.set('db', db);
  c.set('user', null);
  try {
    await next();
  } finally {
    const closePromise = client.end({ timeout: 2 }).catch(() => {});
    if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
      c.executionCtx.waitUntil(closePromise);
    } else {
      await closePromise;
    }
  }
});

app.get('/health', (c) => {
  return c.json({ ok: true, service: 'catalyst-api', timestamp: new Date().toISOString() });
});

app.route('/auth', authRoutes);
app.route('/batches', batchRoutes);
app.route('/students', studentRoutes);
app.route('/question-bank', questionBankRoutes);
app.route('/tests', testRoutes);
app.route('/student/tests', studentTestRoutes);
app.route('/attempts', attemptRoutes);
app.route('/admin', liveMonitorRoutes);
app.route('/admin', adminResultsRoutes);
app.route('/timetable', timetableRoutes);
app.route('/attendance', attendanceRoutes);
app.route('/materials', materialRoutes);
app.route('/files', fileRoutes);
app.route('/guest', guestRoutes);
app.route('/analytics', analyticsRoutes);
app.route('/', communityRoutes);

app.notFound((c) => apiError(c, 404, 'NOT_FOUND', `Route ${c.req.path} not found.`));

app.onError((err, c) => {
  console.error('Unhandled API error:', err);
  return apiError(c, 500, 'INTERNAL_ERROR', err.message || 'An unexpected server error occurred.');
});

export const onRequest = handle(app);
