import { ApiError } from './apiError';
export { ApiError } from './apiError';
import { cloud } from './cloud';
import { hostedApi } from './hostedApi';
import { readSseEvents } from './sseStream';
import type { Character, LeaderboardEntry, PendingActionRecord, Story, StoryInvite, StoryMessage, User } from '../types';

const SESSION_KEY = 'eventfy_tab_session_token';

export function getSessionToken(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(SESSION_KEY, token);
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Eventfy-Tab-Auth': '1',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers['X-Eventfy-Session'] = token;

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryAfterHeader = res.headers.get('retry-after');
    const parsedRetry = retryAfterHeader ? Number(retryAfterHeader) : undefined;
    const retryAfterSeconds =
      typeof parsedRetry === 'number' && Number.isFinite(parsedRetry) && parsedRetry > 0
        ? parsedRetry
        : typeof data?.retryAfterSeconds === 'number'
        ? data.retryAfterSeconds
        : undefined;
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, {
      code: data?.code,
      retryable: Boolean(data?.retryable) || res.status === 429 || res.status >= 500,
      retryAfterSeconds,
      data,
    });
  }
  return data as T;
}

export const localApi = {
  getMe: () => request<{ user: User | null }>('/api/me'),
  getDemoAccounts: () => request<{ accounts: User[] }>('/api/demo-accounts'),
  signInDemo: async (handle: string) => {
    const res = await request<{ user: User; token: string }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ handle, tabScoped: true }),
    });
    setSessionToken(res.token);
    return res.user;
  },
  signInGuest: async (displayName: string) => {
    const res = await request<{ user: User; token: string }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName, tabScoped: true }),
    });
    setSessionToken(res.token);
    return res.user;
  },
  signOut: async () => {
    await request('/api/auth/logout', { method: 'POST' });
    setSessionToken(null);
  },
  updateProfile: (patch: Partial<Pick<User, 'displayName' | 'bio' | 'showImages' | 'enableAudioNarration'>>) =>
    request<{ user: User }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  getMyLibrary: () => request<{ characters: Character[]; stories: Story[] }>('/api/me/library'),
  getLeaderboard: () => request<{ entries: LeaderboardEntry[] }>('/api/leaderboard'),

  listStories: (params?: { filter?: string; q?: string; includeArchived?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.filter) sp.set('filter', params.filter);
    if (params?.q) sp.set('q', params.q);
    if (params?.includeArchived) sp.set('includeArchived', 'true');
    const qs = sp.toString();
    return request<{ stories: Story[] }>(`/api/stories${qs ? `?${qs}` : ''}`);
  },

  createStory: (payload: {
    title: string;
    premise: string;
    mainQuest: string;
    openingScene?: string;
    tone?: string;
    theme?: string;
    imageStyle?: string;
    storyMechanics?: string;
    allowedClasses?: string[];
    allowedAncestries?: string[];
    maxPlayers?: number;
    isPrivate?: boolean;
  }) =>
    request<{ story: Story; invite: StoryInvite | null }>('/api/stories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStory: (storyId: string, inviteCode?: string | null) => {
    const qs = inviteCode ? `?invite=${encodeURIComponent(inviteCode)}` : '';
    return request<{
      story: Story;
      characters: Character[];
      messages: StoryMessage[];
      invites: StoryInvite[];
      pendingActions: PendingActionRecord[];
    }>(`/api/stories/${encodeURIComponent(storyId)}${qs}`);
  },

  unlockStory: (storyId: string, code: string) =>
    request<{ unlocked: boolean; story: Story }>(`/api/stories/${encodeURIComponent(storyId)}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  createCharacter: (
    storyId: string,
    payload: {
      name: string;
      ancestry: string;
      roleClass: string;
      portraitUrl?: string;
      abilities?: string;
      motivation?: string;
    }
  ) =>
    request<{ character: Character; story: Story }>(
      `/api/stories/${encodeURIComponent(storyId)}/characters`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  startStory: (storyId: string) =>
    request<{ story: Story }>(`/api/stories/${encodeURIComponent(storyId)}/start`, { method: 'POST' }),

  submitAction: async (
    storyId: string,
    payload: { clientActionId: string; content: string },
    options?: { simulate429?: boolean; onDelta?: (text: string) => void; onReset?: () => void }
  ) => {
    if (!options?.onDelta) {
      return request<{
        idempotent: boolean;
        actionMessage: StoryMessage;
        narrationMessage: StoryMessage | null;
        story: Story;
      }>(`/api/stories/${encodeURIComponent(storyId)}/actions`, {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: options?.simulate429 ? { 'X-Simulate-429': 'true' } : undefined,
      });
    }
    const token = getSessionToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream, application/json',
      'X-Eventfy-Tab-Auth': '1',
    };
    if (token) headers['X-Eventfy-Session'] = token;
    if (options.simulate429) headers['X-Simulate-429'] = 'true';
    const res = await fetch(`/api/stories/${encodeURIComponent(storyId)}/actions`, {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('text/event-stream')) {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        options.onReset?.();
        throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, {
          code: data?.code,
          retryable: Boolean(data?.retryable) || res.status === 429 || res.status >= 500,
          retryAfterSeconds: Number(res.headers.get('retry-after')) || data?.retryAfterSeconds || undefined,
          data,
        });
      }
      return data as {
        idempotent: boolean;
        actionMessage: StoryMessage;
        narrationMessage: StoryMessage | null;
        story: Story;
      };
    }
    let donePayload: {
      idempotent: boolean;
      actionMessage: StoryMessage;
      narrationMessage: StoryMessage | null;
      story: Story;
    } | null = null;
    try {
      await readSseEvents<Record<string, unknown>>(res, (event, data) => {
        if (event === 'delta' && typeof data?.text === 'string' && data.text.length > 0) {
          options.onDelta?.(data.text);
        } else if (event === 'done') {
          donePayload = data as typeof donePayload;
        } else if (event === 'error') {
          const status = typeof data?.status === 'number' ? data.status : 502;
          throw new ApiError(
            typeof data?.error === 'string' ? data.error : 'The narrator was interrupted. Retry your move safely.',
            status,
            {
              retryable: true,
              retryAfterSeconds: typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
            }
          );
        }
      });
    } catch (err) {
      options.onReset?.();
      if (err instanceof ApiError) throw err;
      throw new ApiError('The narrator was interrupted. Your move is saved — retry safely.', 502, {
        retryable: true,
      });
    }
    if (!donePayload) {
      options.onReset?.();
      throw new ApiError('The narrator stopped before finishing. Your move is saved — retry safely.', 502, {
        retryable: true,
      });
    }
    return donePayload;
  },

  toggleKarma: (messageId: string, direction: 'up' | 'down' = 'up') =>
    request<{ message: StoryMessage; karmaBalance: number }>(`/api/messages/${encodeURIComponent(messageId)}/karma`, {
      method: 'POST',
      body: JSON.stringify({ direction }),
    }),

  voteComplete: (storyId: string) =>
    request<{ completionVotes: string[]; story: Story }>(
      `/api/stories/${encodeURIComponent(storyId)}/vote-complete`,
      { method: 'POST' }
    ),

  completeStory: async (storyId: string, options?: { onDelta?: (text: string) => void; onReset?: () => void }) => {
    if (!options?.onDelta) {
      return request<{ story: Story; finale: StoryMessage }>(
        `/api/stories/${encodeURIComponent(storyId)}/complete`,
        { method: 'POST' }
      );
    }
    const token = getSessionToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream, application/json',
      'X-Eventfy-Tab-Auth': '1',
    };
    if (token) headers['X-Eventfy-Session'] = token;
    const res = await fetch(`/api/stories/${encodeURIComponent(storyId)}/complete`, {
      method: 'POST',
      headers,
      credentials: 'same-origin',
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('text/event-stream')) {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        options.onReset?.();
        throw new ApiError(data?.error || 'Could not write the ending. Try again shortly.', res.status, {
          retryable: res.status === 429 || res.status >= 500,
        });
      }
      return data as { story: Story; finale: StoryMessage };
    }
    let donePayload: { story: Story; finale: StoryMessage } | null = null;
    try {
      await readSseEvents<Record<string, unknown>>(res, (event, data) => {
        if (event === 'delta' && typeof data?.text === 'string' && data.text.length > 0) {
          options.onDelta?.(data.text);
        } else if (event === 'done') {
          donePayload = data as typeof donePayload;
        } else if (event === 'error') {
          throw new ApiError(
            typeof data?.error === 'string' ? data.error : 'Could not write the ending. Try again shortly.',
            typeof data?.status === 'number' ? data.status : 502,
            { retryable: true }
          );
        }
      });
    } catch (err) {
      options.onReset?.();
      if (err instanceof ApiError) throw err;
      throw new ApiError('Could not write the ending. Try again shortly.', 502, { retryable: true });
    }
    if (!donePayload) {
      options.onReset?.();
      throw new ApiError('Could not write the ending. Try again shortly.', 502, { retryable: true });
    }
    return donePayload;
  },

  cloneStory: (storyId: string) =>
    request<{ story: Story }>(`/api/stories/${encodeURIComponent(storyId)}/clone`, {
      method: 'POST',
    }),

  archiveStory: (storyId: string) =>
    request<{ story: Story }>(`/api/stories/${encodeURIComponent(storyId)}/archive`, {
      method: 'POST',
    }),

  restartStory: (storyId: string) =>
    request<{ story: Story; opening: StoryMessage }>(
      `/api/stories/${encodeURIComponent(storyId)}/restart`,
      { method: 'POST', body: JSON.stringify({ confirm: true }) }
    ),

  createInvite: (storyId: string) =>
    request<{ invite: StoryInvite }>(`/api/stories/${encodeURIComponent(storyId)}/invites`, {
      method: 'POST',
    }),

  exportStory: (storyId: string, mode: 'full' | 'narration') =>
    request<{
      mode: 'full' | 'narration';
      story: Story;
      characters: Character[];
      messages: StoryMessage[];
      exportedAt: string;
    }>(`/api/stories/${encodeURIComponent(storyId)}/export?mode=${mode}`),
};

export const api: typeof localApi = cloud ? hostedApi(cloud) : localApi;
