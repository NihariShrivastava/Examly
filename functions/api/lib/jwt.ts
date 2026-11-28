import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '../../../shared/constants.ts';

export interface AccessTokenPayload {
  sub: string;
  username: string;
  role: UserRole;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  role: UserRole;
  type: 'refresh';
}

const DEFAULT_DEV_JWT = 'catalyst-fallback-dev-jwt-secret-change-in-prod-2026';
const DEFAULT_DEV_REFRESH = 'catalyst-fallback-dev-refresh-secret-change-in-prod-2026';

function getSecretBytes(secret: string | undefined, fallback: string): Uint8Array {
  return new TextEncoder().encode(secret && secret.length >= 16 ? secret : fallback);
}

export async function signAccessToken(
  payload: Omit<AccessTokenPayload, 'type'>,
  secret?: string,
): Promise<string> {
  return new SignJWT({ ...payload, type: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(getSecretBytes(secret, DEFAULT_DEV_JWT));
}

export async function verifyAccessToken(
  token: string,
  secret?: string,
): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretBytes(secret, DEFAULT_DEV_JWT));
    if (payload.type !== 'access' || typeof payload.sub !== 'string') return null;
    return {
      sub: payload.sub,
      username: String(payload.username ?? ''),
      role: payload.role as UserRole,
      type: 'access',
    };
  } catch {
    return null;
  }
}

export async function signRefreshToken(
  payload: Omit<RefreshTokenPayload, 'type'>,
  secret?: string,
): Promise<string> {
  return new SignJWT({ ...payload, type: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecretBytes(secret, DEFAULT_DEV_REFRESH));
}

export async function verifyRefreshToken(
  token: string,
  secret?: string,
): Promise<RefreshTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretBytes(secret, DEFAULT_DEV_REFRESH));
    if (payload.type !== 'refresh' || typeof payload.sub !== 'string') return null;
    return {
      sub: payload.sub,
      role: payload.role as UserRole,
      type: 'refresh',
    };
  } catch {
    return null;
  }
}
