import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'vite';

// 1. Static check: StorySession must not use per-token scrollIntoView or final timeout jump.
const sessionSrc = readFileSync('src/pages/StorySession.tsx', 'utf8');
assert.ok(!sessionSrc.includes('scrollIntoView'), 'StorySession must not call scrollIntoView');
assert.ok(sessionSrc.includes('[overflow-anchor:none]'), 'StorySession must disable browser scroll anchoring');

// Bundle streamScroll.ts to test directly in Node
const bundled = await build({
  configFile: false, envFile: false, logLevel: 'error',
  build: { lib: { entry: 'src/lib/streamScroll.ts', formats: ['es'] }, write: false, minify: false },
});
const { computeScrollStep, createStreamScroller } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundled[0].output[0].code).toString('base64')
);

// 2. Pure math checks
assert.equal(computeScrollStep({ currentY: 500, targetY: 400, dtMs: 16 }), 500, 'must never scroll upward');
assert.equal(computeScrollStep({ currentY: 500, targetY: 500, dtMs: 16 }), 500, 'no move when already at target');
const clampedStep = computeScrollStep({ currentY: 0, targetY: 1000, dtMs: 5000, maxSpeedPxPerSec: 55 });
assert.ok(clampedStep <= 55 * 0.05 + 0.001, `dt must clamp to 50ms max (got ${clampedStep})`);
const noOvershoot = computeScrollStep({ currentY: 99, targetY: 100, dtMs: 50, maxSpeedPxPerSec: 55 });
assert.ok(noOvershoot <= 100, 'must never overshoot targetY');

// Simulate 1 second of 60fps frames toward a distant target -> total distance <= 56px
let simY = 0;
for (let i = 0; i < 60; i++) {
  simY = computeScrollStep({ currentY: simY, targetY: 2000, dtMs: 16.667, maxSpeedPxPerSec: 55 });
}
assert.ok(simY > 30 && simY <= 56, `expected gentle ~55px/s drift (got ${simY})`);

// 3. Full controller lifecycle with mocked DOM/window/rAF
const listeners = new Map();
let rafQueue = [];
let nextRafId = 1;
let scrollCalls = [];
let scrollY = 0;
let endBottom = 700;
let composerTop = 700;
let reducedMotion = false;

globalThis.window = {
  get scrollY() { return scrollY; },
  innerHeight: 800,
  innerWidth: 1200,
  matchMedia: () => ({ matches: reducedMotion }),
  addEventListener: (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  removeEventListener: (type, fn) => {
    listeners.get(type)?.delete(fn);
  },
  requestAnimationFrame: (cb) => {
    const id = nextRafId++;
    rafQueue.push({ id, cb });
    return id;
  },
  cancelAnimationFrame: (id) => {
    rafQueue = rafQueue.filter((item) => item.id !== id);
  },
  scrollTo: (opts) => {
    assert.equal(opts.behavior, 'instant', 'must use behavior: instant to avoid CSS smooth conflict');
    // Simulate integer-quantized browser scrollY (e.g. Safari/Chrome at 120/144Hz)
    const quantized = Math.round(opts.top);
    scrollCalls.push(quantized);
    const delta = quantized - scrollY;
    scrollY = quantized;
    endBottom -= delta;
  },
};
globalThis.document = {
  documentElement: { clientWidth: 1185, scrollHeight: 4000 },
};

const fire = (type, ev = {}) => {
  for (const fn of [...(listeners.get(type) || [])]) fn(ev);
};
const tickRaf = (ts) => {
  const batch = rafQueue;
  rafQueue = [];
  for (const item of batch) item.cb(ts);
};

const scroller = createStreamScroller({
  getEndEl: () => ({ getBoundingClientRect: () => ({ bottom: endBottom }) }),
  getComposerEl: () => ({ getBoundingClientRect: () => ({ top: composerTop, height: 100 }) }),
  maxSpeedPxPerSec: 55,
});

// 3a. Gradual downward movement near bottom
endBottom = 690;
scroller.beginTurn();
assert.equal(scroller.isActive(), true);
endBottom = 900; // content streamed below composer
scroller.onContentUpdate();
tickRaf(0);
tickRaf(16.667);
tickRaf(33.334);
assert.ok(scrollCalls.length >= 2, 'must advance gradually over multiple frames');
assert.ok(scrollY < 10, 'must NOT snap straight to bottom');

// 3b. Manual cancel on wheel, never auto-resume even when back near bottom
let preventCalled = false;
fire('wheel', { preventDefault: () => { preventCalled = true; } });
assert.equal(preventCalled, false, 'must not block default wheel behavior');
assert.equal(scroller.isCancelled(), true);
assert.equal(scroller.isActive(), false);
const countAfterCancel = scrollCalls.length;
endBottom = 750;
scroller.onContentUpdate();
tickRaf(50);
assert.equal(scrollCalls.length, countAfterCancel, 'must never auto-resume cancelled turn');

// 3c. Reset on next turn & cancel on ArrowUp (even inside focused TEXTAREA) / small native scroll / scrollbar drag
for (const cancelFn of [
  () => fire('keydown', { key: 'ArrowUp', target: { tagName: 'TEXTAREA' } }),
  () => fire('keydown', { key: 'ArrowDown', target: { tagName: 'TEXTAREA' } }),
  () => fire('keydown', { key: 'PageDown', target: { tagName: 'DIV' } }),
  () => fire('keydown', { key: ' ', target: { tagName: 'TEXTAREA' } }),
  () => fire('touchmove', {}),
  () => fire('pointerdown', { pointerType: 'mouse', clientX: 1184 }),
  () => { scrollY += 2; fire('scroll', {}); },
]) {
  endBottom = 680;
  scroller.beginTurn();
  assert.equal(scroller.isActive(), true, 'next turn must reset cleanly when near end');
  cancelFn();
  assert.equal(scroller.isCancelled(), true);
  assert.equal(scroller.isActive(), false);
}

// 3c2. Integer-quantized 120Hz test: 0.458px/frame accumulates without starving or spinning forever
scrollY = 0;
scrollCalls = [];
endBottom = 680;
scroller.beginTurn();
endBottom = 736; // 60px below visibleBottom (676)
scroller.onContentUpdate();
let t120 = 0;
for (let frame = 0; frame < 240; frame++) {
  if (rafQueue.length === 0) break;
  tickRaf(t120);
  t120 += 8.333; // 120Hz
}
assert.ok(scrollY >= 58 && scrollY <= 60, `integer-quantized 120Hz must reach target without starvation (got ${scrollY})`);
assert.equal(rafQueue.length, 0, 'rAF loop must terminate cleanly once target reached');

// 3c3. Below-fold sticky composer regression: composer rect.top pushed below innerHeight must still scroll!
scrollY = 0;
scrollCalls = [];
endBottom = 1249;
composerTop = 1334; // pushed below 800px viewport by growing overflow flex container
scroller.beginTurn();
assert.equal(scroller.isActive(), false, 'starts inactive if end is far below fold');
// Now start near visible bottom, then composer gets pushed below fold during streaming
scrollY = 0;
scrollCalls = [];
composerTop = 700;
endBottom = 660;
scroller.beginTurn();
assert.equal(scroller.isActive(), true);
composerTop = 1334; // below fold
endBottom = 1185;   // below effective viewport bottom (800 - 100 - 24 = 676)
scroller.onContentUpdate();
tickRaf(0);
tickRaf(16.667);
tickRaf(33.334);
assert.ok(scrollY > 0, 'must scroll smoothly even when sticky composer rect.top is below innerHeight');

// 3d. No initial snap when far from bottom
endBottom = 1400;
scroller.beginTurn();
assert.equal(scroller.isActive(), false, 'must not activate or snap when reading far above end');

// 3e. Reduced motion disables auto-scroll
reducedMotion = true;
endBottom = 680;
scroller.beginTurn();
assert.equal(scroller.isActive(), false, 'must respect prefers-reduced-motion');
reducedMotion = false;

// 3f. No final snap on finishTurn, and destroy cleans up listeners
endBottom = 680;
scroller.beginTurn();
endBottom = 1000;
scroller.onContentUpdate();
const beforeFinish = scrollCalls.length;
scroller.finishTurn();
assert.equal(scrollCalls.length, beforeFinish, 'finishTurn must not snap to bottom');
assert.equal(rafQueue.length, 0, 'finishTurn must stop rAF loop');
scroller.destroy();
for (const set of listeners.values()) assert.equal(set.size, 0, 'destroy must remove all listeners');

console.log('PASS: streamScroll deterministic math, cancel, reset, reduced-motion, no-snap, and cleanup checks passed');
