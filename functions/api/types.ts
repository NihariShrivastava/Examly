import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema.ts';
import type { UserSession } from '../../shared/schemas.ts';

export interface Env {
  DATABASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  DB?: D1Database;
  BUCKET?: R2Bucket;
  JWT_SECRET?: string;
  REFRESH_SECRET?: string;
  ENVIRONMENT?: string;
  EVENT_RETENTION_DAYS?: string;
}

export type AppDB = PostgresJsDatabase<typeof schema>;

export type AppVariables = {
  db: AppDB;
  user: UserSession | null;
};

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
