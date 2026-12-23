import type { Story } from '../types';

const ART_BY_VARIANT: Record<string, string> = {
  saltmere: '/art/saltmere.webp',
  astrolabe: '/art/astrolabe.webp',
  herbarium: '/art/herbarium.webp',
  bridge: '/art/bridge.webp',
  vault: '/art/vault.webp',
};

const ART_BY_THEME: Record<string, string> = {
  maritime: '/art/saltmere.webp',
  highland: '/art/astrolabe.webp',
  forest: '/art/herbarium.webp',
  river: '/art/bridge.webp',
  nocturne: '/art/vault.webp',
};

export function getStoryArtUrl(story: Pick<Story, 'id' | 'coverVariant' | 'theme'>): string {
  if (story.coverVariant?.startsWith('https://')) return story.coverVariant;
  if (story.id === 'story-saltmere') return '/art/saltmere.webp';
  if (story.id === 'story-astrolabe') return '/art/astrolabe.webp';
  if (story.id === 'story-herbarium') return '/art/herbarium.webp';
  if (story.id === 'story-broken-bridge') return '/art/bridge.webp';
  if (story.id === 'story-salt-vault') return '/art/vault.webp';
  if (story.coverVariant && ART_BY_VARIANT[story.coverVariant]) {
    return ART_BY_VARIANT[story.coverVariant];
  }
  return ART_BY_THEME[story.theme] || '/art/saltmere.webp';
}

export const HERO_HOOKS: Record<string, string> = {
  'story-saltmere': 'The lighthouse has been dark for thirty years. Tonight, someone lit it from inside.',
  'story-astrolabe': 'The high monastery bell rings twice an hour on the wrong side of the wind.',
  'story-herbarium': 'Three pressed specimens rewrote their own ledger cards in fresh green ink.',
  'story-broken-bridge': 'A century of silence broke when the flood lifted a sealed chest from the silt.',
  'story-salt-vault': 'A tallow stub still burns beside the iron ledger beneath the customs house.',
};

export function getStoryHook(story: Pick<Story, 'id' | 'premise' | 'mainQuest'>): string {
  if (HERO_HOOKS[story.id]) return HERO_HOOKS[story.id];
  const firstSentence = story.premise.split(/(?<=[.!?])\s+/)[0];
  return firstSentence || story.mainQuest;
}
