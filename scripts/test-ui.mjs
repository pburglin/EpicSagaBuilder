import { createRequire } from 'node:module';
const {
  JSDOM
} = createRequire(import.meta.url)('jsdom');
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { build } from 'vite';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
// Bundle into an isolated directory so a UI test never replaces a real deployment.
const outDir = mkdtempSync('./.ui-test-');
process.on('exit', () => rmSync(outDir, {
  recursive: true,
  force: true
}));
await build({
  envFile: false,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': '"https://test.invalid"',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '"test"',
    'import.meta.env.VITE_USE_MOCK_LLM': '"false"',
    'import.meta.env.VITE_LLM_API_ENDPOINT': '"https://model.invalid/v1/chat/completions"',
    'import.meta.env.VITE_LLM_API_KEY': '"fixture"',
    'import.meta.env.VITE_LLM_MODEL_NAME': '"unavailable-test-model"',
    'import.meta.env.VITE_INVITE_CODE_MODE': '"none"'
  },
  build: {
    outDir
  },
  logLevel: 'error'
});
const dom = new JSDOM('<div id="root"></div>', {
  url: 'https://app.invalid/',
  pretendToBeVisual: true
});
const w = dom.window;
for (const key of ['window', 'document', 'location', 'history', 'localStorage', 'sessionStorage', 'HTMLElement', 'MutationObserver', 'HTMLInputElement', 'self', 'requestAnimationFrame', 'cancelAnimationFrame']) globalThis[key] = w[key];
w.matchMedia = () => ({
  matches: false
});
w.scrollTo = () => {};
w.URL.createObjectURL = URL.createObjectURL;
w.URL.revokeObjectURL = URL.revokeObjectURL;
const hero = {
  id: 'c',
  name: 'Nova',
  class: 'Mage',
  race: 'Elf',
  user_id: 'u',
  story_id: 's',
  karma_points: 5,
  status: 'active'
};
const story = {
  id: 's',
  title: 'Moon Quest',
  image_url: 'https://images.invalid/moon.png',
  description: 'Find the relic',
  characters: [hero],
  status: 'active',
  created_at: '2025-01-01',
  max_authors: 4,
  current_authors: 1,
  character_classes: ['Mage'],
  character_races: ['Elf'],
  main_quest: 'Explore the ruins',
  starting_scene: 'Night',
  image_style: 'anime style'
};
const user = {
  id: 'u',
  username: 'Reader',
  characters: [hero],
  email: 'reader@example.org',
  theme_preference: 'light'
};
globalThis.WebSocket = w.WebSocket = class {
  readyState = 0;
  addEventListener() {}
  removeEventListener() {}
  close() {
    this.readyState = 3;
  }
};
const requests = [];
const failures = [],
  writes = [];
const goto = p => {
  history.pushState({}, '', p);
  w.dispatchEvent(new w.PopStateEvent('popstate'));
};
w.HTMLElement.prototype.scrollIntoView = () => {};
w.addEventListener('error', e => failures.push(e.message));
globalThis.fetch = w.fetch = async (url, options = {}) => {
  const u = new URL(url);
  if (u.host === 'model.invalid') {
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) return Response.json({
      message: 'This model is not available in your subscription tier'
    }, { status: 403 });
    if (requests.length === 2) return Response.json({
      object: 'error', message: 'Rate limit exceeded', type: 'rate_limited',
      param: null, code: '1300', raw_status_code: 429
    }, { status: 429, headers: { 'Retry-After': '1' } });
    return Response.json({ choices: [{ message: { content: 'Nova finds a path.' }, finish_reason: 'stop' }] });
  }
  if (options.body && ['POST', 'PATCH'].includes(options.method) && u.pathname.startsWith('/rest/')) writes.push([u.pathname, JSON.parse(options.body)]);
  if (u.pathname === '/rest/v1/rpc/increment_story_authors') return Response.json(null);
  if (u.pathname === '/rest/v1/story_messages' && options.method === 'POST') return Response.json({
    id: 'msg',
    ...JSON.parse(options.body)
  });
  if (u.pathname === '/rest/v1/rpc/start_story_round') return Response.json('round');
  if (u.pathname === '/rest/v1/rpc/record_player_action') return Response.json(null);
  const single = new Headers(options.headers).get('accept')?.includes('object');
  const row = {
    stories: story,
    users: user,
    characters: hero
  }[u.pathname.split('/').at(-1)];
  if (u.hostname === 'test.invalid' && row) return Response.json(single ? row : [row]);
  if (u.pathname === '/rest/v1/story_messages') return Response.json([]);
  if (u.pathname === '/auth/v1/token') return Response.json({
    user,
    access_token: 'test',
    expires_in: 3600,
    refresh_token: 'test',
    token_type: 'bearer'
  });
  failures.push(u.pathname);
  throw Error('Unexpected request');
};
const html = readFileSync(resolve(outDir, 'index.html'), 'utf8');
const bundle = html.match(/src="\/(assets\/index-[^"]+\.js)"/)[1];
const file = resolve(outDir, bundle);
assert.ok(readFileSync(file, 'utf8').includes('https://test.invalid'));
const refreshTest = process.argv.includes('--refresh');
if (refreshTest) {
  localStorage.setItem('sb-test-auth-token', JSON.stringify({
    user, access_token: 'test', refresh_token: 'test', token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600
  }));
  history.replaceState({}, '', '/stories/s/session');
}
await import(file);
const $ = s => document.querySelector(s);
const wait = async fn => {
  for (let i = 0; i < 120; i++) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 20));
  }
  throw Error('Missing ' + fn + ' at ' + location.pathname + ' ' + document.body.textContent.slice(0, 220) + ' ' + failures);
};
const click = async s => {
  await wait(() => $(s));
  $(s).click();
};
const text = t => wait(() => document.body.textContent.includes(t));
const route = async p => {
  await click('a[href="' + p + '"]');
  await wait(() => location.pathname === p);
};
const fill = (sel, value) => {
  const input = $(sel);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
  input.dispatchEvent(new w.Event('input', {
    bubbles: true
  }));
};
try {
  if (refreshTest) {
    const ready = () => $('input[placeholder="describe your action..."]') && !$('[role=alert]');
    await wait(ready);
    assert.equal(location.pathname, '/stories/s/session');
    assert.equal(writes.filter(([p]) => p.endsWith('/start_story_round')).length, 1);
    for (const storyId of ['t', 's']) {
      const count = writes.length;
      goto('/stories/' + storyId + '/session');
      await wait(() => writes.length > count && ready());
    }
    assert.equal(writes.filter(([p]) => p.endsWith('/start_story_round')).length, 3);
    assert.deepEqual(failures, []);
    console.log('PASS direct authenticated session load and switching stories twice');
    process.exit(0);
  }
  await text('Moon Quest');
  async function failCover() {
    const cover = $('img[alt="Moon Quest"]');
    assert.ok(cover);
    cover.dispatchEvent(new w.Event('error'));
    await wait(() => $('[role=img][aria-label="Moon Quest"]'));
    const color = $('[role=img][aria-label="Moon Quest"]').style.backgroundColor;
    assert.ok(color);
    return color;
  }
  const coverColor = await failCover();
  const avatar = $('[role=img][aria-label="Nova"]');
  assert.ok(avatar.classList.contains('rounded-full'));
  assert.notEqual(avatar.style.backgroundColor, coverColor);
  await route('/faq');
  await text('Frequently Asked Questions');
  await route('/terms');
  await wait(() => $('h1')?.textContent.includes('Terms'));
  await route('/stories');
  await text('Moon Quest');
  await route('/stories/s');
  await text('Available Classes');
  assert.equal(await failCover(), coverColor);
  console.log('PASS broken cover uses same color on card and detail, missing avatar is circular');
  const quest = [...document.querySelectorAll('h2')].find(h => h.textContent.includes('Main Quest'));
  assert.ok(quest);
  quest.click();
  await text('Explore the ruins');
  await route('/leaderboard');
  await text('Reader');
  await text('5 karma');
  console.log('PASS home, featured data, FAQ, terms, story listing, details and leaderboard');
  await route('/');
  await click('main button');
  await wait(() => $('input[type=email]'));
  await click('form p button');
  await text('Create Account');
  await click('form p button');
  fill('input[type=email]', user.email);
  fill('input[type=password]', 'test-password');
  await click('form button[type=submit]');
  await text(user.email);
  await route('/profile');
  await text('User Profile');
  await wait(() => $('input')?.value === 'Reader');
  console.log('PASS auth modal, registration switch, sign in, profile hydration');
  fill('input[type=text]', 'NewReader');
  await click('form button[type=submit]');
  await wait(() => writes.some(([path, b]) => path.endsWith('/users') && b.username === 'NewReader'));
  goto('/stories/new');
  await wait(() => $('[name=title]'));
  for (const [name, v] of Object.entries({
    title: 'Trial',
    description: 'A story',
    mainQuest: 'Explore',
    startingScene: 'Night',
    characterClasses: 'Mage, Bard',
    characterRaces: 'Elf'
  })) fill('[name=' + name + ']', v);
  await click('[name=isPrivate]');
  await click('form button[type=submit]');
  await wait(() => location.pathname === '/stories');
  const created = writes.find(([p]) => p.endsWith('/stories'))[1];
  assert.deepEqual(created.character_classes, ['Mage', 'Bard']);
  assert.equal(created.is_private, true);
  assert.equal(writes.filter(([p]) => p.endsWith('/story_messages')).length, 3);
  console.log('PASS profile save, private story submission, classes and three narrator messages');
  goto('/stories/s/create-character');
  await wait(() => $('[name=name]'));
  fill('[name=name]', 'Nova');
  fill('[name=description]', 'Traveler');
  await click('form button[type=submit]');
  await wait(() => location.pathname === '/stories/s/session');
  const inserted = writes.find(([p]) => p.endsWith('/characters'))[1];
  assert.equal(inserted.race, 'Elf');
  assert.equal(inserted.class, 'Mage');
  console.log('PASS character creation, race/class defaults, session navigation');
  const action = 'input[placeholder="describe your action..."]';
  await wait(() => $(action) && !$(action).disabled);
  fill(action, 'Search the cave');
  await click('form button[type=submit]');
  await text('subscription tier');
  const retry = '[role=alert] button';
  assert.equal(writes.filter(([p]) => p.endsWith('/start_story_round')).length, 1);
  assert.equal(writes.filter(([p]) => p.endsWith('/story_messages')).length, 4);
  await click(retry);
  await text('rate limit');
  assert.ok($(retry).disabled);
  await wait(() => !$(retry).disabled);
  assert.equal(requests.length, 2);
  await click(retry);
  await wait(() => writes.filter(([p]) => p.endsWith('/start_story_round')).length === 2);
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[0].messages, requests[2].messages);
  assert.equal(writes.filter(([p]) => p.endsWith('/story_messages')).length, 5);
  assert.equal(writes.filter(([p]) => p.endsWith('/record_player_action')).length, 1);
  assert.equal($(retry), null);
  console.log('PASS tier denial, Mistral 1300 cooldown and retry without duplicate actions');
  assert.ok(writes.some(([p, b]) => p.endsWith('/record_player_action') && b.character_id === 'c'));
  const sent = writes.filter(([p]) => p.endsWith('/story_messages')).slice(-2);
  assert.equal(sent[0][1][0].content, 'Search the cave');
  assert.equal(sent[1][1].type, 'narrator');
  assert.match(sent[1][1].content, /Nova/);
  console.log('PASS player action, simulated provider response, round advancement');
  for (let turn = 3; turn <= 12; turn++) {
    await wait(() => !$(action).disabled);
    fill(action, 'Continue exploring');
    await click('form button[type=submit]');
    await wait(() => writes.filter(([p]) => p.endsWith('/start_story_round')).length === turn);
  }
  assert.equal(requests.length, 15); // 11 narrations, two denied attempts and two maintenance calls.
  console.log('PASS eleven turns with two batched context updates');
  assert.deepEqual(failures, []);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  w.close();
  process.exit(process.exitCode || 0);
}
