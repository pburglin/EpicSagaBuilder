import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const dir = 'supabase/migrations/';
const releasePath = 'supabase/release/eventfy_v2.sql';
const rollbackPath = 'supabase/rollback/0021_restore_v1_writes.sql';

const sqlOne = async (q, params = []) => (await db.query(q, params)).rows[0];

try {
  // 0. Assert release script embeds the EXACT byte-for-byte body of 0021_eventfy_v2.sql
  const raw0021 = readFileSync(`${dir}0021_eventfy_v2.sql`, 'utf8');
  const lines0021 = raw0021.trimEnd().split('\n');
  const exactBody = lines0021
    .slice(lines0021.findIndex((l) => l.trim() === 'begin;') + 1, lines0021.map((l) => l.trim()).lastIndexOf('commit;'))
    .join('\n');
  const releaseSql = readFileSync(releasePath, 'utf8');
  assert.ok(releaseSql.includes(exactBody), 'release SQL must embed exact body of 0021_eventfy_v2.sql');
  assert.ok(releaseSql.includes("SET LOCAL lock_timeout = '5s';"), 'release SQL must set short lock_timeout');
  assert.ok(releaseSql.includes('EVENTFY_V2_RELEASE_COMPLETE'), 'release SQL must include distinctive marker');

  // 1. Bootstrap minimal Supabase auth stubs & roles
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text default 'secret-hash', raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to authenticated, anon;
  `);

  // 2. Apply v1 migrations 0001..0020 (skipping 0012 replaced by 0013)
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files.filter((f) => f < '0021' && !f.startsWith('0012'))) {
    await db.exec(readFileSync(dir + f, 'utf8'));
  }

  // 3. Seed realistic v1 rows across all 7 public tables
  const host = (await sqlOne("insert into auth.users(email) values('host@example.org') returning id")).id;
  const player = (await sqlOne("insert into auth.users(email) values('player@example.org') returning id")).id;
  const pubStory = (await sqlOne(
    `insert into stories(title,description,max_authors,character_classes,character_races,starting_scene,main_quest,created_by,is_private)
     values('Public Harbor','Foggy quay',4,'{Scout}','{Human}','Pier','Find bell',$1,false) returning id`,
    [host]
  )).id;
  const privStory = (await sqlOne(
    `insert into stories(title,description,max_authors,character_classes,character_races,starting_scene,main_quest,created_by,is_private)
     values('Private Vault','Hidden ledger',3,'{Auditor}','{Halfling}','Cellar','Check tally',$1,true) returning id`,
    [host]
  )).id;
  const hero = (await sqlOne(
    "insert into characters(name,class,race,description,user_id,story_id) values('Vesper','Scout','Human','Lantern bearer',$1,$2) returning id",
    [host, pubStory]
  )).id;
  await sqlOne(
    "insert into story_messages(story_id,character_id,type,content) values($1,$2,'character','I raise the lantern.') returning id",
    [pubStory, hero]
  );
  await sqlOne(
    "insert into karma_points(character_id,points,reason,created_by) values($1,2,'Good opening',$2) returning id",
    [hero, hero]
  );
  await sqlOne(
    "insert into story_rounds(story_id,round_number,first_character_id) values($1,1,$2) returning id",
    [pubStory, hero]
  );
  await sqlOne("insert into user_invites(code) values('V1-SIGNUP') returning id");

  // 4. Verify wrong-project guard aborts BEFORE creating backup schema or mutating v1
  await db.exec('create table public.other_app_table(id int primary key)');
  await assert.rejects(() => db.exec(releaseSql), /unexpected non-Eventfy tables/);
  await db.exec('rollback;');
  assert.equal(await sqlOne("select 1 from pg_namespace where nspname='eventfy_backup_v1'"), undefined);
  await db.exec('drop table public.other_app_table');
  console.log('PASS: foreign-project guard aborted cleanly with zero changes');

  // 5. Execute the EXACT self-contained release script
  const results = await db.exec(releaseSql);
  const markerResult = results.find((r) => r.rows?.[0]?.release_marker === 'EVENTFY_V2_RELEASE_COMPLETE');
  assert.ok(markerResult, 'Expected distinctive EVENTFY_V2_RELEASE_COMPLETE marker row');
  const row = markerResult.rows[0];
  assert.equal(Number(row.users_count), Number(row.backup_users_count));
  assert.equal(Number(row.stories_count), Number(row.backup_stories_count));
  assert.equal(Number(row.stories_count), 2);
  assert.equal(Number(row.characters_count), Number(row.backup_characters_count));
  assert.equal(Number(row.messages_count), Number(row.backup_messages_count));
  assert.equal(Number(row.karma_count), Number(row.backup_karma_count));
  assert.equal(Number(row.rounds_count), Number(row.backup_rounds_count));
  assert.equal(Number(row.invites_count), Number(row.backup_invites_count));
  assert.ok(Number(row.backup_policies_count) > 0, 'Expected policies snapshot rows');
  assert.ok(Number(row.backup_grants_count) > 0, 'Expected grants snapshot rows');
  const anonSmoke = results.find((r) => r.rows?.[0]?.anon_visible_public_stories !== undefined);
  assert.equal(Number(anonSmoke.rows[0].anon_visible_public_stories), 1, 'anon eventfy_read must see only the 1 public story');
  console.log('PASS: release script committed with verified backup counts, anon smoke check, and marker');

  // 6. Verify backup schema has NO auth tables and is denied to anon & authenticated
  const authBackup = await sqlOne(
    "select 1 from information_schema.tables where table_schema='eventfy_backup_v1' and table_name like '%auth%'"
  );
  assert.equal(authBackup, undefined, 'eventfy_backup_v1 must not copy auth secrets');
  await db.exec('set role anon');
  await assert.rejects(() => db.query('select * from eventfy_backup_v1.stories'), /permission denied/);
  await db.exec('set role authenticated');
  await sqlOne("select set_config('test.uid',$1,false)", [player]);
  await assert.rejects(() => db.query('select * from eventfy_backup_v1.users'), /permission denied/);
  await db.exec('reset role');
  console.log('PASS: eventfy_backup_v1 isolated from anon & authenticated with no auth secrets');

  // 7. Re-running release script must abort (v2 already installed guard)
  await assert.rejects(() => db.exec(releaseSql), /already exists/);
  await db.exec('rollback;');
  console.log('PASS: re-run blocked by v2-already-installed guard');

  // 8. Verify rollback restores v1 writes while keeping backup intact
  await db.exec(readFileSync(rollbackPath, 'utf8'));
  await db.exec('set role authenticated');
  await sqlOne("select set_config('test.uid',$1,false)", [host]);
  await db.query("insert into story_messages(story_id,type,content) values($1,'narrator','Rollback check')", [pubStory]);
  await db.query('select complete_story($1)', [privStory]);
  await db.exec('reset role');
  assert.equal(Number((await sqlOne('select count(*)::int n from eventfy_backup_v1.stories')).n), 2);
  console.log('PASS: rollback restored v1 writes and preserved eventfy_backup_v1 intact');

  console.log('\nEventfy v2 Release SQL PGlite rehearsal PASSED.');
} catch (err) {
  console.error('RELEASE TEST FAILED:', err);
  process.exitCode = 1;
} finally {
  await db.close();
}
