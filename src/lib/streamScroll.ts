export interface ScrollStepInput {
  currentY: number;
  targetY: number;
  dtMs: number;
  maxSpeedPxPerSec?: number;
  easeFactor?: number;
}

/**
 * Pure time-based step calculation for gentle downward-only auto-scroll during streaming.
 * - Clamps dtMs to [0, 50] to avoid jumps after tab backgrounding.
 * - Never scrolls upward (returns currentY if targetY <= currentY).
 * - Eases gently toward targetY and caps speed at maxSpeedPxPerSec (~55 px/s default).
 * - Never overshoots targetY.
 */
export function computeScrollStep({
  currentY,
  targetY,
  dtMs,
  maxSpeedPxPerSec = 55,
  easeFactor = 0.08,
}: ScrollStepInput): number {
  const clampedDt = Math.max(0, Math.min(50, Number.isFinite(dtMs) ? dtMs : 0));
  if (clampedDt === 0) return currentY;
  const remaining = targetY - currentY;
  if (remaining <= 0.01) return currentY;
  const eased = remaining * (1 - Math.exp(-easeFactor * (clampedDt / 16.667)));
  const maxStep = (maxSpeedPxPerSec * clampedDt) / 1000;
  // Minimum gentle nudge prevents asymptotic crawl near target while still respecting maxStep & remaining.
  const minNudge = Math.min(remaining, maxStep, 0.35 * (clampedDt / 16.667));
  const step = Math.min(remaining, maxStep, Math.max(eased, minNudge));
  return Math.min(targetY, currentY + step);
}

const CANCEL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

export interface StreamScrollerOptions {
  getEndEl: () => HTMLElement | null;
  getComposerEl: () => HTMLElement | null;
  isReducedMotion?: () => boolean;
  maxSpeedPxPerSec?: number;
  proximityPx?: number;
  clearancePx?: number;
}

export interface StreamScroller {
  beginTurn: () => void;
  onContentUpdate: () => void;
  finishTurn: () => void;
  cancelForTurn: () => void;
  destroy: () => void;
  isActive: () => boolean;
  isCancelled: () => boolean;
}

export function createStreamScroller(options: StreamScrollerOptions): StreamScroller {
  const {
    getEndEl,
    getComposerEl,
    isReducedMotion = () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    maxSpeedPxPerSec = 55,
    proximityPx = 120,
    clearancePx = 24,
  } = options;

  let rafId: number | null = null;
  let lastFrameTime: number | null = null;
  // Subpixel accumulator prevents rounding starvation on integer-scroll browsers at 120/144Hz.
  let intendedY = 0;
  // Last actual integer/browser scrollY observed after our own write.
  let lastObservedY = 0;
  let active = false;
  let cancelled = false;
  let listenersAttached = false;

  const getVisibleBottom = (): number => {
    const composerEl = getComposerEl();
    if (!composerEl) return window.innerHeight - clearancePx;
    const rect = composerEl.getBoundingClientRect();
    const height = Number.isFinite(rect.height) ? rect.height : 0;
    // Clamp to viewport bottom minus composer height in case sticky sits below the fold.
    const effectiveComposerTop = Math.min(rect.top, Math.max(0, window.innerHeight - height));
    return effectiveComposerTop - clearancePx;
  };

  const computeTargetY = (): number => {
    const endEl = getEndEl();
    if (!endEl) return window.scrollY;
    const visibleBottom = getVisibleBottom();
    const endBottom = endEl.getBoundingClientRect().bottom;
    const overflow = endBottom - visibleBottom;
    return overflow > 0.5 ? window.scrollY + overflow : window.scrollY;
  };

  const isNearVisibleEnd = (): boolean => {
    const endEl = getEndEl();
    if (!endEl) return true;
    const visibleBottom = getVisibleBottom();
    const endBottom = endEl.getBoundingClientRect().bottom;
    return endBottom <= visibleBottom + proximityPx;
  };

  const stopRaf = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTime = null;
  };

  const detachListeners = () => {
    if (!listenersAttached) return;
    listenersAttached = false;
    window.removeEventListener('wheel', onManualInput);
    window.removeEventListener('touchmove', onManualInput);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('scroll', onNativeScroll);
  };

  const cancelForTurn = () => {
    if (cancelled) return;
    cancelled = true;
    active = false;
    stopRaf();
    detachListeners();
  };

  const onManualInput = () => {
    cancelForTurn();
  };

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.pointerType === 'touch') {
      cancelForTurn();
      return;
    }
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0 && ev.clientX >= document.documentElement.clientWidth - 2) {
      cancelForTurn();
    }
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    // Always cancel even when composer/textarea has focus; never block default key action.
    if (CANCEL_KEYS.has(ev.key)) {
      cancelForTurn();
    }
  };

  const onNativeScroll = () => {
    if (!active || cancelled) return;
    // Any >=1px divergence from our last observed write indicates native user scrolling / scrollbar drag.
    if (Math.abs(window.scrollY - lastObservedY) > 0.9) {
      cancelForTurn();
    }
  };

  const attachListeners = () => {
    if (listenersAttached) return;
    listenersAttached = true;
    window.addEventListener('wheel', onManualInput, { passive: true });
    window.addEventListener('touchmove', onManualInput, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });
    window.addEventListener('scroll', onNativeScroll, { passive: true });
  };

  const stepFrame = (now: number) => {
    rafId = null;
    if (!active || cancelled || isReducedMotion()) {
      stopRaf();
      return;
    }
    if (Math.abs(window.scrollY - lastObservedY) > 0.9) {
      cancelForTurn();
      return;
    }

    const dtMs = lastFrameTime === null ? 16.667 : now - lastFrameTime;
    lastFrameTime = now;

    const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const rawTarget = computeTargetY();
    const targetY = Math.min(maxScrollY, rawTarget);

    if (targetY <= intendedY + 0.5 || window.scrollY >= maxScrollY - 0.5 && rawTarget >= maxScrollY - 0.5) {
      // Nothing further to scroll; stop rAF loop cleanly (never spin endlessly).
      lastFrameTime = null;
      return;
    }

    const nextIntended = computeScrollStep({
      currentY: intendedY,
      targetY,
      dtMs,
      maxSpeedPxPerSec,
    });
    intendedY = Math.min(maxScrollY, nextIntended);

    const writeY = Math.min(maxScrollY, Math.round(intendedY));
    if (writeY > lastObservedY) {
      // Update lastObservedY before scrollTo so synchronous scroll events don't self-cancel.
      const prevY = lastObservedY;
      lastObservedY = writeY;
      window.scrollTo({ top: writeY, behavior: 'instant' });
      const actualY = window.scrollY;
      if (Math.abs(actualY - writeY) > 0.9) {
        // Browser clamped or user intervened mid-write
        lastObservedY = actualY;
        if (actualY < prevY || actualY > writeY + 0.9) {
          cancelForTurn();
          return;
        }
        // Clamped at bottom: stop rAF instead of spinning
        if (actualY <= prevY) {
          lastFrameTime = null;
          return;
        }
      } else {
        lastObservedY = actualY;
      }
    }

    if (targetY - intendedY > 0.5) {
      rafId = window.requestAnimationFrame(stepFrame);
    } else {
      lastFrameTime = null;
    }
  };

  const ensureRaf = () => {
    if (!active || cancelled || isReducedMotion()) return;
    if (rafId === null) {
      lastFrameTime = null;
      rafId = window.requestAnimationFrame(stepFrame);
    }
  };

  return {
    beginTurn() {
      stopRaf();
      detachListeners();
      cancelled = false;
      intendedY = window.scrollY;
      lastObservedY = window.scrollY;
      if (isReducedMotion() || !isNearVisibleEnd()) {
        active = false;
        return;
      }
      active = true;
      attachListeners();
    },
    onContentUpdate() {
      if (!active || cancelled || isReducedMotion()) return;
      ensureRaf();
    },
    finishTurn() {
      active = false;
      stopRaf();
      detachListeners();
    },
    cancelForTurn,
    destroy() {
      active = false;
      cancelled = false;
      stopRaf();
      detachListeners();
    },
    isActive: () => active,
    isCancelled: () => cancelled,
  };
}
