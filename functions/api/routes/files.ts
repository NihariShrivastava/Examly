import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { studyMaterials } from '../../../db/schema.ts';
import { generateId } from '../lib/crypto.ts';
import { apiError } from '../lib/http.ts';
import { downloadStorageObject, uploadStorageObject } from '../lib/storage.ts';
import { authenticate } from '../middleware/auth.ts';
import type { AppEnv } from '../types.ts';

export const fileRoutes = new Hono<AppEnv>();

// Upload file to Supabase Storage (or R2 fallback)
fileRoutes.post('/upload', authenticate, async (c) => {
  const user = c.get('user')!;
  const formData = await c.req.formData().catch(() => null);
  if (!formData) return apiError(c, 400, 'INVALID_FORM', 'Expected multipart form-data.');

  const file = formData.get('file');
  const folder = String(formData.get('folder') ?? 'misc').replace(/[^a-zA-Z0-9_-]/g, '');

  if (!(file instanceof File)) {
    return apiError(c, 400, 'MISSING_FILE', 'File field is required.');
  }

  if (user.role === 'STUDENT' && !['doubts', 'avatars'].includes(folder)) {
    return apiError(c, 403, 'FORBIDDEN', 'Students can only upload avatars or doubt attachments.');
  }

  // 25MB guard for edge memory safety
  if (file.size > 25 * 1024 * 1024) {
    return apiError(c, 413, 'FILE_TOO_LARGE', 'File exceeds 25 MB limit.');
  }

  const ext = file.name.includes('.') ? file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') : 'bin';
  const key = `${folder}/${generateId('obj')}.${ext || 'bin'}`;

  await uploadStorageObject(c.env, key, await file.arrayBuffer(), file.type || 'application/octet-stream', {
    originalName: file.name,
    uploadedBy: user.id,
  });

  return c.json(
    {
      key,
      fileName: file.name,
      contentType: file.type,
      size: file.size,
      url: `/api/files/object/${encodeURIComponent(key)}`,
    },
    201,
  );
});

// Authorized download route
fileRoutes.get('/object/*', authenticate, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const rawPath = c.req.path.replace(/^\/api\/files\/object\//, '');
  const key = decodeURIComponent(rawPath);

  if (!key || key.includes('..')) {
    return apiError(c, 400, 'INVALID_KEY', 'Invalid file key.');
  }

  // Enforce batch visibility for study materials
  if (user.role === 'STUDENT' && key.startsWith('materials/')) {
    const [mat] = await db
      .select({ batchId: studyMaterials.batchId })
      .from(studyMaterials)
      .where(eq(studyMaterials.r2Key, key))
      .limit(1);
    if (mat && mat.batchId && mat.batchId !== user.batchId) {
      return apiError(c, 403, 'FORBIDDEN', 'You do not have access to this batch material.');
    }
  }

  const object = await downloadStorageObject(c.env, key);
  if (!object) {
    return apiError(c, 404, 'NOT_FOUND', 'File not found or storage is not configured.');
  }

  const headers = new Headers();
  if (object.contentType) {
    headers.set('Content-Type', object.contentType);
  }
  headers.set('Cache-Control', 'private, max-age=3600');
  if (c.req.query('download') === '1') {
    const orig = object.originalName || key.split('/').pop() || 'download';
    headers.set('Content-Disposition', `attachment; filename="${orig}"`);
  }

  return new Response(object.body, { headers });
});
