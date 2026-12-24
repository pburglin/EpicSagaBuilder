import { profiles } from './providers.mjs';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store } from './store.mjs';
import { buildOfflineOpening, generateNarration, generateFinale, generateNarrationStream, generateFinaleStream } from './narrator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
const IMAGE_SERVICE_ENABLED = String(process.env.IMAGE_SERVICE_ENABLED || 'false').toLowerCase() === 'true';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
if (!LOOPBACK_HOSTS.has(HOST)) {
  throw new Error(`Eventfy server refuses non-loopback host "${HOST}". Use 127.0.0.1, localhost, or ::1.`);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const COVER_VARIANTS = ['saltmere', 'astrolabe', 'herbarium', 'bridge', 'vault', 'highland'];

function id(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function inviteCode() {
  return `EV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    handle: user.handle,
    displayName: user.displayName,
    bio: user.bio || '',
    isDemo: Boolean(user.isDemo),
    showImages: Boolean(user.showImages),
    enableAudioNarration: Boolean(user.enableAudioNarration),
    karmaBalance: typeof user.karmaBalance === 'number' ? user.karmaBalance : 10,
    createdAt: user.createdAt,
  };
}

function getKarmaVotesMap(msg) {
  if (msg.karmaVotes && typeof msg.karmaVotes === 'object') {
    return msg.karmaVotes;
  }
  const map = {};
  if (Array.isArray(msg.karmaUserIds)) {
    for (const uid of msg.karmaUserIds) map[uid] = 1;
  }
  return map;
}

function sumKarma(msg) {
  const map = getKarmaVotesMap(msg);
  let total = 0;
  for (const val of Object.values(map)) {
    total += val === -1 ? -1 : 1;
  }
  return total;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) {
      const err = new Error('Payload too large');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Invalid JSON body');
    err.status = 400;
    throw err;
  }
}

export async function createEventfyServer({ dataDir = DATA_DIR, allowTestHeaders = false } = {}) {
  const store = new Store(dataDir);
  await store.init();

  // SSE clients scoped strictly per storyId
  const storyStreams = new Map(); // storyId -> Set<res>
  // In-flight idempotency promises keyed by `${storyId}:${userId}:${clientActionId}`
  const inflightActions = new Map();
  // Per-story serialization queue covering actions, complete, restart, archive, start, characters
  const storyQueues = new Map();

  function runStoryExclusive(storyId, fn) {
    const prev = storyQueues.get(storyId) || Promise.resolve();
    const next = prev.then(fn, fn);
    storyQueues.set(
      storyId,
      next.catch(() => {}).finally(() => {
        if (storyQueues.get(storyId) === next) {
          storyQueues.delete(storyId);
        }
      })
    );
    return next;
  }

  function broadcast(storyId, event, payload) {
    const clients = storyStreams.get(storyId);
    if (!clients || clients.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      try {
        res.write(frame);
      } catch {
        clients.delete(res);
      }
    }
  }

  function getSessionToken(req, url) {
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
    const headerTok = req.headers['x-eventfy-session'];
    if (typeof headerTok === 'string' && headerTok.trim()) return headerTok.trim();
    const queryTok = url?.searchParams.get('session');
    if (queryTok) return queryTok.trim();
    // When browser requests opt into strict per-tab isolation, never fall back to shared cookies.
    if (req.headers['x-eventfy-tab-auth'] === '1') return null;
    const cookies = parseCookies(req.headers.cookie);
    return cookies.eventfy_session || null;
  }

  function getAuthUser(req, url) {
    const token = getSessionToken(req, url);
    if (!token) return null;
    const sess = store.state.sessions[token];
    if (!sess) return null;
    return store.state.users.find((u) => u.id === sess.userId) || null;
  }

  function isParticipant(story, user) {
    if (!user) return false;
    if (story.createdBy === user.id) return true;
    return store.state.characters.some((c) => c.storyId === story.id && c.userId === user.id);
  }

  function hasValidInvite(story, user, inviteParam) {
    if (user) {
      const redeemed = store.state.invites.some(
        (inv) => inv.storyId === story.id && Array.isArray(inv.redeemedBy) && inv.redeemedBy.includes(user.id)
      );
      if (redeemed) return true;
    }
    if (inviteParam) {
      const code = String(inviteParam).trim().toUpperCase();
      return store.state.invites.some((inv) => inv.storyId === story.id && inv.code.toUpperCase() === code && inv.uses < inv.maxUses);
    }
    return false;
  }

  function canAccessStory(story, user, inviteParam) {
    if (!story.isPrivate) return true;
    if (isParticipant(story, user)) return true;
    return hasValidInvite(story, user, inviteParam);
  }

  function storySummary(story, user) {
    const cast = store.state.characters.filter((c) => c.storyId === story.id);
    const msgs = store.state.messages.filter((m) => m.storyId === story.id);
    const host = store.state.users.find((u) => u.id === story.createdBy);
    const myCharacter = user ? cast.find((c) => c.userId === user.id) || null : null;
    const lastMessage = msgs[msgs.length - 1] || null;
    return {
      ...story,
      hostName: host?.displayName || 'Unknown Host',
      hostHandle: host?.handle || 'host',
      characterCount: cast.length,
      messageCount: msgs.length,
      isHost: Boolean(user && story.createdBy === user.id),
      isJoined: Boolean(myCharacter),
      myCharacterId: myCharacter?.id || null,
      myCharacterName: myCharacter?.name || null,
      lastActivityAt: lastMessage?.createdAt || story.updatedAt,
      lastSnippet: lastMessage ? lastMessage.content.slice(0, 150) : story.openingScene.slice(0, 150),
      completionVotes: story.completionVotes || [],
    };
  }

  function decorateMessage(msg, user) {
    const char = msg.characterId ? store.state.characters.find((c) => c.id === msg.characterId) : null;
    const author = msg.userId ? store.state.users.find((u) => u.id === msg.userId) : null;
    const votesMap = getKarmaVotesMap(msg);
    const myVote = user && votesMap[user.id] ? votesMap[user.id] : 0;
    return {
      ...msg,
      karmaCount: sumKarma(msg),
      myKarmaVote: myVote,
      karmaGivenByMe: myVote === 1,
      authorHandle: author?.handle || null,
      characterRole: char ? `${char.ancestry} ${char.roleClass}` : null,
      characterPortraitUrl: char?.portraitUrl || '',
      characterPortraitSeed: char?.portraitSeed || msg.characterName,
    };
  }

  function createSessionForUser(userId) {
    const token = crypto.randomBytes(24).toString('hex');
    store.state.sessions[token] = { userId, createdAt: new Date().toISOString() };
    return token;
  }

  async function serveStatic(res, pathname) {
    let safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    if (safePath === '/' || safePath === '') safePath = '/index.html';
    const fullPath = path.join(DIST_DIR, safePath);
    if (!fullPath.startsWith(DIST_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    try {
      const stat = await fs.stat(fullPath);
      if (stat.isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        const data = await fs.readFile(fullPath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(data);
        return;
      }
    } catch {
      // SPA fallback below
    }
    try {
      const indexHtml = await fs.readFile(path.join(DIST_DIR, 'index.html'));
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(indexHtml);
    } catch {
      sendJson(res, 503, { error: 'Frontend build not found. Run `npm run build` first.' });
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      if (!pathname.startsWith('/api/')) {
        if (method === 'GET' || method === 'HEAD') {
          await serveStatic(res, pathname);
          return;
        }
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      const user = getAuthUser(req, url);

      // --- Health / Meta ---
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: 'eventfy-v2-local',
          narrator: profiles().length ? 'llm+offline-fallback' : 'offline-narrator',
          imageServiceEnabled: IMAGE_SERVICE_ENABLED,
          demoAccounts: store.state.users.filter((u) => u.isDemo).map((u) => ({
            id: u.id,
            handle: u.handle,
            displayName: u.displayName,
            bio: u.bio,
          })),
        });
      }

      // --- Auth ---
      if (method === 'GET' && pathname === '/api/demo-accounts') {
        return sendJson(res, 200, {
          accounts: store.state.users.filter((u) => u.isDemo).map(sanitizeUser),
        });
      }

      if (method === 'GET' && pathname === '/api/me') {
        return sendJson(res, 200, { user: sanitizeUser(user) });
      }

      if (method === 'PATCH' && pathname === '/api/me') {
        if (!user) return sendJson(res, 401, { error: 'Sign in required' });
        const body = await readJsonBody(req);
        if (typeof body.displayName === 'string' && body.displayName.trim()) {
          user.displayName = body.displayName.trim().slice(0, 60);
        }
        if (typeof body.bio === 'string') {
          user.bio = body.bio.trim().slice(0, 240);
        }
        if (typeof body.showImages === 'boolean') user.showImages = body.showImages;
        if (typeof body.enableAudioNarration === 'boolean') user.enableAudioNarration = body.enableAudioNarration;
        await store.persist();
        return sendJson(res, 200, { user: sanitizeUser(user) });
      }

      if (method === 'POST' && pathname === '/api/auth/demo') {
        const body = await readJsonBody(req);
        const handle = String(body.handle || '').trim().toLowerCase();
        const target = store.state.users.find(
          (u) => u.isDemo === true && (u.handle === handle || u.id === body.userId)
        );
        if (!target) return sendJson(res, 404, { error: 'Demo account not found' });
        const token = createSessionForUser(target.id);
        await store.persist();
        const tabScoped = body.tabScoped === true || req.headers['x-eventfy-tab-auth'] === '1';
        const headers = tabScoped
          ? {}
          : { 'Set-Cookie': `eventfy_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` };
        return sendJson(res, 200, { user: sanitizeUser(target), token }, headers);
      }

      if (method === 'POST' && pathname === '/api/auth/guest') {
        const body = await readJsonBody(req);
        const displayName = String(body.displayName || '').trim().slice(0, 50);
        if (displayName.length < 2) {
          return sendJson(res, 400, { error: 'Please enter a display name of at least 2 characters.' });
        }
        const baseHandle = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'guest';
        const handle = `${baseHandle}-${crypto.randomBytes(2).toString('hex')}`;
        const newUser = {
          id: id('user'),
          handle,
          displayName,
          bio: 'Local Eventfy author.',
          isDemo: false,
          showImages: true,
          enableAudioNarration: false,
          karmaBalance: 10,
          createdAt: new Date().toISOString(),
        };
        store.state.users.push(newUser);
        const token = createSessionForUser(newUser.id);
        await store.persist();
        const tabScoped = body.tabScoped === true || req.headers['x-eventfy-tab-auth'] === '1';
        const headers = tabScoped
          ? {}
          : { 'Set-Cookie': `eventfy_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` };
        return sendJson(res, 201, { user: sanitizeUser(newUser), token }, headers);
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const token = getSessionToken(req, url);
        if (token && store.state.sessions[token]) {
          delete store.state.sessions[token];
          await store.persist();
        }
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'eventfy_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }
        );
      }

      // --- Leaderboard ---
      if (method === 'GET' && pathname === '/api/leaderboard') {
        const entries = store.state.users.map((u) => {
          const userActions = store.state.messages.filter((m) => m.role === 'action' && m.userId === u.id);
          const karma = store.state.messages
            .filter((m) => m.userId === u.id)
            .reduce((sum, m) => sum + sumKarma(m), 0);
          const characters = store.state.characters.filter((c) => c.userId === u.id);
          const completedStories = new Set(
            characters
              .map((c) => store.state.stories.find((s) => s.id === c.storyId))
              .filter((s) => s && s.status === 'completed')
              .map((s) => s.id)
          ).size;
          return {
            userId: u.id,
            handle: u.handle,
            displayName: u.displayName,
            isDemo: Boolean(u.isDemo),
            karma,
            actionsPenned: userActions.length,
            charactersCreated: characters.length,
            storiesCompleted: completedStories,
          };
        });
        entries.sort((a, b) => b.karma - a.karma || b.actionsPenned - a.actionsPenned || b.storiesCompleted - a.storiesCompleted);
        return sendJson(res, 200, { entries });
      }

      // --- Profile summary ---
      if (method === 'GET' && pathname === '/api/me/library') {
        if (!user) return sendJson(res, 401, { error: 'Sign in required' });
        const myCharacters = store.state.characters.filter((c) => c.userId === user.id);
        const myStoryIds = new Set([
          ...myCharacters.map((c) => c.storyId),
          ...store.state.stories.filter((s) => s.createdBy === user.id).map((s) => s.id),
        ]);
        const stories = store.state.stories
          .filter((s) => myStoryIds.has(s.id))
          .map((s) => storySummary(s, user))
          .sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
        return sendJson(res, 200, { characters: myCharacters, stories });
      }

      // --- Stories List / Create ---
      if (method === 'GET' && pathname === '/api/stories') {
        const filter = url.searchParams.get('filter') || 'all';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const includeArchived = url.searchParams.get('includeArchived') === 'true';

        let list = store.state.stories.filter((s) => {
          if (!canAccessStory(s, user, null)) return false;
          if (!includeArchived && filter !== 'archived' && s.status === 'archived') return false;
          if (filter === 'open' && s.status !== 'open') return false;
          if (filter === 'active' && s.status !== 'active') return false;
          if (filter === 'completed' && s.status !== 'completed') return false;
          if (filter === 'archived' && s.status !== 'archived') return false;
          if (filter === 'mine' && !isParticipant(s, user)) return false;
          if (q) {
            const hay = `${s.title} ${s.premise} ${s.mainQuest} ${s.tone}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        list = list
          .map((s) => storySummary(s, user))
          .sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());
        return sendJson(res, 200, { stories: list });
      }

      if (method === 'POST' && pathname === '/api/stories') {
        if (!user) return sendJson(res, 401, { error: 'Please sign in to create a story.' });
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        const premise = String(body.premise || '').trim();
        const mainQuest = String(body.mainQuest || '').trim();
        if (title.length < 3 || premise.length < 10 || mainQuest.length < 6) {
          return sendJson(res, 400, { error: 'Title, premise, and main quest are required.' });
        }
        const maxPlayers = Math.min(10, Math.max(2, Number(body.maxPlayers || 4)));
        const theme = ['maritime', 'highland', 'forest', 'river', 'nocturne'].includes(body.theme)
          ? body.theme
          : 'maritime';
        const storyId = id('story');
        const now = new Date().toISOString();
        const newStory = {
          id: storyId,
          title: title.slice(0, 120),
          premise: premise.slice(0, 1000),
          mainQuest: mainQuest.slice(0, 600),
          openingScene: String(body.openingScene || '').trim().slice(0, 1500),
          tone: String(body.tone || 'Atmospheric Fantasy').trim().slice(0, 60),
          theme,
          imageStyle: String(body.imageStyle || 'engraved watercolor ink').trim().slice(0, 80),
          storyMechanics: String(body.storyMechanics || '').trim().slice(0, 600),
          allowedClasses: Array.isArray(body.allowedClasses) && body.allowedClasses.length
            ? body.allowedClasses.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
            : ['Ranger', 'Scholar', 'Artisan', 'Envoy', 'Warden'],
          allowedAncestries: Array.isArray(body.allowedAncestries) && body.allowedAncestries.length
            ? body.allowedAncestries.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
            : ['Human', 'Elf', 'Dwarf', 'Halfling', 'Gnome'],
          maxPlayers,
          status: 'open',
          isPrivate: Boolean(body.isPrivate),
          createdBy: user.id,
          clonedFrom: null,
          round: 1,
          coverVariant: COVER_VARIANTS[store.state.stories.length % COVER_VARIANTS.length],
          createdAt: now,
          updatedAt: now,
          completionVotes: [],
          completedAt: null,
        };
        store.state.stories.push(newStory);

        const openingMsg = {
          id: id('msg'),
          storyId,
          userId: null,
          characterId: null,
          characterName: 'Narrator',
          role: 'narrator',
          chapter: 1,
          round: 1,
          content: buildOfflineOpening(newStory),
          clientActionId: null,
          status: 'confirmed',
          karmaUserIds: [],
          createdAt: now,
        };
        store.state.messages.push(openingMsg);

        let createdInvite = null;
        if (newStory.isPrivate) {
          createdInvite = {
            id: id('inv'),
            storyId,
            code: inviteCode(),
            createdBy: user.id,
            maxUses: 10,
            uses: 0,
            redeemedBy: [],
            createdAt: now,
          };
          store.state.invites.push(createdInvite);
        }

        await store.persist();
        return sendJson(res, 201, {
          story: storySummary(newStory, user),
          invite: createdInvite,
        });
      }

      // --- Story-specific routes ---
      const storyMatch = pathname.match(/^\/api\/stories\/([^/]+)(?:\/(.*))?$/);
      if (storyMatch) {
        const storyId = decodeURIComponent(storyMatch[1]);
        const sub = storyMatch[2] || '';
        const story = store.state.stories.find((s) => s.id === storyId);
        if (!story) return sendJson(res, 404, { error: 'Story not found' });

        const inviteParam = url.searchParams.get('invite') || req.headers['x-eventfy-invite'] || null;

        // Unlock private story with invite code
        if (method === 'POST' && sub === 'unlock') {
          const body = await readJsonBody(req);
          const code = String(body.code || '').trim().toUpperCase();
          if (!code) return sendJson(res, 400, { error: 'Invite code is required.' });
          const inv = store.state.invites.find(
            (i) => i.storyId === story.id && i.code.toUpperCase() === code
          );
          if (!inv) return sendJson(res, 403, { error: 'Invalid invite code for this story.' });
          if (inv.uses >= inv.maxUses) return sendJson(res, 403, { error: 'This invite code has reached its limit.' });
          if (user) {
            if (!inv.redeemedBy.includes(user.id)) {
              inv.redeemedBy.push(user.id);
              inv.uses += 1;
              await store.persist();
            }
          }
          return sendJson(res, 200, { unlocked: true, story: storySummary(story, user) });
        }

        // Enforce privacy on ALL story sub-routes (including direct links, events, export, join, actions)
        if (!canAccessStory(story, user, inviteParam)) {
          return sendJson(res, 403, {
            error: 'This story is private. An invitation code is required to view or join.',
            code: 'PRIVATE_STORY',
            storyTitle: 'Private Chronicle',
            isPrivate: true,
          });
        }

        // GET /api/stories/:id
        if (method === 'GET' && sub === '') {
          const cast = store.state.characters.filter((c) => c.storyId === story.id);
          const msgs = store.state.messages
            .filter((m) => m.storyId === story.id)
            .map((m) => decorateMessage(m, user));
          const hostInvites = user && story.createdBy === user.id
            ? store.state.invites.filter((i) => i.storyId === story.id)
            : [];
          const pendingForUser = user
            ? Object.values(store.state.pendingActions).filter(
                (p) => p.storyId === story.id && p.userId === user.id && p.status !== 'confirmed'
              )
            : [];
          return sendJson(res, 200, {
            story: storySummary(story, user),
            characters: cast,
            messages: msgs,
            invites: hostInvites,
            pendingActions: pendingForUser,
          });
        }

        // GET /api/stories/:id/events (SSE scoped to storyId)
        if (method === 'GET' && sub === 'events') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });
          res.write(`event: connected\ndata: ${JSON.stringify({ storyId: story.id })}\n\n`);
          if (!storyStreams.has(story.id)) storyStreams.set(story.id, new Set());
          const set = storyStreams.get(story.id);
          set.add(res);
          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n');
            } catch {
              clearInterval(heartbeat);
            }
          }, 25000);
          req.on('close', () => {
            clearInterval(heartbeat);
            set.delete(res);
            if (set.size === 0) storyStreams.delete(story.id);
          });
          return;
        }

        // POST /api/stories/:id/characters (atomic seat join serialized per story)
        if (method === 'POST' && sub === 'characters') {
          if (!user) return sendJson(res, 401, { error: 'Please sign in to create a character.' });
          const body = await readJsonBody(req);
          const result = await runStoryExclusive(story.id, async () => {
            if (story.status === 'completed' || story.status === 'archived') {
              return { status: 409, body: { error: 'This story is closed to new characters.' } };
            }
            const cast = store.state.characters.filter((c) => c.storyId === story.id);
            if (cast.some((c) => c.userId === user.id)) {
              return { status: 409, body: { error: 'You already have a character seated in this story.' } };
            }
            if (cast.length >= story.maxPlayers) {
              return { status: 409, body: { error: 'All seats in this story are already filled.' } };
            }
            const name = String(body.name || '').trim();
            const ancestry = String(body.ancestry || '').trim();
            const roleClass = String(body.roleClass || '').trim();
            if (name.length < 2 || !ancestry || !roleClass) {
              return { status: 400, body: { error: 'Character name, ancestry, and class are required.' } };
            }
            const char = {
              id: id('char'),
              storyId: story.id,
              userId: user.id,
              name: name.slice(0, 60),
              ancestry: ancestry.slice(0, 40),
              roleClass: roleClass.slice(0, 40),
              portraitUrl: String(body.portraitUrl || '').trim().slice(0, 400),
              portraitSeed: `${name}-${ancestry}-${roleClass}`.toLowerCase(),
              abilities: String(body.abilities || '').trim().slice(0, 300),
              motivation: String(body.motivation || '').trim().slice(0, 400),
              createdAt: new Date().toISOString(),
            };
            store.state.characters.push(char);
            story.updatedAt = char.createdAt;
            await store.persist();
            broadcast(story.id, 'character_joined', { character: char, story: storySummary(story, null) });
            return { status: 201, body: { character: char, story: storySummary(story, user) } };
          });
          return sendJson(res, result.status, result.body);
        }

        // POST /api/stories/:id/start (host starts open story)
        if (method === 'POST' && sub === 'start') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) return sendJson(res, 403, { error: 'Only the host can start this story.' });
          const result = await runStoryExclusive(story.id, async () => {
            if (story.status === 'completed' || story.status === 'archived') {
              return { status: 409, body: { error: 'Cannot start a completed or archived story.' } };
            }
            story.status = 'active';
            story.updatedAt = new Date().toISOString();
            await store.persist();
            broadcast(story.id, 'story_updated', { story: storySummary(story, null) });
            return { status: 200, body: { story: storySummary(story, user) } };
          });
          return sendJson(res, result.status, result.body);
        }

        // POST /api/stories/:id/actions (durable, user-scoped, serialized per story, recoverable)
        if (method === 'POST' && sub === 'actions') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          const body = await readJsonBody(req);
          const clientActionId = String(body.clientActionId || '').trim();
          const content = String(body.content || '').trim();
          if (!clientActionId || clientActionId.length < 4) {
            return sendJson(res, 400, { error: 'A durable clientActionId is required.' });
          }
          if (content.length < 2) {
            return sendJson(res, 400, { error: 'Describe your character’s intention before submitting.' });
          }

          const myChar = store.state.characters.find((c) => c.storyId === story.id && c.userId === user.id);
          if (!myChar) {
            return sendJson(res, 403, { error: 'Take a seat with a character before acting in this story.' });
          }

          // User-scoped idempotency key prevents cross-user collisions/replays
          const idempKey = `${story.id}:${user.id}:${clientActionId}`;
          const wantsStream = String(req.headers.accept || '').toLowerCase().includes('text/event-stream');
          let sseOpen = false;
          const emitSse = (event, data) => {
            if (!wantsStream) return;
            if (!sseOpen) {
              sseOpen = true;
              res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-store, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
                'X-Content-Type-Options': 'nosniff',
              });
            }
            try {
              res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
            } catch {
              // ignore broken pipe
            }
          };

          // 1. Await inflight BEFORE checking existingAction so racing requests wait for full narration
          if (inflightActions.has(idempKey)) {
            const result = await inflightActions.get(idempKey);
            return sendJson(res, result.status, result.body);
          }

          // 2. Execute strictly serialized per story (prevents racing with complete/restart/other actions)
          const work = runStoryExclusive(story.id, async () => {
            if (story.status === 'completed' || story.status === 'archived') {
              return { status: 409, body: { error: 'This story is read-only.' } };
            }

            // Check existing user-scoped action (confirmed OR unfinished from a crash/restart)
            const existingAction = store.state.messages.find(
              (m) =>
                m.storyId === story.id &&
                m.userId === user.id &&
                m.role === 'action' &&
                m.clientActionId === clientActionId
            );
            if (existingAction) {
              let existingNarration = store.state.messages.find(
                (m) => m.storyId === story.id && m.role === 'narrator' && m.replyToActionId === existingAction.id
              );
              // Recover unfinished action that was persisted before process restart without its narration
              if (!existingNarration) {
                const recentBefore = store.state.messages.filter(
                  (m) => m.storyId === story.id && m.id !== existingAction.id
                );
                const narration = await generateNarration({
                  story,
                  character: myChar,
                  actionText: existingAction.content,
                  recentMessages: recentBefore,
                  round: existingAction.round || story.round,
                });
                const narrNow = new Date().toISOString();
                existingNarration = {
                  id: id('msg'),
                  storyId: story.id,
                  userId: null,
                  characterId: null,
                  characterName: 'Narrator',
                  role: 'narrator',
                  chapter: existingAction.chapter || 1,
                  round: existingAction.round || story.round,
                  content: narration.text,
                  provider: narration.provider,
                  recovered: true,
                  replyToActionId: existingAction.id,
                  clientActionId: null,
                  status: 'confirmed',
                  karmaUserIds: [],
                  karmaVotes: {},
                  createdAt: narrNow,
                };
                store.state.messages.push(existingNarration);
                existingAction.status = 'confirmed';
                story.updatedAt = narrNow;
                delete store.state.pendingActions[idempKey];
                await store.persist();
                broadcast(story.id, 'message_created', { message: decorateMessage(existingNarration, null) });
                broadcast(story.id, 'story_updated', { story: storySummary(story, null) });
                return {
                  status: 200,
                  body: {
                    idempotent: true,
                    recovered: true,
                    actionMessage: decorateMessage(existingAction, user),
                    narrationMessage: decorateMessage(existingNarration, user),
                    story: storySummary(story, user),
                  },
                };
              }
              return {
                status: 200,
                body: {
                  idempotent: true,
                  actionMessage: decorateMessage(existingAction, user),
                  narrationMessage: decorateMessage(existingNarration, user),
                  story: storySummary(story, user),
                },
              };
            }

            // 3. Optional simulated 429 for reproducible retry testing (disabled by default)
            if (allowTestHeaders && req.headers['x-simulate-429'] === 'true') {
              store.state.pendingActions[idempKey] = {
                clientActionId,
                storyId: story.id,
                userId: user.id,
                characterId: myChar.id,
                content: content.slice(0, 2000),
                status: 'rate_limited',
                retryAfterSeconds: 2,
                error: 'Narrator is briefly busy (HTTP 429). Your draft is saved—retry safely.',
                updatedAt: new Date().toISOString(),
              };
              await store.persist();
              return {
                status: 429,
                headers: { 'Retry-After': '2' },
                body: {
                  error: 'Narrator is briefly busy (HTTP 429). Your draft is saved—retry safely.',
                  clientActionId,
                  retryable: true,
                  retryAfterSeconds: 2,
                },
              };
            }

            // 4. Persist pending + action BEFORE awaiting model generation
            const now = new Date().toISOString();
            if (story.status === 'open') {
              story.status = 'active';
            }

            const recentBefore = store.state.messages.filter((m) => m.storyId === story.id);
            const actionCountBefore = recentBefore.filter((m) => m.role === 'action').length;
            const round = Math.floor(actionCountBefore / Math.max(1, store.state.characters.filter((c) => c.storyId === story.id).length)) + 1;
            const chapter = Math.max(1, Math.floor(actionCountBefore / 2) + 1);

            const actionMessage = {
              id: id('msg'),
              storyId: story.id,
              userId: user.id,
              characterId: myChar.id,
              characterName: myChar.name,
              role: 'action',
              chapter,
              round,
              content: content.slice(0, 2000),
              clientActionId,
              status: 'pending',
              karmaUserIds: [],
              karmaVotes: {},
              createdAt: now,
            };

            store.state.pendingActions[idempKey] = {
              clientActionId,
              storyId: story.id,
              userId: user.id,
              characterId: myChar.id,
              actionMessageId: actionMessage.id,
              content: content.slice(0, 2000),
              status: 'pending',
              updatedAt: now,
            };
            store.state.messages.push(actionMessage);
            await store.persist();

            broadcast(story.id, 'action_pending', {
              clientActionId,
              actionMessageId: actionMessage.id,
              characterName: myChar.name,
              storyId: story.id,
            });

            // 5. Now await narrator model generation (opt-in streaming; never save partial output)
            let narration;
            try {
              narration = wantsStream
                ? await generateNarrationStream({
                    story,
                    character: myChar,
                    actionText: content,
                    recentMessages: recentBefore,
                    round,
                  }, (text) => emitSse('delta', { text }))
                : await generateNarration({
                    story,
                    character: myChar,
                    actionText: content,
                    recentMessages: recentBefore,
                    round,
                  });
            } catch (streamErr) {
              // Do NOT save partial output; leave pending action recoverable on retry.
              store.state.pendingActions[idempKey] = {
                ...store.state.pendingActions[idempKey],
                status: streamErr?.status === 429 ? 'rate_limited' : 'failed',
                error: 'The narrator was interrupted. Retry your move safely.',
                updatedAt: new Date().toISOString(),
              };
              await store.persist();
              return {
                status: streamErr?.status === 429 ? 429 : 502,
                body: {
                  error: streamErr?.status === 429 ? 'All narrators are busy. Retry shortly.' : 'The narrator was interrupted. Retry your move safely.',
                  retryable: true,
                  retryAfterSeconds: streamErr?.retryAfterSeconds,
                },
              };
            }

            const narrNow = new Date().toISOString();
            const narrationMessage = {
              id: id('msg'),
              storyId: story.id,
              userId: null,
              characterId: null,
              characterName: 'Narrator',
              role: 'narrator',
              chapter,
              round,
              content: narration.text,
              provider: narration.provider,
              replyToActionId: actionMessage.id,
              clientActionId: null,
              status: 'confirmed',
              karmaUserIds: [],
              karmaVotes: {},
              createdAt: narrNow,
            };
            actionMessage.status = 'confirmed';
            store.state.messages.push(narrationMessage);

            story.round = round;
            story.updatedAt = narrNow;
            delete store.state.pendingActions[idempKey];
            await store.persist();

            broadcast(story.id, 'message_created', { message: decorateMessage(actionMessage, null) });
            broadcast(story.id, 'message_created', { message: decorateMessage(narrationMessage, null) });
            broadcast(story.id, 'story_updated', { story: storySummary(story, null) });

            return {
              status: 201,
              body: {
                idempotent: false,
                actionMessage: decorateMessage(actionMessage, user),
                narrationMessage: decorateMessage(narrationMessage, user),
                story: storySummary(story, user),
              },
            };
          });

          inflightActions.set(idempKey, work);
          try {
            const result = await work;
            if (sseOpen) {
              if (result.status >= 200 && result.status < 300) {
                emitSse('done', result.body);
              } else {
                emitSse('error', { status: result.status, ...result.body });
              }
              res.end();
              return;
            }
            return sendJson(res, result.status, result.body, result.headers || {});
          } finally {
            inflightActions.delete(idempKey);
          }
        }

        // POST /api/stories/:id/vote-complete (participant completion vote)
        if (method === 'POST' && sub === 'vote-complete') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (!isParticipant(story, user)) {
            return sendJson(res, 403, { error: 'Only participants can vote to complete this story.' });
          }
          if (story.status === 'completed' || story.status === 'archived') {
            return sendJson(res, 409, { error: 'This story is already closed.' });
          }
          if (!Array.isArray(story.completionVotes)) story.completionVotes = [];
          const idx = story.completionVotes.indexOf(user.id);
          if (idx >= 0) {
            story.completionVotes.splice(idx, 1);
          } else {
            story.completionVotes.push(user.id);
          }
          story.updatedAt = new Date().toISOString();
          await store.persist();
          broadcast(story.id, 'vote_updated', { completionVotes: story.completionVotes, story: storySummary(story, null) });
          return sendJson(res, 200, { completionVotes: story.completionVotes, story: storySummary(story, user) });
        }

        // POST /api/stories/:id/complete (host-only, serialized per story, generates Finale, locks read-only)
        if (method === 'POST' && sub === 'complete') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) {
            return sendJson(res, 403, { error: 'Only the host can complete this story.' });
          }
          const wantsStream = String(req.headers.accept || '').toLowerCase().includes('text/event-stream');
          let sseOpen = false;
          const emitSse = (event, data) => {
            if (!wantsStream) return;
            if (!sseOpen) {
              sseOpen = true;
              res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-store, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
                'X-Content-Type-Options': 'nosniff',
              });
            }
            try {
              res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
            } catch {
              // ignore broken pipe
            }
          };
          const result = await runStoryExclusive(story.id, async () => {
            if (story.status === 'completed') {
              return { status: 409, body: { error: 'Story is already completed.' } };
            }
            const cast = store.state.characters.filter((c) => c.storyId === story.id);
            const msgs = store.state.messages.filter((m) => m.storyId === story.id);
            let finale;
            try {
              finale = wantsStream
                ? await generateFinaleStream({ story, characters: cast, messages: msgs }, (text) => emitSse('delta', { text }))
                : await generateFinale({ story, characters: cast, messages: msgs });
            } catch {
              return {
                status: 502,
                body: { error: 'Could not write the ending. Try again shortly.', retryable: true },
              };
            }
            const now = new Date().toISOString();
            const finaleMsg = {
              id: id('msg'),
              storyId: story.id,
              userId: null,
              characterId: null,
              characterName: 'Narrator',
              role: 'narrator',
              chapter: Math.max(1, story.round + 1),
              round: story.round + 1,
              isFinale: true,
              provider: finale.provider,
              content: finale.text,
              clientActionId: null,
              status: 'confirmed',
              karmaUserIds: [],
              karmaVotes: {},
              createdAt: now,
            };
            store.state.messages.push(finaleMsg);
            story.status = 'completed';
            story.completedAt = now;
            story.updatedAt = now;
            await store.persist();
            broadcast(story.id, 'message_created', { message: decorateMessage(finaleMsg, null) });
            broadcast(story.id, 'story_updated', { story: storySummary(story, null) });
            return { status: 200, body: { story: storySummary(story, user), finale: decorateMessage(finaleMsg, user) } };
          });
          if (sseOpen) {
            if (result.status >= 200 && result.status < 300) {
              emitSse('done', result.body);
            } else {
              emitSse('error', { status: result.status, ...result.body });
            }
            res.end();
            return;
          }
          return sendJson(res, result.status, result.body);
        }

        // POST /api/stories/:id/clone (host-only, fresh cast)
        if (method === 'POST' && sub === 'clone') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) {
            return sendJson(res, 403, { error: 'Only the host can clone this story.' });
          }
          const now = new Date().toISOString();
          const newId = id('story');
          const cloned = {
            ...story,
            id: newId,
            title: `${story.title} (New Cast)`,
            status: 'open',
            clonedFrom: story.id,
            round: 1,
            completionVotes: [],
            completedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          store.state.stories.push(cloned);
          store.state.messages.push({
            id: id('msg'),
            storyId: newId,
            userId: null,
            characterId: null,
            characterName: 'Narrator',
            role: 'narrator',
            chapter: 1,
            round: 1,
            content: buildOfflineOpening(cloned),
            clientActionId: null,
            status: 'confirmed',
            karmaUserIds: [],
            createdAt: now,
          });
          await store.persist();
          return sendJson(res, 201, { story: storySummary(cloned, user) });
        }

        // POST /api/stories/:id/archive (host-only, serialized per story)
        if (method === 'POST' && sub === 'archive') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) {
            return sendJson(res, 403, { error: 'Only the host can archive this story.' });
          }
          const result = await runStoryExclusive(story.id, async () => {
            story.status = 'archived';
            story.updatedAt = new Date().toISOString();
            await store.persist();
            broadcast(story.id, 'story_updated', { story: storySummary(story, null) });
            return { status: 200, body: { story: storySummary(story, user) } };
          });
          return sendJson(res, result.status, result.body);
        }

        // POST /api/stories/:id/restart (host-only, serialized per story, confirmed restart preserving setup and cast)
        if (method === 'POST' && sub === 'restart') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) {
            return sendJson(res, 403, { error: 'Only the host can restart this story.' });
          }
          const body = await readJsonBody(req);
          if (body.confirm !== true) {
            return sendJson(res, 400, { error: 'Confirmation is required to restart a story.' });
          }
          const result = await runStoryExclusive(story.id, async () => {
            store.state.messages = store.state.messages.filter((m) => m.storyId !== story.id);
            for (const key of Object.keys(store.state.pendingActions)) {
              if (key.startsWith(`${story.id}:`)) delete store.state.pendingActions[key];
            }
            const now = new Date().toISOString();
            story.status = 'open';
            story.round = 1;
            story.completionVotes = [];
            story.completedAt = null;
            story.updatedAt = now;
            const opening = {
              id: id('msg'),
              storyId: story.id,
              userId: null,
              characterId: null,
              characterName: 'Narrator',
              role: 'narrator',
              chapter: 1,
              round: 1,
              provider: 'offline-narrator',
              content: buildOfflineOpening(story),
              clientActionId: null,
              status: 'confirmed',
              karmaUserIds: [],
              karmaVotes: {},
              createdAt: now,
            };
            store.state.messages.push(opening);
            await store.persist();
            broadcast(story.id, 'story_restarted', { story: storySummary(story, null), opening: decorateMessage(opening, null) });
            return { status: 200, body: { story: storySummary(story, user), opening: decorateMessage(opening, user) } };
          });
          return sendJson(res, result.status, result.body);
        }

        // POST /api/stories/:id/invites (host-only)
        if (method === 'POST' && sub === 'invites') {
          if (!user) return sendJson(res, 401, { error: 'Sign in required' });
          if (story.createdBy !== user.id) {
            return sendJson(res, 403, { error: 'Only the host can create invites.' });
          }
          const inv = {
            id: id('inv'),
            storyId: story.id,
            code: inviteCode(),
            createdBy: user.id,
            maxUses: 10,
            uses: 0,
            redeemedBy: [],
            createdAt: new Date().toISOString(),
          };
          store.state.invites.push(inv);
          await store.persist();
          return sendJson(res, 201, { invite: inv });
        }

        // GET /api/stories/:id/export?mode=full|narration
        if (method === 'GET' && sub === 'export') {
          const mode = url.searchParams.get('mode') === 'narration' ? 'narration' : 'full';
          const cast = store.state.characters.filter((c) => c.storyId === story.id);
          const msgs = store.state.messages
            .filter((m) => m.storyId === story.id && (mode === 'full' || m.role === 'narrator'))
            .map((m) => decorateMessage(m, user));
          return sendJson(res, 200, {
            mode,
            story: storySummary(story, user),
            characters: cast,
            messages: msgs,
            exportedAt: new Date().toISOString(),
          });
        }
      }

      // --- Peer Up/Down Karma (costs voter 1 karma point for a new vote; withdrawing refunds 1 point) ---
      const karmaMatch = pathname.match(/^\/api\/messages\/([^/]+)\/karma$/);
      if (method === 'POST' && karmaMatch) {
        if (!user) return sendJson(res, 401, { error: 'Sign in required' });
        const msgId = decodeURIComponent(karmaMatch[1]);
        const msg = store.state.messages.find((m) => m.id === msgId);
        if (!msg) return sendJson(res, 404, { error: 'Message not found' });
        const story = store.state.stories.find((s) => s.id === msg.storyId);
        if (!story || !canAccessStory(story, user, null)) {
          return sendJson(res, 403, { error: 'Access denied' });
        }
        if (msg.userId && msg.userId === user.id) {
          return sendJson(res, 400, { error: 'You cannot vote karma on your own action.' });
        }
        const body = await readJsonBody(req).catch(() => ({}));
        const direction = body.direction === 'down' || body.direction === -1 ? -1 : 1;

        const votesMap = { ...getKarmaVotesMap(msg) };
        const prevVote = votesMap[user.id] || 0;
        const currentBalance = typeof user.karmaBalance === 'number' ? user.karmaBalance : 10;

        if (prevVote === direction) {
          // Withdrawing existing vote refunds the 1-point cost
          delete votesMap[user.id];
          user.karmaBalance = currentBalance + 1;
        } else if (prevVote === 0) {
          // New vote costs 1 karma point
          if (currentBalance < 1) {
            return sendJson(res, 400, { error: 'Not enough karma points (voting costs 1 point).' });
          }
          votesMap[user.id] = direction;
          user.karmaBalance = currentBalance - 1;
        } else {
          // Switching +1 <-> -1 keeps the same 1-point cost
          votesMap[user.id] = direction;
          user.karmaBalance = currentBalance;
        }

        msg.karmaVotes = votesMap;
        msg.karmaUserIds = Object.entries(votesMap)
          .filter(([, v]) => v === 1)
          .map(([k]) => k);
        await store.persist();
        const decorated = decorateMessage(msg, user);
        broadcast(msg.storyId, 'karma_updated', { messageId: msg.id, karmaCount: decorated.karmaCount });
        return sendJson(res, 200, { message: decorated, karmaBalance: user.karmaBalance });
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const status = err?.status || 500;
      sendJson(res, status, { error: status === 500 ? 'Internal server error' : err.message });
    }
  });

  return { server, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { server } = await createEventfyServer();
  server.listen(PORT, HOST, () => {
    console.log(`Eventfy v2 server listening strictly on http://${HOST}:${PORT}`);
  });
}
