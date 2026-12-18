/**
 * Runs the real Supabase migrations inside PGlite (Postgres compiled to WASM)
 * with a minimal shim of Supabase's `auth` schema and API roles. This exercises
 * actual SQL, constraints, grants and RLS policies without Docker.
 *
 * It is NOT a full Supabase: GoTrue, PostgREST and storage are absent. Running
 * the same suite against `supabase start` remains a pending verification step.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../supabase/migrations");

const AUTH_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    email_confirmed_at timestamptz,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
`;

export type Role = "anon" | "authenticated" | "service_role";
export type Db = Awaited<ReturnType<typeof createTestDb>>;

export async function createTestDb() {
  const pg = new PGlite();
  await pg.exec(AUTH_SHIM);
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    try {
      await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }

  /** Run fn inside a transaction as the given API role / user (rolled back on error). */
  async function as<T>(role: Role, userId: string | null, fn: (tx: Transaction) => Promise<T>) {
    return pg.transaction(async (tx) => {
      const claims = userId ? JSON.stringify({ sub: userId, role }) : JSON.stringify({ role });
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      await tx.exec(`set local role ${role}`);
      return fn(tx);
    });
  }

  return {
    pg,
    as,
    /** Query as an authenticated user. */
    user<T = Record<string, unknown>>(userId: string, sql: string, params: unknown[] = []) {
      return as("authenticated", userId, async (tx) => (await tx.query<T>(sql, params)).rows);
    },
    anon<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      return as("anon", null, async (tx) => (await tx.query<T>(sql, params)).rows);
    },
    service<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      return as("service_role", null, async (tx) => (await tx.query<T>(sql, params)).rows);
    },
    /** First column of the first row, as service_role. */
    async serviceValue(sql: string, params: unknown[] = []) {
      const rows = await as("service_role", null, async (tx) => (await tx.query<Record<string, unknown>>(sql, params)).rows);
      return Object.values(rows[0] ?? {})[0];
    },
    /** Superuser query (test setup only). */
    async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      return (await pg.query<T>(sql, params)).rows;
    },
    async createUser(email: string, opts: { confirmed?: boolean; name?: string } = {}) {
      const id = randomUUID();
      await pg.query(
        "insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4)",
        [id, email, opts.confirmed === false ? null : new Date(), { display_name: opts.name ?? email.split("@")[0] }],
      );
      return id;
    },
  };
}

export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: createHash("sha256").update(token, "utf8").digest("hex") };
}

/** Assert a promise rejects and return the Postgres error message. */
export async function rejects(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected the operation to be rejected, but it succeeded");
}
