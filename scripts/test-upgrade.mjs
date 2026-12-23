import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const dir = 'supabase/migrations/';
const sql = async (q, params = []) => (await db.query(q, params)).rows[0];
const write = async (op, sid, payload = {}) => (await sql('select eventfy_write($1,$2,$3) result', [op, sid, JSON.stringify(payload)])).result;
try {
  await db.exec(`create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(),email text,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
grant usage on schema auth to anon,authenticated;
alter default privileges in schema public grant all on tables to authenticated,anon;`);
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const f of files.filter(f => f < '0021' && !f.startsWith('0012'))) {
    await db.exec(readFileSync(dir + f, 'utf8'));
  }
  const account = async name => (await sql("insert into auth.users(email) values($1) returning id", [name + '@example.org'])).id;
  const host = await account('host'), player = await account('player'), visitor = await account('visitor');
  const { id } = await sql(`insert into stories(title,description,max_authors,character_classes,character_races,starting_scene,main_quest,created_by)
values('Legacy','Premise',3,'{Knight}','{Elf}','Start','Quest',$1) returning id`, [host]);
  const hero = await sql("insert into characters(name,class,race,description,user_id,story_id) values('Hero','Knight','Elf','Old',$1,$2) returning id", [host, id]);
  const legacy = await sql("insert into story_messages(story_id,character_id,type,content) values($1,$2,'character','Old move') returning id", [id, hero.id]);
  await db.exec(readFileSync(dir + '0021_eventfy_v2.sql', 'utf8'));
  await db.exec("insert into user_invites(code) values('signup')");
  const claim = () => db.exec(`insert into auth.users(email,raw_user_meta_data) values('invite@example.org','{"signup_invite":"signup"}')`);
  await claim();
  await assert.rejects(claim(), /exhausted/);
  const login = async uid => { await db.exec('set role authenticated'); await sql("select set_config('test.uid',$1,false)", [uid]) };
  await login(host);
  assert.equal((await sql('select content from story_messages where id=$1', [legacy.id])).content, 'Old move');
  assert.equal((await sql('select created_by from stories where id=$1', [id])).created_by, host);
  const privateStory = await write('create', null, { title: 'Private', isPrivate: true, premise: 'Test', mainQuest: 'Go' });
  const { code } = await sql('select code from story_invites where id=$1', [privateStory.inviteId]);
  await login(visitor);
  assert.equal(await sql('select * from stories where id=$1', [privateStory.id]), undefined);
  await assert.rejects(write('join', privateStory.id, {}), /Private/);
  await assert.rejects(write('archive', id), /host/);
  await assert.rejects(write('unlock', privateStory.id, { code: 'bad' }), /Invalid/);
  await write('unlock', privateStory.id, { code });
  assert.equal((await sql('select title from stories where id=$1', [privateStory.id])).title, 'Private');
  assert.equal((await sql('select eventfy_read($1) r', [id])).r[0].messages[0].content, 'Old move');
  await db.exec('set role anon');
  await sql("select set_config('test.uid','',false)");
  assert.equal((await sql('select eventfy_read(null) r')).r.length, 1);
  assert.equal((await sql('select * from eventfy_rankings()')).karma, 10);
  await login(player);
  await assert.rejects(sql('select complete_story($1)', [id]), /permission denied/);
  await assert.rejects(sql("insert into characters(name,class,race,description,user_id,story_id) values('Fake','Knight','Elf','X',$1,$2)", [player, privateStory.id]), /permission denied/);
  await write('join', id, { name: 'Guest', roleClass: 'Knight', ancestry: 'Elf' });
  await write('vote', id);
  const turn = { content: 'Move', clientActionId: 'test', narration: 'Response' };
  await write('action', id, turn);
  assert.equal((await write('action', id, turn)).duplicate, true);
  assert.equal((await sql('select count(*)::int n from story_messages where story_id=$1', [id])).n, 3);
  for (const direction of ['up', 'down', 'down']) await write('karma', null, { messageId: legacy.id, direction });
  assert.equal((await sql('select karma_points from characters where id=$1', [hero.id])).karma_points, 10);
  await login(host);
  await write('complete', id, { narration: 'The end' });
  await assert.rejects(write('action', id, { ...turn, clientActionId: 'next' }), /closed/);
  const clone = await write('clone', id);
  await write('archive', clone.id);
  await write('restart', clone.id, { confirm: true });
  await write('start', clone.id);
  await write('invite', privateStory.id);
  // Exercise the actual bundled browser adapter against the upgraded database.
  const { build } = await import('vite');
  const bundle = await build({
    configFile: false, envFile: false, logLevel: 'error', build: {
      lib: { entry: 'src/lib/hostedApi.ts', formats: ['es'] }, write: false, minify: false,
    }
  });
  const { hostedApi } = await import('data:text/javascript;base64,' + Buffer.from(bundle[0].output[0].code).toString('base64'));
  const api = hostedApi({
    auth: { getSession: async () => ({ data: { session: { user: { id: host } } } }) },
    rpc: async (name, args) => {
      if (name === 'eventfy_read') return { data: (await sql('select eventfy_read($1) r', [args.sid])).r };
      if (name === 'eventfy_write') return { data: await write(args.op, args.sid, args.payload) };
      throw Error(name);
    }
  });
  const old = await api.getStory(id);
  assert.equal(old.story.status, 'completed');
  assert.equal(old.story.isHost, true);
  assert.equal(old.messages[0].characterName, 'Hero');
  assert.equal(old.messages[0].id, legacy.id);
  assert.equal(old.messages[1].clientActionId, 'test');
  assert.equal(old.messages[2].replyToActionId, old.messages[1].id);
  assert.equal(old.messages[3].isFinale, true);
  assert.equal((await api.exportStory(id, 'narration')).messages.length, 2);
  const fresh = await api.createStory({ title: 'V2', premise: 'New', mainQuest: 'Explore', isPrivate: true });
  assert.equal(fresh.story.status, 'open');
  assert.ok(fresh.invite.code);
  assert.equal((await api.createCharacter(fresh.story.id, { name: 'Elf', ancestry: 'Elf', roleClass: 'Scholar' })).character.name, 'Elf');
  assert.equal((await api.listStories({ filter: 'mine', q: 'V2' })).stories.length, 1);
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/rollback/0021_restore_v1_writes.sql', 'utf8'));
  await login(host);
  await sql("insert into story_messages(story_id,type,content) values($1,'narrator','v1 again')", [clone.id]);
  await sql('select complete_story($1)', [clone.id]);
  assert.equal((await api.getStory(clone.id)).story.status, 'completed');
  assert.equal((await api.getStory(id)).messages[0].id, legacy.id);
  console.log('v1 upgrade and v2 operations passed');
} catch (e) { console.error(e.message, e.where, e.detail); process.exitCode = 1 }
finally { await db.close() }
