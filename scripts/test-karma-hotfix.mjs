import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema if not exists public;
    create table public.users (id uuid primary key default gen_random_uuid(), username text);
    create table public.characters (id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id), karma_points integer not null default 0);

    -- Reproduce exact legacy 0011 ambiguity bug (WHERE user_id = $1 with param named user_id)
    CREATE OR REPLACE FUNCTION public.calculate_user_karma(user_id uuid)
    RETURNS integer
    LANGUAGE plpgsql
    SECURITY DEFINER
    AS $$
    DECLARE
      total_karma integer;
    BEGIN
      SELECT COALESCE(SUM(karma_points), 0)
      INTO total_karma
      FROM characters
      WHERE user_id = $1;
      RETURN total_karma;
    END;
    $$;
  `);

  const u1 = (await db.query("insert into public.users(username) values('alice') returning id")).rows[0].id;
  const u2 = (await db.query("insert into public.users(username) values('bob') returning id")).rows[0].id;
  await db.query('insert into public.characters(user_id, karma_points) values($1, 7), ($1, 5), ($2, 10)', [u1, u2]);

  // 1. Confirm legacy function throws 42702 ambiguous column reference
  await assert.rejects(
    () => db.query('select public.calculate_user_karma($1)', [u1]),
    (err) => err?.code === '42702' || /ambiguous/i.test(String(err?.message))
  );
  console.log('PASS: legacy calculate_user_karma reproduces 42702 ambiguity');

  // 2. Apply 0022 hotfix migration
  const hotfixSql = readFileSync('supabase/migrations/0022_fix_calculate_user_karma.sql', 'utf8');
  const results = await db.exec(hotfixSql);
  const smoke = results.find((r) => r.rows?.[0]?.karma_checked_users !== undefined);
  assert.equal(Number(smoke?.rows?.[0]?.karma_checked_users), 2);

  // 3. Verify exact sums and signature behavior (named arg + positional arg)
  const aPos = (await db.query('select public.calculate_user_karma($1) as k', [u1])).rows[0].k;
  const bNamed = (await db.query('select public.calculate_user_karma(user_id => $1) as k', [u2])).rows[0].k;
  assert.equal(aPos, 12);
  assert.equal(bNamed, 10);

  // 4. Verify SECURITY DEFINER and fixed search_path
  const meta = (await db.query(`
    select p.prosecdef, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'calculate_user_karma'
  `)).rows[0];
  assert.equal(meta.prosecdef, true);
  assert.ok(Array.isArray(meta.proconfig) && meta.proconfig.some((c) => c.startsWith('search_path=pg_catalog, public')));

  console.log('PASS: 0022 hotfix preserves signature/SECURITY DEFINER/search_path and fixes 42702');
} catch (err) {
  console.error('HOTFIX TEST FAILED:', err);
  process.exitCode = 1;
} finally {
  await db.close();
}
