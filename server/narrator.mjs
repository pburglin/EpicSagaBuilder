import { complete, profiles, historyFor } from './providers.mjs';

function pick(list, seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return list[h % list.length];
}

function cleanSentence(text) {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '');
}

function summarizeRecent(messages, limit = 3) {
  const recent = messages.slice(-limit);
  const lastNarrator = [...recent].reverse().find((m) => m.role === 'narrator');
  if (!lastNarrator) return '';
  const sentence = lastNarrator.content.split(/(?<=[.!?])\s+/)[0] || '';
  return cleanSentence(sentence.slice(0, 110));
}

export function buildOfflineOpening(story) {
  if (story.openingScene && story.openingScene.trim().length > 0) {
    const scene = story.openingScene.trim();
    return `${scene}\n\nWho moves first, and what do they notice?`;
  }
  const premise = cleanSentence(story.premise);
  const quest = cleanSentence(story.mainQuest);
  return `${premise}.\n\nAhead lies the task that brought you here: ${quest.charAt(0).toLowerCase()}${quest.slice(1)}. Who steps forward first?`;
}

export function buildOfflineNarration({ story, character, actionText, recentMessages, round }) {
  const actor = character?.name || 'The traveler';
  const roleClass = (character?.roleClass || 'chronicler').toLowerCase();
  const cleanedAction = cleanSentence(actionText);
  const shortQuest = cleanSentence(story.mainQuest).slice(0, 84);
  const lastBeat = summarizeRecent(recentMessages, 2);
  const seed = `${story.id}:${round}:${actor}:${cleanedAction}`;

  const sensoryByTheme = {
    maritime: [
      'A gull cuts low across the harbor mist as cold tidewater hits the pilings.',
      'Salt haze clouds the lantern glass while the iron mooring chain pulls tight beneath the pier.',
      'Wet kelp and pine tar drift up from the stone slipway.',
    ],
    highland: [
      'Thin mountain air carries the steady hum of brass wind-vanes turning overhead.',
      'Fine chalk dust skitters across the ledge into a narrow slant of moonlight.',
      'A dry draft whistles through the cliffside vent and lifts the corner of a loose chart.',
    ],
    forest: [
      'Warm mist curls off the damp moss, heavy with cedar resin and bruised fern.',
      'A bead of condensation drops from the iron glasshouse rib and vanishes into dark soil.',
      'Pale leaves tilt a fraction of an inch toward the heat of your lantern.',
    ],
    river: [
      'Water hisses around the cut-stone pier and spins dead leaves into tight rings.',
      'Cold spray rises from the weir and darkens the hem of your coat.',
      'A plank along the far footing groans once and settles back into quiet.',
    ],
    nocturne: [
      'Tallow light folds across the stone floor and deepens the shadows along the wall.',
      'Somewhere above the cellar vault, a latch clicks shut and footsteps recede.',
      'The air holds the dry, papery stillness of a room kept locked all winter.',
    ],
  };

  const atmosphere = pick(sensoryByTheme[story.theme] || sensoryByTheme.maritime, seed);
  const lower = cleanedAction.toLowerCase();

  let consequence;
  if (/(inspect|examine|read|check|search|listen|observe|look|study|measure|trace)/.test(lower)) {
    consequence = `${actor}'s patience as a ${roleClass} pays off. A faint chalk mark along the seam points toward the next step in ${shortQuest.charAt(0).toLowerCase()}${shortQuest.slice(1)}. The edges are still crisp, meaning someone passed through within the hour.`;
  } else if (/(speak|ask|whisper|call|negotiate|promise|bargain|greet|answer|tell|persuade)/.test(lower)) {
    consequence = `The words hang in the damp air for a long beat. Weight shifts behind the far barrier before a low voice answers with half a promise and a firm price. Whoever waits inside expects something in return.`;
  } else if (/(force|break|draw|strike|charge|kick|cut|smash|rush|sprint|jump|climb|grab|lift|pry)/.test(lower)) {
    consequence = `The move wins ground right away with a scrape of stone and iron. It also sends a clear echo down the passage, waking an unseen listener closer to the heart of the room.`;
  } else if (/(hide|wait|watch|step back|conceal|shadow|slip|sneak)/.test(lower)) {
    consequence = `Holding back in the quiet edge gives the room time to show its habit. A pale light blinks twice along the opposite wall, marking the gap between passes.`;
  } else {
    const contextTail = lastBeat ? ` After "${lastBeat}",` : '';
    consequence = `${contextTail} ${actor} presses forward as a ${roleClass}. The choice shifts the footing of the scene and leaves a fresh mark where the next person will have to follow.`;
  }

  const hooks = [
    'Beside the threshold, a folded note sits pinned beneath a dull copper coin. Who takes it, and do they read it aloud?',
    'Two routes stay open: the narrow dry stair leading inward, and the outer gallery where a lantern just went dark. Which way does the table turn?',
    'Three sharp knocks answer from the far side of the wall you thought empty. Who steps up to meet it?',
    'A fresh draft carries wax smoke from deeper inside. How do you answer before the trail cools?',
  ];

  return `${atmosphere} ${consequence.trim()}\n\n${pick(hooks, `${seed}:hook`)}`;
}

export function buildOfflineFinale({ story, characters, messages }) {
  const castNames = characters.length
    ? characters.map((c) => `${c.name} (${c.ancestry} ${c.roleClass})`).join(', ')
    : 'the cast';
  const actionCount = messages.filter((m) => m.role === 'action').length;
  const quest = cleanSentence(story.mainQuest);
  return `Finale — After ${actionCount} turning point${actionCount === 1 ? '' : 's'} in ${story.title}, the work of ${castNames} comes to rest.\n\n${quest.charAt(0).toUpperCase()}${quest.slice(1)} now stands settled. Lamps dim, ink dries on the last page, and the chronicle closes for good.`;
}

async function narrate(params, finale, options = {}) {
  const { story, character, actionText } = params;
  const pool = profiles();
  if (pool.length && process.env.VITE_USE_MOCK_LLM !== 'true') {
    try {
      return await complete(pool, profile => {
        const history = historyFor(finale ? params.messages : params.recentMessages, profile.maxHistory ?? (finale ? 14 : 10))
          .map(m => m.characterName + ': ' + m.content).join('\n\n');
        const system = [
          profile.systemPrompt || 'You narrate a shared fantasy novel. Respect player agency. Write two short prose paragraphs without headings or emojis.',
          'Story: ' + story.title + '. Tone: ' + story.tone + '. Quest: ' + story.mainQuest,
          story.storyMechanics,
        ].filter(Boolean).join(' ');
        const instruction = finale ? 'Conclude the story in two paragraphs. Start with "Finale — ".' :
          character.name + ' (' + character.ancestry + ' ' + character.roleClass + ') acts: ' + actionText + '\nContinue the scene.';
        return [{ role: 'system', content: system }, { role: 'user', content: history + '\n\n' + instruction }];
      }, { local: true, stream: Boolean(options.stream), onDelta: options.onDelta });
    } catch (err) {
      // If deltas were already streamed and interrupted, surface the interruption instead of mixing offline text.
      if (options.stream && err?.emitted) throw err;
    }
  }
  const text = finale ? buildOfflineFinale(params) : buildOfflineNarration(params);
  if (options.stream && options.onDelta) options.onDelta(text);
  return { text, provider: 'offline-narrator' };
}

export const generateNarration = params => narrate(params, false);
export const generateFinale = params => narrate(params, true);
export const generateNarrationStream = (params, onDelta) => narrate(params, false, { stream: true, onDelta, failOnMidStream: true });
export const generateFinaleStream = (params, onDelta) => narrate(params, true, { stream: true, onDelta, failOnMidStream: true });
