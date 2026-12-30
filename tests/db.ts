import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url)

/** Bagian lingkungan Supabase yang dipakai migrasi, termasuk hak bawaan yang longgar. */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
    created_at timestamptz default now(), unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant all on storage.buckets, storage.objects to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`

/** `afterMigration` dipanggil setelah tiap migrasi, untuk menguji perubahan pada data yang sudah ada. */
export async function createDatabase(afterMigration?: (db: PGlite, index: number) => Promise<void>): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(SUPABASE_STUB)
  for (const [index, file] of readdirSync(MIGRATIONS).sort().entries()) {
    await db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'))
    await afterMigration?.(db, index)
  }
  return db
}

/** Menjalankan perintah sebagai pengguna tertentu; `null` berarti pengunjung tanpa login. */
export function runAs<T>(db: PGlite, userId: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? ''])
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`)
    return (await tx.query<T>(sql, params)).rows
  })
}

/** Memanggil fungsi database dengan argumen bernama, seperti yang dilakukan Supabase. */
export async function callAs<T>(db: PGlite, userId: string | null, name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (![name, ...Object.keys(args)].every((s) => /^[a-z_]+$/.test(s))) throw new Error('nama tidak sah')
  const list = Object.keys(args).map((key, i) => `${key} => $${i + 1}`).join(', ')
  const rows = await runAs<{ hasil: T }>(db, userId, `select public.${name}(${list}) as hasil`, Object.values(args))
  return rows[0]!.hasil
}
