import { profiles, complete, historyFor } from '../../server/providers.mjs';
import { createClient } from '@supabase/supabase-js';

const failure = (error, status, headers) => Response.json({ error }, { status, headers });

export default async function narrate(request) {
  if (request.method !== 'POST') return failure('POST required', 405);
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return failure('Sign in first', 401);
  const env = process.env;
  const url = env.VITE_SUPABASE_URL, anon = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return failure('Missing Supabase function configuration', 503);
  const db = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error } = await db.auth.getUser(authorization.slice(7));
  if (error || !user) return failure('Session expired', 401);
  const input = await request.json().catch(() => null);
  if (typeof input?.id !== 'string' || typeof input.content !== 'string' || input.content.length > 8000)
    return failure('Invalid move', 400);
  const { id, content } = input;
  const finale = input.finale === true;
  const { data: story } = await db.from('stories').select('*').eq('id', id).maybeSingle();
  if (!story) return failure('Story unavailable', 403);
  if (story.status === 'completed' || story.v2_phase === 'archived') return failure('Story is closed', 409);
  const { data: cast } = await db.from('characters').select('name,class,race,user_id,description,motivation')
    .eq('story_id', id).eq('status', 'active').order('created_at').order('id');
  const seat = cast?.find(c => c.user_id === user.id);
  if (finale ? story.created_by !== user.id : !seat) return failure('Not authorized for this turn', 403);
  if (env.VITE_USE_MOCK_LLM === 'true') {
    return Response.json({
      provider: 'mock', narration: finale ?
        'The company returns home, their quest now a tale told by the fireside.' :
        seat.name + ' makes a move. A distant bell answers, and a hidden passage swings open.'
    });
  }
  const pool = profiles(env);
  if (!pool.length) return failure('Missing narrator configuration in Netlify Functions', 503);
  const historyLimit = pool.reduce((n, p) => Math.max(n, p.maxHistory ?? 24), 1);
  const { data: history, error: historyError } = await db.from('story_messages')
    .select('type,content,characters(name)').eq('story_id', id).order('created_at', { ascending: false })
    .order('id', { ascending: false }).limit(historyLimit);
  if (historyError) return failure('Could not read story history', 502);
  const lines = history.reverse().map(m => (m.characters?.name || 'Narrator') + ': ' + m.content);
  try {
    let summary;
    const context = story.story_context || '';
    if (lines.length >= 24 && !finale && pool.every(p => (p.maxHistory ?? 24) >= 24)) {
      const result = await complete(pool, p => [
        { role: 'system', content: 'Summarize the campaign facts, characters and unresolved quests.' },
        { role: 'user', content: [context, ...historyFor(lines, p.maxHistory ?? 24).slice(0, -12)].join('\n').slice(-24000) },
      ], { summary: true });
      summary = result.text;
    }
    const result = await complete(pool, p => {
      const prompt = [
        story.title, story.description, story.main_quest, story.starting_scene, story.story_mechanics, story.tone,
        ...(cast || []).map(c => [c.name, c.class, c.race, c.description, c.motivation].join(' ')),
        summary || context, ...historyFor(lines, summary ? 12 : p.maxHistory ?? 24),
        finale ? 'Write a conclusive finale for the adventure.' : seat.name + ': ' + content,
      ].join('\n').slice(-48000);
      return [
        { role: 'system', content: p.systemPrompt || 'Narrate a collaborative fantasy adventure. Respect player agency.' },
        { role: 'user', content: prompt },
      ];
    });
    return Response.json({ narration: result.text, provider: result.provider, summary });
  } catch (err) {
    if (err.status === 429) return failure('All narrators are busy. Retry shortly.', 429, {
      'Retry-After': String(err.retryAfterSeconds),
    });
    return failure('Narrator unavailable. Retry your move.', 502);
  }
}
