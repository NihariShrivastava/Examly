import { createClient } from '@supabase/supabase-js';
import type { Env } from '../types.ts';

function getBucketName(env: Env): string {
  return env.SUPABASE_STORAGE_BUCKET?.trim() || 'examly-files';
}

function getSupabaseClient(env: Env) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !key) {
    return null;
  }
  return createClient(env.SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function uploadStorageObject(
  env: Env,
  key: string,
  data: ArrayBuffer,
  contentType: string,
  metadata?: { originalName?: string; uploadedBy?: string },
) {
  const supabase = getSupabaseClient(env);
  if (supabase) {
    const bucket = getBucketName(env);
    let { error } = await supabase.storage.from(bucket).upload(key, data, {
      contentType: contentType || 'application/octet-stream',
      upsert: true,
    });
    // Auto-create bucket on first upload if it does not exist yet
    if (error && /not found|does not exist/i.test(error.message)) {
      await supabase.storage.createBucket(bucket, { public: false }).catch(() => {});
      const retry = await supabase.storage.from(bucket).upload(key, data, {
        contentType: contentType || 'application/octet-stream',
        upsert: true,
      });
      error = retry.error;
    }
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return;
  }

  if (env.BUCKET) {
    await env.BUCKET.put(key, data, {
      httpMetadata: { contentType: contentType || 'application/octet-stream' },
      customMetadata: {
        originalName: metadata?.originalName ?? '',
        uploadedBy: metadata?.uploadedBy ?? '',
      },
    });
  }
}

export async function downloadStorageObject(
  env: Env,
  key: string,
): Promise<{ body: ReadableStream<Uint8Array> | Blob | ArrayBuffer; contentType?: string; originalName?: string } | null> {
  const supabase = getSupabaseClient(env);
  if (supabase) {
    const bucket = getBucketName(env);
    const { data, error } = await supabase.storage.from(bucket).download(key);
    if (error || !data) return null;
    return {
      body: data,
      contentType: data.type || 'application/octet-stream',
    };
  }

  if (env.BUCKET) {
    const object = await env.BUCKET.get(key);
    if (!object) return null;
    return {
      body: object.body as ReadableStream<Uint8Array>,
      contentType: object.httpMetadata?.contentType,
      originalName: object.customMetadata?.originalName,
    };
  }

  return null;
}

export async function deleteStorageObject(env: Env, key: string) {
  const supabase = getSupabaseClient(env);
  if (supabase) {
    const bucket = getBucketName(env);
    await supabase.storage.from(bucket).remove([key]);
    return;
  }

  if (env.BUCKET) {
    await env.BUCKET.delete(key);
  }
}
