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

export const pool: Pool =
  globalThis.__dd_pool ?? (globalThis.__dd_pool = new Pool({ connectionString }));
