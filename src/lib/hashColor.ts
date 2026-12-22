// Deterministic solid color hash from any URL or seed string.
const PALETTE = [
  '#26473d', // forest
  '#5d3a2c', // umber
  '#354b5e', // slate harbor
  '#6b4c35', // sienna
  '#3c4a3e', // moss
  '#4e3d4c', // plum ink
  '#7f4421', // deep copper
  '#2f4848', // pine
];

export function hashToColor(input: string): string {
  const str = input || 'eventfy-default';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}
