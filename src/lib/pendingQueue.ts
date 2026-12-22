import type { PendingActionRecord } from '../types';

const STORAGE_KEY = 'eventfy_pending_actions_v2';

function readAll(): PendingActionRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: PendingActionRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function getPendingActions(storyId: string, userId?: string | null): PendingActionRecord[] {
  return readAll().filter(
    (item) =>
      item.storyId === storyId &&
      (!userId || !item.userId || item.userId === userId)
  );
}

export function upsertPendingAction(record: PendingActionRecord): void {
  const all = readAll();
  const idx = all.findIndex(
    (item) => item.storyId === record.storyId && item.clientActionId === record.clientActionId
  );
  if (idx >= 0) all[idx] = record;
  else all.push(record);
  writeAll(all);
}

export function removePendingAction(storyId: string, clientActionId: string): void {
  const filtered = readAll().filter(
    (item) => !(item.storyId === storyId && item.clientActionId === clientActionId)
  );
  writeAll(filtered);
}

export function createClientActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `act-${crypto.randomUUID()}`;
  }
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
