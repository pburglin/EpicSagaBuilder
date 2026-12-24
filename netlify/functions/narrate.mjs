import { profiles, complete, historyFor } from '../../server/providers.mjs';
import { createClient } from '@supabase/supabase-js';

const HOSTED_BUDGET_MS = 25_000;
const MIN_SUMMARY_BUDGET_MS = 10_000;

const failure = (error, status, headers) => Response.json({ error }, { status, headers });

export default async function narrate(request) {
  const deadline = Date.now() + HOSTED_BUDGET_MS;
  const remainingMs = () => deadline - Date.now();
  const boundedFetch = (url, init = {}) => {
    const left = remainingMs();
    if (left < 500) {
      return Promise.reject(Object.assign(new Error('Request timed out'), { name: 'TimeoutError' }));
    }
    const signal = init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(left)])
      : AbortSignal.timeout(left);
    return fetch(url, { ...init, signal });
  };

  let watchdogTimer;
  const watchdog = new Promise((resolve) => {
    watchdogTimer = setTimeout(() => {
      resolve(failure('The narrator took too long to respond. Retry shortly.', 504));
    }, HOSTED_BUDGET_MS);
  });

  const run = async () => {
    try {
      if (request.method !== 'POST') return failure('POST required', 405);
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return failure('Sign in first', 401);
    const env = process.env;
    const url = env.VITE_SUPABASE_URL, anon = env.VITE_SUPABASE_ANON_KEY;
    if (!url || !anon) return failure('Narrator service is not configured.', 503);

    const db = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: authorization }, fetch: boundedFetch },
    });

    const { data: { user }, error } = await db.auth.getUser(authorization.slice(7));
    if (error || !user) return failure('Session expired. Please sign in again.', 401);

    const input = await request.json().catch(() => null);
    if (typeof input?.id !== 'string' || typeof input.content !== 'string' || input.content.length > 8000)
      return failure('Invalid move.', 400);

    const { id, content } = input;
    const finale = input.finale === true;

    const { data: story, error: storyError } = await db.from('stories').select('*').eq('id', id).maybeSingle();
    if (storyError) return failure('Could not load story. Retry your move.', 502);
    if (!story) return failure('Story unavailable.', 403);
    if (story.status === 'completed' || story.v2_phase === 'archived') return failure('Story is closed.', 409);

    const { data: cast, error: castError } = await db.from('characters').select('name,class,race,user_id,description,motivation')
      .eq('story_id', id).eq('status', 'active').order('created_at').order('id');
    if (castError) return failure('Could not load cast. Retry your move.', 502);
    const seat = cast?.find(c => c.user_id === user.id);
    if (finale ? story.created_by !== user.id : !seat) return failure('Not authorized for this turn.', 403);

    if (env.VITE_USE_MOCK_LLM === 'true') {
      return Response.json({
        provider: 'mock', narration: finale ?
          'The company returns home, their quest now a tale told by the fireside.' :
          seat.name + ' makes a move. A distant bell answers, and a hidden passage swings open.'
      });
    }

    const pool = profiles(env);
    if (!pool.length) return failure('Narrator service is not configured.', 503);

    const historyLimit = pool.reduce((n, p) => Math.max(n, p.maxHistory ?? 24), 1);
    const { data: history, error: historyError } = await db.from('story_messages')
      .select('type,content,characters(name)').eq('story_id', id).order('created_at', { ascending: false })
      .order('id', { ascending: false }).limit(historyLimit);
    if (historyError) return failure('Could not read story history. Retry your move.', 502);

    const lines = history.reverse().map(m => (m.characters?.name || 'Narrator') + ': ' + m.content);
    let summary;
    const context = story.story_context || '';

    // Only attempt optional summary when plenty of budget remains; failure must not abort narration.
    if (lines.length >= 24 && !finale && remainingMs() > MIN_SUMMARY_BUDGET_MS && pool.every(p => (p.maxHistory ?? 24) >= 24)) {
      try {
        const summaryDeadline = Math.min(deadline - 6000, Date.now() + 8000);
        const result = await complete(pool, p => [
          { role: 'system', content: 'Summarize the campaign facts, characters and unresolved quests concisely.' },
          { role: 'user', content: [context, ...historyFor(lines, p.maxHistory ?? 24).slice(0, -12)].join('\n').slice(-24000) },
        ], { summary: true, deadline: summaryDeadline });
        summary = result.text;
      } catch {
        summary = undefined;
      }
    }

    const result = await complete(pool, p => {
      const prompt = [
        story.title, story.description, story.main_quest, story.starting_scene, story.story_mechanics, story.tone,
        ...(cast || []).map(c => [c.name, c.class, c.race, c.description, c.motivation].join(' ')),
        summary || context, ...historyFor(lines, summary ? 12 : p.maxHistory ?? 24),
        finale ? 'Write a concise conclusive finale for the adventure.' : seat.name + ': ' + content,
      ].join('\n').slice(-48000);
      return [
        { role: 'system', content: [p.systemPrompt || 'Narrate a collaborative fantasy adventure. Respect player agency.', 'Keep the final reply concise (2 short paragraphs).'].join(' ') },
        { role: 'user', content: prompt },
      ];
    }, { deadline });

    return Response.json({ narration: result.text, provider: result.provider, summary });
    } catch (err) {
      if (err?.status === 429) {
        return failure('All narrators are busy. Retry shortly.', 429, {
          'Retry-After': String(err.retryAfterSeconds || 30),
        });
      }
      if (err?.status === 504 || ['TimeoutError', 'AbortError'].includes(err?.name)) {
        return failure('The narrator took too long to respond. Retry shortly.', 504);
      }
      return failure('Narrator unavailable. Retry shortly.', 502);
    }
  };

  try {
    return await Promise.race([run(), watchdog]);
  } finally {
    clearTimeout(watchdogTimer);
  }
}
