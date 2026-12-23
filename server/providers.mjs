// Server only. No profile keys or endpoints are returned to the browser.
const cooldowns = new Map();
let preferred;
const integer = (value, min = 1) => value?.trim() && Number.isSafeInteger(+value) && +value >= min ? +value : undefined;
const temperature = value => value?.trim() && +value >= 0 && +value <= 2 ? +value : undefined;

export function profiles(env = process.env) {
  const ids = Object.keys(env)
    .map(name => /^VITE_LLM([1-9]\d*)_API_ENDPOINT$/.exec(name)?.[1])
    .filter(id => id && env['VITE_LLM' + id + '_API_ENDPOINT']?.trim())
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (!ids.length) ids.push('');
  return ids.flatMap(id => {
    const field = name => env['VITE_LLM' + id + '_' + name]?.trim();
    const setting = name => field(name) || env['VITE_LLM_' + name]?.trim();
    const key = env['LLM' + id + '_API_KEY']?.trim() || field('API_KEY') || (!id && env.MISTRAL_API_KEY);
    const endpoint = field('API_ENDPOINT') || (!id && (env.MISTRAL_ENDPOINT || (key && 'https://api.mistral.ai/v1/chat/completions')));
    const model = field('MODEL_NAME') || (!id && (env.MISTRAL_MODEL || 'mistral-small-latest'));
    if (!endpoint || !model || (!key && endpoint === 'https://api.mistral.ai/v1/chat/completions')) return [];
    if (!URL.canParse(endpoint) || !/^https?:\/\//i.test(endpoint)) return [];
    return [{
      identity: JSON.stringify([id, endpoint, model]), endpoint, key, model,
      maxHistory: integer(setting('MAX_HISTORY'), 0),
      maxTokens: integer(setting('MAX_TOKENS')),
      temperature: temperature(setting('STORY_TEMPERATURE')),
      systemPrompt: setting('SYSTEM_PROMPT'),
      summaryTokens: integer(setting('SUMMARY_TOKENS')) ?? 512,
      summaryTemperature: temperature(setting('SUMMARY_TEMPERATURE')) ?? 0.3,
      timeout: integer(setting('TIMEOUT_MS') || env.MISTRAL_TIMEOUT_MS),
    }];
  });
}

export function historyFor(lines, count) {
  return count === 0 ? [] : lines.slice(-count);
}

function retryTime(header) {
  const now = Date.now();
  const value = typeof header === 'string' ? header.trim() : '';
  const until = /^\d+(\.\d+)?$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(until) && until > now ? until : now + 30000;
}

export async function complete(pool, build, { local = false, summary = false } = {}) {
  if (!pool.length) throw new Error('No narrator configured');
  const start = Math.max(0, pool.findIndex(p => p.identity === preferred));
  for (let offset = 0; offset < pool.length; offset++) {
    const index = (start + offset) % pool.length;
    const p = pool[index];
    if (cooldowns.get(p.identity) > Date.now()) continue;
    const headers = { 'Content-Type': 'application/json' };
    if (p.key) headers.Authorization = 'Bearer ' + p.key;
    const body = JSON.stringify({
      model: p.model, messages: build(p),
      max_tokens: summary ? p.summaryTokens : p.maxTokens ?? (local ? 340 : 1024),
      temperature: summary ? p.summaryTemperature : p.temperature ?? (local ? 0.75 : 0.7),
    });
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetch(p.endpoint, {
          method: 'POST', headers, body, redirect: 'error',
          signal: AbortSignal.timeout(p.timeout ?? (local ? 15000 : 20000)),
        });
      } catch (error) {
        if (local && !attempt && ['TimeoutError', 'AbortError'].includes(error.name)) continue;
        throw error;
      }
      if (response.status === 429) {
        const until = retryTime(response.headers.get('retry-after'));
        cooldowns.set(p.identity, Math.max(cooldowns.get(p.identity) || 0, until));
        preferred = pool[(index + 1) % pool.length].identity;
        await response.body?.cancel();
        break;
      }
      if (local && !attempt && response.status >= 500) {
        await response.body?.cancel();
        continue;
      }
      if (!response.ok) throw new Error('Narrator request failed');
      const text = (await response.json()).choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('Empty narration');
      preferred = p.identity;
      return { text, provider: p.model };
    }
  }
  const earliest = pool.reduce((min, p) => Math.min(min, cooldowns.get(p.identity)), Infinity);
  throw Object.assign(new Error('All narrators are rate limited'), {
    status: 429, retryAfterSeconds: Math.max(1, Math.ceil((earliest - Date.now()) / 1000)),
  });
}
