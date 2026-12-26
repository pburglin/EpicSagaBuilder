import assert from 'node:assert/strict';
import { fetchSceneArt, isLimitCard } from '../src/lib/sceneArt.ts';

const signal = new AbortController().signal;
const original = globalThis.fetch;
try {
  for (const [status, type, accepted] of [
    [429, 'image/webp', false], [503, 'image/png', false],
    [200, 'text/html', false], [200, 'image/webp', true], [200, 'image/jpeg', true],
  ]) {
    globalThis.fetch = async () => new Response('test', { status, headers: { 'Content-Type': type } });
    assert.equal(Boolean(await fetchSceneArt('test', signal)), accepted);
  }
} finally {
  globalThis.fetch = original;
}

// Simulate the illustrated limit card at the inspection resolution.
const size = 192;
const pixels = new Uint8ClampedArray(size * size * 4);
function paint(x, y, w, h, rgb) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++)
      pixels.set([...rgb, 255], (j * size + i) * 4);
}
paint(0, 0, size, size, [253, 248, 232]);
paint(0, 17, size, 109, [112, 162, 94]);
assert.equal(isLimitCard(pixels, size), false);
for (const y of [135, 148, 160])
  for (let x = 12; x < 58; x += 3) paint(x, y, 1, 3, [50, 50, 50]);
assert.equal(isLimitCard(pixels, size), true);
paint(0, 0, size, 17, [100, 120, 180]);
assert.equal(isLimitCard(pixels, size), false);
console.log('PASS HTTP status, content type, notice layout and ordinary artwork');
