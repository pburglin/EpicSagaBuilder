import type { PendingActionRecord } from '../types';

const KEY_PREFIX = 'eventfy_pending_actions_v3';

function storageKey(userId: string, storyId: string): string {
  return `${KEY_PREFIX}:${encodeURIComponent(userId)}:${encodeURIComponent(storyId)}`;
}

function readBucket(userId: string, storyId: string): PendingActionRecord[] {
  try {
    const raw = window.localStorage.getItem(storageKey(userId, storyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Strictly keep only records belonging to this exact user AND story.
    return parsed.filter(
      (item): item is PendingActionRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        item.userId === userId &&
        item.storyId === storyId &&
        typeof item.clientActionId === 'string'
    );
  } catch {
    return [];
  }
}

function writeBucket(userId: string, storyId: string, items: PendingActionRecord[]): void {
  try {
    const key = storageKey(userId, storyId);
    if (items.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function getPendingActions(userId: string | null | undefined, storyId: string): PendingActionRecord[] {
  if (!userId || !storyId) return [];
  return readBucket(userId, storyId);
}

export function upsertPendingAction(userId: string | null | undefined, record: PendingActionRecord): void {
  if (!userId || !record.storyId) return;
  const scoped: PendingActionRecord = { ...record, userId };
  const items = readBucket(userId, scoped.storyId);
  const idx = items.findIndex((item) => item.clientActionId === scoped.clientActionId);
  if (idx >= 0) items[idx] = scoped;
  else items.push(scoped);
  writeBucket(userId, scoped.storyId, items);
}

export function removePendingAction(
  userId: string | null | undefined,
  storyId: string,
  clientActionId: string
): void {
  if (!userId || !storyId || !clientActionId) return;
  const filtered = readBucket(userId, storyId).filter((item) => item.clientActionId !== clientActionId);
  writeBucket(userId, storyId, filtered);
}

export function createClientActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `act-${crypto.randomUUID()}`;
  }
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
