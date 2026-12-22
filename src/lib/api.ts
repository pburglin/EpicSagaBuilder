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

export class ApiError extends Error {
  status: number;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  data?: unknown;

  constructor(
    message: string,
    status: number,
    extra?: { code?: string; retryable?: boolean; retryAfterSeconds?: number; data?: unknown }
  ) {
    super(message);
    this.status = status;
    this.code = extra?.code;
    this.retryable = extra?.retryable;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
    this.data = extra?.data;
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

export const api = {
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

  submitAction: (
    storyId: string,
    payload: { clientActionId: string; content: string },
    options?: { simulate429?: boolean }
  ) =>
    request<{
      idempotent: boolean;
      actionMessage: StoryMessage;
      narrationMessage: StoryMessage | null;
      story: Story;
    }>(`/api/stories/${encodeURIComponent(storyId)}/actions`, {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: options?.simulate429 ? { 'X-Simulate-429': 'true' } : undefined,
    }),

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

  completeStory: (storyId: string) =>
    request<{ story: Story; finale: StoryMessage }>(
      `/api/stories/${encodeURIComponent(storyId)}/complete`,
      { method: 'POST' }
    ),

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
