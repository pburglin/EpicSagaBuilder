import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesFromChildren, matchRoutes, MemoryRouter } from 'react-router-dom';
import { renderToBuffer } from '@react-pdf/renderer';
import App from '../src/App';
import { StoryPDF } from '../src/components/StoryPDF';
import * as stories from '../src/lib/story-service';
import * as users from '../src/lib/user-service';
import { voteOnAction } from '../src/lib/karma-service';
import { supabase } from '../src/lib/supabase';
import { subscribeToStoryMessages } from '../src/lib/supabase-realtime';
import { createCharacter, archiveCharacter, getCharacterInStory } from '../src/lib/character-service';
import { signInWithEmail } from '../src/lib/auth';
import { LLMFactory } from '../src/lib/llm-factory';
globalThis.window = {};
const routes = App().props.children.props.children.props.children;
const tree = createRoutesFromChildren(routes.props.children);
const paths = ['/', '/faq', '/terms', '/stories', '/profile', '/leaderboard', '/stories/new', '/stories/s', '/stories/s/create-character', '/stories/s/session'];
for (const path of paths) {
  const [match] = matchRoutes(tree, path);
  assert.equal(match.route.path, path.replace(/\/s(?=\/|$)/, '/:id'));
  if (path.startsWith('/stories/s')) assert.equal(match.params.id, 's');
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{routes}</MemoryRouter>);
  if (['/', '/faq', '/terms'].includes(path)) assert.match(html, /<h1/);
}
console.log('PASS ten routes, parameters and initial renders');
const calls = [];
let reply,
  status = 200;
globalThis.mockFetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.hostname, 'test.invalid');
  calls.push({
    path: u.pathname,
    query: u.searchParams,
    body: init.body && JSON.parse(init.body),
    method: init.method
  });
  return Response.json(reply, {
    status
  });
};
const last = () => calls.at(-1);
status = 400;
reply = {
  message: 'Invalid login credentials'
};
assert.ok((await signInWithEmail('test@example.org', 'dummy')).error);
assert.equal(last().path, '/auth/v1/token');
status = 200;
reply = {
  id: 'u',
  username: 'Reader',
  show_images: false,
  enable_audio_narration: true
};
assert.equal((await users.createProfile('u', 'Reader')).username, 'Reader');
assert.equal((await users.getProfile('u')).enableAudioNarration, true);
await users.updateProfile('u', {
  showImages: false,
  enableAudioNarration: true
});
assert.deepEqual(last().body, {
  show_images: false,
  enable_audio_narration: true
});
assert.equal(last().query.get('id'), 'eq.u');
console.log('PASS rejected login and profile creation, read and preferences');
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
reply = {
  id: 's',
  title: 'Moon',
  description: 'A journey',
  characters: [hero, {
    ...hero,
    id: 'd',
    status: 'archived'
  }]
};
assert.equal((await stories.loadStoryWithCharacters('s')).characters.length, 2);
const story = await stories.loadStoryWithCharacters('s', true);
assert.equal(story.characters.length, 1);
assert.equal(story.characters[0].karmaPoints, 5);
reply = {
  ...hero,
  karma_points: 0
};
const player = await createCharacter({
  ...hero,
  userId: 'u',
  storyId: 's'
});
assert.equal(player.userId, 'u');
assert.equal(calls.at(-2).path, '/rest/v1/rpc/increment_story_authors');
assert.equal(last().body.karma_points, 0);
reply = [hero];
assert.equal((await getCharacterInStory('c', 's')).name, 'Nova');
assert.equal(last().query.get('id'), 'eq.c');
await voteOnAction('c', 'other', true);
assert.deepEqual(calls.slice(-2).map(call => call.body.points), [1, -1]);
await archiveCharacter('c', 's');
assert.equal(last().path, '/rest/v1/rpc/archive_character');
status = 403;
await assert.rejects(createCharacter({
  storyId: 's'
}), /Failed to join/);
status = 200;
console.log('PASS story mapping, active filter, character join, archive and denied join');
reply = 'r';
assert.equal(await stories.startNewRound('s'), 'r');
await stories.recordPlayerAction('r', 'c');
assert.deepEqual(last().body, {
  round_id: 'r',
  character_id: 'c'
});
reply = {
  id: 'm',
  story_id: 's',
  character_id: 'c',
  content: 'Go',
  type: 'character'
};
const message = await stories.sendCharacterMessage('s', 'c', 'Go');
assert.equal(message.characterId, 'c');
assert.equal(last().body[0].content, 'Go');
reply = {
  ...reply,
  type: 'narrator',
  content: 'Welcome'
};
await stories.sendNarratorMessage('s', 'Welcome');
assert.equal(last().body.type, 'narrator');
const originalChannel = supabase.channel;
const originalRemove = supabase.removeChannel;
let listener, received, statusListener, removed;
supabase.removeChannel = async channel => { removed = channel; };
supabase.channel = () => ({
  on(event, options, cb) {
    assert.equal(options.filter, 'story_id=eq.s');
    listener = cb;
    return this;
  },
  subscribe(cb) { statusListener = cb; }
});
const stop = subscribeToStoryMessages('s', row => {
  received = row;
}, error => {
  throw error;
});
listener({
  new: {
    ...reply,
    type: 'character',
    created_at: '2025-01-01'
  }
});
assert.equal(received.characterId, 'c');
assert.equal(received.createdAt, '2025-01-01');
stop();
assert.ok(removed);
listener({ new: { ...reply, character_id: 'late' } });
statusListener('CHANNEL_ERROR');
assert.equal(received.characterId, 'c');
supabase.channel = originalChannel;
supabase.removeChannel = originalRemove;

// Exercise the SDK's actual joining state without opening a network connection.
const originalConnect = supabase.realtime.connect;
supabase.realtime.connect = () => {};
const watch = () => subscribeToStoryMessages('s', () => {}, err => { throw err; });
const stopFirst = watch();
const stopSecond = watch();
assert.equal(new Set(supabase.getChannels().map(c => c.topic)).size, 2);
stopFirst();
stopSecond();
const stopThird = watch();
stopThird();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(supabase.getChannels().length, 0);
supabase.realtime.connect = originalConnect;
await supabase.realtime.disconnect();
console.log('PASS overlapping Supabase joins, immediate re-entry, teardown and stale callbacks');
reply = [{
  ...reply,
  characters: hero
}];
const [intro] = await stories.loadStoryMessages('s');
assert.equal(intro.storyId, 's');
assert.equal(intro.character.name, 'Nova');
reply = [1, 2, 3, 4, 5].map(id => ({
  id
}));
await stories.restartStory('s');
assert.equal(last().method, 'DELETE');
assert.equal(last().query.get('id'), 'in.(4,5)');
assert.equal(last().query.get('story_id'), 'eq.s');
await stories.completeStory('s');
assert.equal(last().path, '/rest/v1/rpc/complete_story');
console.log('PASS rounds, player actions, messages, restart retention and completion');
const llm = await LLMFactory.create(story);
assert.match((await llm.generateResponse('action')).text, /Nova/);
assert.match((await llm.generateResponse('finale')).text, /victorious/);
for (const showPlayerCharacters of [true, false]) {
  const messages = [intro, ...Array.from({
    length: 15
  }, (_, i) => ({
    ...message,
    id: String(i)
  }))];
  for (const item of messages) item.content = JSON.stringify({
    text: "Test",
    imageUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=="
  });
  const pdf = await renderToBuffer(<StoryPDF {...{
    story,
    messages,
    showPlayerCharacters
  }} authors={[]} />);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length > 1, showPlayerCharacters);
}
console.log('PASS mock action and finale, PDF generation, pagination and filtering');
