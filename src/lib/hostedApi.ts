import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../types/supabase';
import type { Character, Story, StoryMessage, User } from '../types';
import type { localApi } from './api';
import { checked } from './cloud';
import { ApiError } from './apiError';
import { readSseEvents } from './sseStream';

type Tables = Database['public']['Tables'];
type Snapshot = Tables['stories']['Row'] & {
  v2_phase: 'open' | 'active' | 'archived' | null;
  tone: string | null; theme: Story['theme'] | null; completed_at: string | null;
  host: string | null; votes: string[] | null; total: number; actions: number;
  latest: { created_at: string; content: string } | null;
  cast: (Tables['characters']['Row'] & { handle: string | null; motivation: string | null })[] | null;
  invites: { id: string; code: string; created_by: string; created_at: string; max_uses: number; redeemed_by: string[] }[] | null;
  messages: (Tables['story_messages']['Row'] & {
    client_action_id: string | null; reply_to: string | null; finale: boolean; provider: string | null;
    votes: { user_id: string; value: number }[] | null;
  })[] | null;
};

function decode(row: Snapshot, uid?: string) {
  const cast = row.cast ?? [];
  const active = cast.filter(c => c.status === 'active');
  const mine = active.find(c => c.user_id === uid);
  const portrait = (url?: string | null) => url || import.meta.env.VITE_DEFAULT_CHARACTER_IMAGE || '';
  const characters: Character[] = active.map(c => ({
    id: c.id, storyId: c.story_id, userId: c.user_id, name: c.name, ancestry: c.race, roleClass: c.class,
    portraitUrl: portrait(c.image_url), portraitSeed: c.name, abilities: c.description,
    motivation: c.motivation || '', createdAt: c.created_at,
  }));
  const updated = row.latest?.created_at || row.created_at;
  const story: Story = {
    id: row.id, title: row.title, premise: row.description, mainQuest: row.main_quest,
    openingScene: row.starting_scene, tone: row.tone || 'Fantasy', theme: row.theme || 'maritime',
    imageStyle: row.image_style || 'anime style', storyMechanics: row.story_mechanics || '',
    allowedClasses: row.character_classes, allowedAncestries: row.character_races, maxPlayers: row.max_authors,
    status: row.v2_phase === 'archived' ? 'archived' : row.status === 'completed' ? 'completed' : row.v2_phase || 'active',
    isPrivate: row.is_private, createdBy: row.created_by || '', clonedFrom: row.cloned_from,
    round: Math.max(1, row.actions), coverVariant: row.image_url || '', createdAt: row.created_at, updatedAt: updated,
    completionVotes: row.votes || [], completedAt: row.completed_at, hostName: row.host || 'Storyteller',
    hostHandle: row.host || '', characterCount: active.length, messageCount: row.total,
    isHost: !!uid && uid === row.created_by, isJoined: !!mine, myCharacterId: mine?.id || null,
    myCharacterName: mine?.name || null, lastActivityAt: updated, lastSnippet: row.latest?.content || row.description,
  };
  let turns = 0;
  const messages: StoryMessage[] = (row.messages || []).map(m => {
    const c = cast.find(a => a.id === m.character_id);
    const votes = m.votes || [];
    const myVote = votes.find(v => v.user_id === uid)?.value;
    if (m.type === 'character') turns++;
    return {
      id: m.id, storyId: m.story_id, userId: c?.user_id || null, characterId: m.character_id,
      characterName: c?.name || 'Narrator', role: m.type === 'character' ? 'action' : 'narrator',
      chapter: Math.max(1, Math.ceil(turns / 2)), round: Math.max(1, turns), content: m.content, isFinale: m.finale,
      provider: m.provider || undefined, replyToActionId: m.reply_to || undefined, clientActionId: m.client_action_id,
      status: 'confirmed', karmaUserIds: votes.map(v => v.user_id), karmaCount: votes.reduce((n, v) => n + v.value, 0),
      myKarmaVote: myVote, karmaGivenByMe: !!myVote, authorHandle: c?.handle || null, characterRole: c?.class || null,
      characterPortraitUrl: portrait(c?.image_url), characterPortraitSeed: c?.name || '', createdAt: m.created_at,
    };
  });
  const invites = (row.invites || []).map(i => ({
    id: i.id, storyId: row.id, code: i.code, createdBy: i.created_by, maxUses: i.max_uses,
    uses: i.redeemed_by.length, redeemedBy: i.redeemed_by, createdAt: i.created_at,
  }));
  return { story, characters, messages, invites, pendingActions: [] };
}

export function hostedApi(db: SupabaseClient<Database>): typeof localApi {
  const session = async () => checked(await db.auth.getSession()).session;
  async function profile(): Promise<User | null> {
    const id = (await session())?.user.id;
    if (!id) return null;
    const u = checked(await db.from('users').select('*').eq('id', id).single());
    if (!u) throw new Error('Profile unavailable.');
    const karmaBalance = checked(await db.rpc('calculate_user_karma', { user_id: id })) || 0;
    return {
      id, handle: u.username, displayName: u.username, bio: u.bio, isDemo: false, showImages: u.show_images,
      enableAudioNarration: u.enable_audio_narration, karmaBalance, createdAt: u.created_at
    };
  }
  async function read(sid: string | null) {
    const uid = (await session())?.user.id;
    const rows = checked(await db.rpc('eventfy_read', { sid })) as unknown as Snapshot[];
    return rows.map(row => decode(row, uid));
  }
  async function write(op: string, sid: string | null, payload: Json = {}) {
    return checked(await db.rpc('eventfy_write', { op, sid, payload })) as { id: string; inviteId?: string; duplicate?: boolean };
  }
  async function getStory(id: string, code?: string | null) {
    let [data] = await read(id);
    if (!data && code && await session()) {
      try {
        await write('unlock', id, { code });
      } catch {
        throw new ApiError('Invalid or expired invitation', 403, { code: 'PRIVATE_STORY' });
      }
      [data] = await read(id);
    }
    if (!data) throw new ApiError('Private or unavailable story', 403, { code: 'PRIVATE_STORY' });
    return data;
  }
  async function change(op: string, id: string | null, payload: Json = {}) {
    const result = await write(op, id, payload);
    const data = await getStory(result.id);
    return { ...data, invite: data.invites.find(i => i.id === result.inviteId)!, idempotent: !!result.duplicate };
  }
  async function narrate(
    id: string,
    content: string,
    finale = false,
    options?: { onDelta?: (text: string) => void; onReset?: () => void }
  ) {
    const token = (await session())?.access_token;
    if (!token) throw new ApiError('Sign in first', 401);
    const retryHint = finale
      ? 'Could not write the ending. Try again shortly.'
      : 'Your move is saved — retry shortly.';
    let response: Response;
    try {
      response = await fetch('/.netlify/functions/narrate', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
          Accept: options?.onDelta ? 'text/event-stream, application/json' : 'application/json',
        },
        body: JSON.stringify({ id, content, finale }),
      });
    } catch {
      options?.onReset?.();
      throw new ApiError('Could not reach the narrator. ' + retryHint, 502, {
        retryable: true,
      });
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.ok && contentType.includes('text/event-stream')) {
      let doneResult: { narration: string; provider: string; summary?: string } | null = null;
      try {
        await readSseEvents<Record<string, unknown>>(response, (event, data) => {
          if (event === 'delta' && typeof data?.text === 'string' && data.text.length > 0) {
            options?.onDelta?.(data.text);
          } else if (event === 'done') {
            const narration = typeof data?.narration === 'string' ? data.narration.trim() : '';
            const provider = typeof data?.provider === 'string' ? data.provider.trim() : '';
            if (!narration || !provider) {
              throw new ApiError('The narrator sent an incomplete reply. ' + retryHint, 502, { retryable: true });
            }
            doneResult = {
              narration,
              provider,
              summary: typeof data?.summary === 'string' ? data.summary : undefined,
            };
          } else if (event === 'error') {
            const status = typeof data?.status === 'number' ? data.status : 502;
            const retryAfterSeconds = typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
            const msg = typeof data?.error === 'string' && data.error.trim()
              ? data.error.trim()
              : status === 429
              ? 'All narrators are busy. Retry shortly.'
              : 'Narrator unavailable. ' + retryHint;
            throw new ApiError(msg, status, {
              retryable: status === 429 || status >= 500,
              retryAfterSeconds,
            });
          }
        });
      } catch (err) {
        options?.onReset?.();
        if (err instanceof ApiError) throw err;
        throw new ApiError('The narrator stopped before finishing. ' + retryHint, 502, {
          retryable: true,
        });
      }
      if (!doneResult) {
        options?.onReset?.();
        throw new ApiError('The narrator stopped before finishing. ' + retryHint, 502, {
          retryable: true,
        });
      }
      return doneResult;
    }

    let raw: string;
    try {
      raw = await response.text();
    } catch {
      options?.onReset?.();
      throw new ApiError('Could not reach the narrator. ' + retryHint, 502, {
        retryable: true,
      });
    }
    let data: Record<string, unknown> | null = null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      } catch {
        data = null;
      }
    }
    const retryAfter = Number(response.headers.get('Retry-After')) || undefined;
    if (!response.ok) {
      options?.onReset?.();
      const safeMessage =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error.trim()
          : response.status === 429
          ? 'All narrators are busy. Retry shortly.'
          : response.status === 504
          ? 'The narrator took too long to respond. ' + retryHint
          : 'Narrator unavailable. ' + retryHint;
      throw new ApiError(safeMessage, response.status, {
        retryable: response.status === 429 || response.status >= 500,
        retryAfterSeconds: retryAfter,
      });
    }
    const narration = typeof data?.narration === 'string' ? data.narration.trim() : '';
    const provider = typeof data?.provider === 'string' ? data.provider.trim() : '';
    if (!narration || !provider) {
      options?.onReset?.();
      throw new ApiError('The narrator sent an incomplete reply. ' + retryHint, 502, {
        retryable: true,
      });
    }
    const summary = typeof data?.summary === 'string' ? data.summary : undefined;
    if (options?.onDelta) options.onDelta(narration);
    return { narration, provider, summary };
  }
  const noDemo = async (): Promise<never> => { throw new Error('Use email sign-in.'); };
  return {
    getMe: async () => ({ user: await profile() }), getDemoAccounts: async () => ({ accounts: [] }),
    signInDemo: noDemo, signInGuest: noDemo, signOut: async () => { const { error } = await db.auth.signOut(); if (error) throw error; },
    async updateProfile(patch) {
      const id = (await session())?.user.id;
      if (!id) throw new Error('Sign in first');
      checked(await db.from('users').update({
        username: patch.displayName, bio: patch.bio,
        show_images: patch.showImages, enable_audio_narration: patch.enableAudioNarration
      }).eq('id', id));
      return { user: (await profile())! };
    },
    async getMyLibrary() {
      const uid = (await session())?.user.id;
      const rows = await read(null);
      return {
        characters: rows.flatMap(r => r.characters.filter(c => c.userId === uid)),
        stories: rows.map(r => r.story).filter(s => s.isJoined || s.isHost)
      };
    },
    getLeaderboard: async () => ({ entries: checked(await db.rpc('eventfy_rankings', {})) || [] }),
    async listStories({ filter = 'all', q = '', includeArchived = false } = {}) {
      const stories = (await read(null)).map(r => r.story).filter(s =>
        (includeArchived || s.status !== 'archived') &&
        (filter === 'all' || filter === s.status || (filter === 'mine' && (s.isHost || s.isJoined))) &&
        [s.title, s.premise, s.mainQuest, s.hostName].join(' ').toLowerCase().includes(q.trim().toLowerCase())
      );
      return { stories };
    },
    getStory, createStory: p => change('create', null, p), startStory: id => change('start', id),
    cloneStory: id => change('clone', id), archiveStory: id => change('archive', id), createInvite: id => change('invite', id),
    async unlockStory(id, code) { return { ...await change('unlock', id, { code }), unlocked: true }; },
    async createCharacter(id, p) {
      const data = await change('join', id, p);
      return { ...data, character: data.characters.find(c => c.id === data.story.myCharacterId)! };
    },
    async submitAction(id, p, options) {
      const current = await getStory(id);
      const find = (m: StoryMessage) => m.clientActionId === p.clientActionId && m.characterId === current.story.myCharacterId;
      const result = current.messages.some(find)
        ? { ...current, idempotent: true }
        : await change('action', id, { ...p, ...await narrate(id, p.content, false, options) });
      const actionMessage = result.messages.find(find)!;
      return { ...result, actionMessage, narrationMessage: result.messages.find(m => m.replyToActionId === actionMessage.id) || null };
    },
    async toggleKarma(messageId, direction = 'up') {
      const result = await change('karma', null, { messageId, direction });
      return { message: result.messages.find(m => m.id === messageId)!, karmaBalance: (await profile())!.karmaBalance };
    },
    async voteComplete(id) { const { story } = await change('vote', id); return { story, completionVotes: story.completionVotes }; },
    async completeStory(id, options) {
      const result = await change('complete', id, await narrate(id, '', true, options));
      return { ...result, finale: result.messages.find(m => m.isFinale)! };
    },
    async restartStory(id) { const result = await change('restart', id, { confirm: true }); return { ...result, opening: result.messages[0] }; },
    async exportStory(id, mode) {
      const result = await getStory(id);
      return {
        ...result, mode, exportedAt: new Date().toISOString(),
        messages: result.messages.filter(m => mode === 'full' || m.role === 'narrator')
      };
    },
  };
}
