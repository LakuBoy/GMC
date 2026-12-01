// Neon Postgres over HTTP. Always pass values as parameters, never build them into the SQL text.
import { neon, neonConfig, type NeonQueryFunction } from '@neondatabase/serverless';
import type { Pool } from 'pg';
import { fetchWithRetry } from './http';

// Short network failures happen; try again when the connection was never made.
neonConfig.fetchFunction = (url: string, options: RequestInit) => fetchWithRetry(url, options);

let client: NeonQueryFunction<false, false> | undefined;
function connect() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  client ||= neon(process.env.DATABASE_URL);
  return client;
}

// sql`select ... where id = ${id}` returns the rows.
// Name the row you expect, as in sql<{ n: number }>`select ... as n`. The database does not check it.
export type Row = Record<string, any>;
export const sql = <T = Row>(strings: TemplateStringsArray, ...values: unknown[]) => (
  connect()(strings, ...values) as unknown as Promise<T[]>
);

// The shape @auth/pg-adapter expects from a "pg" client.
export const adapterClient = {
  query: (text: string, params?: unknown[]) => connect().query(text, params, { fullResults: true }),
} as unknown as Pool;
