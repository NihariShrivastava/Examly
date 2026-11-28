import { drizzle, type PgRemoteDatabase } from 'drizzle-orm/pg-proxy';
import * as schema from '../../../db/schema.ts';
import type { Env } from '../types.ts';

function formatPgLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'NULL';
  }
  if (val instanceof Date) {
    return `'${val.toISOString().replace(/'/g, "''")}'`;
  }
  if (typeof val === 'object') {
    const json = JSON.stringify(val).replace(/\0/g, '').replace(/'/g, "''");
    return `'${json}'`;
  }
  const str = String(val).replace(/\0/g, '').replace(/'/g, "''");
  return `'${str}'`;
}

/**
 * Replaces $1, $2, ... placeholders outside single-quoted string literals.
 */
function bindPgParams(sqlText: string, params: unknown[]): string {
  if (!params || params.length === 0) return sqlText;

  let out = '';
  let i = 0;
  let inSingleQuote = false;

  while (i < sqlText.length) {
    const ch = sqlText[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sqlText[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      i++;
      continue;
    }

    if (!inSingleQuote && ch === '$' && i + 1 < sqlText.length && sqlText[i + 1] >= '1' && sqlText[i + 1] <= '9') {
      let j = i + 1;
      while (j < sqlText.length && sqlText[j] >= '0' && sqlText[j] <= '9') j++;
      const idx = Number(sqlText.slice(i + 1, j)) - 1;
      if (idx >= 0 && idx < params.length) {
        out += formatPgLiteral(params[idx]);
        i = j;
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

export function createSupabaseDrizzle(env: Env): PgRemoteDatabase<typeof schema> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const apiKey = (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !apiKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be configured.');
  }

  return drizzle(
    async (sqlText, params, method) => {
      const boundSql = bindPgParams(sqlText, params);
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/drizzle_query`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query_sql: boundSql,
          query_method: method,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        throw new Error(`Supabase DB query error (${res.status}): ${errText}`);
      }

      const data = (await res.json()) as unknown[];
      return { rows: Array.isArray(data) ? data : [] };
    },
    { schema },
  );
}
