import { Pool } from "pg";

// One connection string for every environment: the local Postgres in dev,
// Supabase's pooled connection string in production. Server-side only —
// RLS has no policies, so nothing is reachable except through this pool.
const connectionString =
  process.env.DATABASE_URL ?? "postgresql://localhost:5432/daily_delta";

declare global {
  // eslint-disable-next-line no-var
  var __dd_pool: Pool | undefined;
}

// Supabase's pooler requires TLS but its chain isn't in Node's CA store;
// sslmode=require in the URL means "encrypt, don't verify" here, matching libpq.
// pg would treat the URL param as verify-full and reject the pooler's cert, so
// strip it from the string and configure ssl explicitly instead.
const ssl = /sslmode=require/.test(connectionString)
  ? { rejectUnauthorized: false }
  : undefined;
const cleaned = connectionString.replace(/[?&]sslmode=require/, "");

export const pool: Pool =
  globalThis.__dd_pool ??
  (globalThis.__dd_pool = new Pool({ connectionString: cleaned, ssl }));
