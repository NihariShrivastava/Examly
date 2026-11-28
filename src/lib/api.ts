export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TOKEN_KEY = 'catalyst_access_token';

export function getAccessToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
}

export function setAccessToken(
  token: string | null,
  options: { persist?: boolean; sessionOnly?: boolean } = {},
) {
  const { persist = true, sessionOnly = false } = options;
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    if (persist) {
      localStorage.setItem(TOKEN_KEY, token);
    }
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
    if (!sessionOnly) {
      localStorage.removeItem(TOKEN_KEY);
    }
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) {
          setAccessToken(null);
          return null;
        }
        const data = (await res.json()) as { accessToken?: string };
        if (data.accessToken) {
          setAccessToken(data.accessToken);
          return data.accessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const token = getAccessToken();

  const mergedHeaders = new Headers(headers);
  if (token && !mergedHeaders.has('Authorization')) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (
    rest.body &&
    typeof rest.body === 'string' &&
    !mergedHeaders.has('Content-Type')
  ) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  let res = await fetch(path, {
    ...rest,
    headers: mergedHeaders,
    credentials: 'include',
  });

  if (res.status === 401 && !skipAuthRefresh && !path.includes('/api/auth/login')) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      mergedHeaders.set('Authorization', `Bearer ${nextToken}`);
      res = await fetch(path, {
        ...rest,
        headers: mergedHeaders,
        credentials: 'include',
      });
    }
  }

  if (res.status === 304) {
    return { notModified: true } as T;
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const errBody = errJson?.error;
    throw new ApiError(
      res.status,
      errBody?.code || `HTTP_${res.status}`,
      errBody?.message || res.statusText || 'Request failed',
      errBody?.details,
    );
  }

  const contentType = res.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as T;
}

export async function fetchProtectedBlob(path: string): Promise<Blob> {
  const send = (token: string | null) =>
    fetch(path, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let res = await send(getAccessToken());
  if (res.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await send(newToken);
    }
  }
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new ApiError(res.status, errJson?.error?.code || 'FILE_ERROR', errJson?.error?.message || 'Failed to load file');
  }
  return res.blob();
}

export async function uploadFileToR2(
  file: File,
  folder: 'materials' | 'questions' | 'avatars' | 'doubts' | 'test-repo',
): Promise<{ key: string; url: string; fileName: string; size: number; contentType: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);

  return apiFetch('/api/files/upload', {
    method: 'POST',
    body: fd,
  });
}
