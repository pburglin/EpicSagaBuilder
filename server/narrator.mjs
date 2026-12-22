// Context-aware offline literary narrator + optional server-only Mistral Small integration.
// Never reads client-exposed env vars or writes secrets into client responses.

const DEFAULT_MISTRAL_ENDPOINT = 'https://api.mistral.ai/v1/chat/completions';
const DEFAULT_MISTRAL_MODEL = 'mistral-small-latest';
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 30_000;

let mistralCooldownUntil = 0;

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs) && dateMs > Date.now()) return dateMs - Date.now();
  return DEFAULT_RATE_LIMIT_COOLDOWN_MS;
}

function pick(list, seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return list[h % list.length];
}

function summarizeRecent(messages, limit = 3) {
  const recent = messages.slice(-limit);
  if (recent.length === 0) return 'the silence before the first step';
  const lastNarrator = [...recent].reverse().find((m) => m.role === 'narrator');
  if (!lastNarrator) return 'the unsettled air around your company';
  const sentence = lastNarrator.content.split(/(?<=[.!?])\s+/)[0] || lastNarrator.content;
  return sentence.slice(0, 140).trim();
}

export function buildOfflineOpening(story) {
  if (story.openingScene && story.openingScene.trim().length > 0) {
    return `${story.openingScene.trim()}\n\nThe road ahead belongs to the first author who dares disturb the quiet.`;
  }
  return `The premise of "${story.title}" unfolds under a watchful sky: ${story.premise.trim()}\n\nYour quest stands plain before you—${story.mainQuest.trim()} Who steps forward first, and what sign of intent do they leave behind?`;
}

export function buildOfflineNarration({ story, character, actionText, recentMessages, round }) {
  const actor = character?.name || 'the traveler';
  const ancestry = character?.ancestry || 'wayfarer';
  const roleClass = character?.roleClass || 'chronicler';
  const motivation = character?.motivation ? ` guided by the wish to ${character.motivation.toLowerCase().replace(/^to\s+/, '')}` : '';
  const cleanedAction = actionText.trim().replace(/\s+/g, ' ');
  const keyPhrase = cleanedAction.split(/[.!?]/)[0].slice(0, 96);
  const seed = `${story.id}:${round}:${actor}:${cleanedAction}`;

  const sensoryByTheme = {
    maritime: [
      'A gull wheels low through the salt-damp mist as cold water slaps the pilings.',
      'Lantern glass clouds briefly with brine while the harbor chain groans beneath the pier.',
      'The tide exhales a sharp scent of kelp and wet cedar across the stones.',
    ],
    highland: [
      'Thin mountain air carries the distant hum of copper wind-vanes turning overhead.',
      'Fine chalk dust drifts across the stone ledge, catching a slant of silver sunlight.',
      'A cool draft rises through the cliffside vent, rustling loose corners of parchment.',
    ],
    forest: [
      'Warm mist curls from the damp moss, carrying cedar resin and crushed fern.',
      'A bead of dew drops squarely from the glass arch and vanishes into dark loam.',
      'Beneath the iron ribs of the room, pale leaves tilt slightly toward your lantern.',
    ],
    river: [
      'Currents hiss softly against the cut-stone pier, spinning autumn leaves in tight eddies.',
      'Cool spray lifts off the weir, darkening the hem of your coat along the seam.',
      'Across the narrow span, a timber creaks once and settles back into quiet.',
    ],
    nocturne: [
      'Tallow light folds neatly across the stone floor, leaving deeper shadows in the alcoves.',
      'Somewhere above the cellar vault, a latch clicks shut and footsteps drift down the corridor.',
      'The air holds the dry, papery stillness of a vault opened for the first time in months.',
    ],
  };

  const atmosphere = pick(sensoryByTheme[story.theme] || sensoryByTheme.maritime, seed);

  const lower = cleanedAction.toLowerCase();
  let consequence;
  if (/(inspect|examine|read|check|search|listen|observe|look|study|measure|trace)/.test(lower)) {
    consequence = `Because ${actor} moves with a ${roleClass.toLowerCase()}'s patience, a detail others might have missed comes clear: a faint chalk mark beside the seam points directly toward the next chamber tied to "${story.mainQuest.slice(0, 72)}". The ink is still dry at the edges, telling you someone passed through within the hour.`;
  } else if (/(speak|ask|whisper|call|negotiate|promise|bargain|greet|answer|tell|persuade)/.test(lower)) {
    consequence = `Your words settle across the space with quiet weight. A cautious pause follows—long enough to hear the shift of weight behind the far barrier—before an answering voice offers a half-truth and a condition. Trust here will have to be traded, not demanded.`;
  } else if (/(force|break|draw|strike|charge|kick|cut|smash|rush|sprint|jump|climb|grab|lift|pry)/.test(lower)) {
    consequence = `The bold move achieves immediate momentum, yielding ground with a sharp scrape of stone and iron. Yet audacity leaves a ringing echo that travels farther than intended, stirring an unseen witness nearer the heart of the scene.`;
  } else if (/(hide|wait|watch|step back|conceal|shadow|slip|sneak)/.test(lower)) {
    consequence = `Drawing back into the quiet margin lets the room reveal its habits unhurried. A pale flicker shifts twice along the opposite wall, marking the exact cadence of the patrol—or the mechanism—guarding your path.`;
  } else {
    consequence = `Acting as a seasoned ${ancestry.toLowerCase()} ${roleClass.toLowerCase()}${motivation}, ${actor}'s choice ("${keyPhrase}") alters the rhythm of the moment. What seemed settled only a breath ago—${summarizeRecent(recentMessages, 2)}—now leans toward a new turn.`;
  }

  const hooks = [
    `Beside the threshold, a sealed note lies half-tucked beneath a copper coin—who claims it first, and do they share what it says?`,
    `Two paths open ahead: the narrow dry stair leading closer to the heart of the mystery, and the louder outer gallery where a lantern has just stopped moving. What does the company choose next?`,
    `Before the silence settles again, an unexpected knock answers from the side of the room you thought empty. Who steps forward to meet it, and with what intention?`,
    `The wind turns, carrying the unmistakable scent of fresh wax and smoke from deeper within. How does the next author respond before the trail grows cold?`,
  ];

  const hook = pick(hooks, `${seed}:hook`);
  return `${atmosphere} ${consequence}\n\n${hook}`;
}

export function buildOfflineFinale({ story, characters, messages }) {
  const castNames = characters.length
    ? characters.map((c) => `${c.name} (${c.ancestry} ${c.roleClass})`).join(', ')
    : 'the quiet company';
  const actionCount = messages.filter((m) => m.role === 'action').length;
  return `Finale — After ${actionCount} turning point${actionCount === 1 ? '' : 's'} beneath the shadow of "${story.title}", the threads woven by ${castNames} gather into a single quiet resolution.\n\nThe core quest—${story.mainQuest.trim()}—stands answered, though not without the marks every honest choice leaves behind. What began with uncertainty now closes as a finished chapter: lamps dimmed, ledgers set straight, and the road ahead left clear for whichever traveler chooses to read this tale next.`;
}

async function callMistralSmall(messages, { timeoutMs }) {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) return null;
  if (Date.now() < mistralCooldownUntil) {
    // Respect active Retry-After cooldown; fall back to offline narrator immediately.
    return null;
  }

  const endpoint = process.env.MISTRAL_ENDPOINT || DEFAULT_MISTRAL_ENDPOINT;
  const model = process.env.MISTRAL_MODEL || DEFAULT_MISTRAL_MODEL;

  const attempt = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.75,
          max_tokens: 340,
        }),
        signal: controller.signal,
      });
      if (res.status === 429) {
        const cooldownMs = parseRetryAfterMs(res.headers.get('retry-after'));
        mistralCooldownUntil = Date.now() + cooldownMs;
        const err = new Error(`Mistral rate limited (429); cooling down for ${Math.ceil(cooldownMs / 1000)}s`);
        err.retryable = false;
        err.status = 429;
        throw err;
      }
      if (res.status >= 500) {
        const err = new Error(`Mistral transient error ${res.status}`);
        err.retryable = true;
        err.status = res.status;
        throw err;
      }
      if (!res.ok) {
        throw new Error(`Mistral error ${res.status}`);
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('Empty Mistral response');
      return text;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await attempt();
  } catch (err) {
    // Do not retry 429 immediately; only retry transient 5xx / timeout errors once.
    if (err?.status === 429) {
      throw err;
    }
    if (err?.retryable || err?.name === 'AbortError') {
      return await attempt();
    }
    throw err;
  }
}

export async function generateNarration(params) {
  const timeoutMs = Number(process.env.MISTRAL_TIMEOUT_MS || 15000);
  if (process.env.MISTRAL_API_KEY) {
    try {
      const history = params.recentMessages
        .slice(-10)
        .map((m) => `${m.characterName}: ${m.content}`)
        .join('\n\n');
      const systemPrompt = [
        'You are the literary narrator of Eventfy, a collaborative fantasy novel.',
        'Respect player agency: narrate consequences, sensory continuity, and a clear hook for the next author, never deciding what another character feels or chooses next.',
        'Write 2 short, evocative paragraphs in plain prose with no markdown headings or emojis.',
        `Story: ${params.story.title}. Tone: ${params.story.tone}. Quest: ${params.story.mainQuest}.`,
        params.story.storyMechanics ? `Mechanics: ${params.story.storyMechanics}.` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const userPrompt = `Recent transcript:\n${history}\n\n${params.character.name} (${params.character.ancestry} ${params.character.roleClass}) acts:\n"${params.actionText}"\n\nContinue the scene.`;
      const text = await callMistralSmall(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { timeoutMs }
      );
      if (text) return { text, provider: 'mistral-small' };
    } catch {
      // Graceful fallback to offline narrator so local play never stalls.
    }
  }
  return { text: buildOfflineNarration(params), provider: 'offline-narrator' };
}

export async function generateFinale(params) {
  const timeoutMs = Number(process.env.MISTRAL_TIMEOUT_MS || 15000);
  if (process.env.MISTRAL_API_KEY) {
    try {
      const history = params.messages
        .slice(-14)
        .map((m) => `${m.characterName}: ${m.content}`)
        .join('\n\n');
      const text = await callMistralSmall(
        [
          {
            role: 'system',
            content:
              'You are the literary narrator of Eventfy. Write a satisfying, poetic Finale chapter (2 short paragraphs) bringing the story to a read-only close. Start with "Finale — ". No markdown or emojis.',
          },
          {
            role: 'user',
            content: `Story: ${params.story.title}\nQuest: ${params.story.mainQuest}\nRecent scenes:\n${history}`,
          },
        ],
        { timeoutMs }
      );
      if (text) return { text, provider: 'mistral-small' };
    } catch {
      // Fallback below
    }
  }
  return { text: buildOfflineFinale(params), provider: 'offline-narrator' };
}
