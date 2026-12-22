export interface User {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  isDemo: boolean;
  showImages: boolean;
  enableAudioNarration: boolean;
  karmaBalance: number;
  createdAt: string;
}

export type StoryStatus = 'open' | 'active' | 'completed' | 'archived';
export type StoryTheme = 'maritime' | 'highland' | 'forest' | 'river' | 'nocturne';

export interface Story {
  id: string;
  title: string;
  premise: string;
  mainQuest: string;
  openingScene: string;
  tone: string;
  theme: StoryTheme;
  imageStyle: string;
  storyMechanics: string;
  allowedClasses: string[];
  allowedAncestries: string[];
  maxPlayers: number;
  status: StoryStatus;
  isPrivate: boolean;
  createdBy: string;
  clonedFrom: string | null;
  round: number;
  coverVariant: string;
  createdAt: string;
  updatedAt: string;
  completionVotes: string[];
  completedAt: string | null;
  // Computed server-side summary fields
  hostName: string;
  hostHandle: string;
  characterCount: number;
  messageCount: number;
  isHost: boolean;
  isJoined: boolean;
  myCharacterId: string | null;
  myCharacterName: string | null;
  lastActivityAt: string;
  lastSnippet: string;
}

export interface Character {
  id: string;
  storyId: string;
  userId: string;
  name: string;
  ancestry: string;
  roleClass: string;
  portraitUrl: string;
  portraitSeed: string;
  abilities: string;
  motivation: string;
  createdAt: string;
}

export interface StoryMessage {
  id: string;
  storyId: string;
  userId: string | null;
  characterId: string | null;
  characterName: string;
  role: 'narrator' | 'action' | 'system';
  chapter: number;
  round: number;
  content: string;
  isFinale?: boolean;
  provider?: string;
  replyToActionId?: string;
  clientActionId: string | null;
  status: 'confirmed' | 'pending' | 'failed';
  karmaUserIds: string[];
  karmaCount: number;
  myKarmaVote?: number;
  karmaGivenByMe: boolean;
  authorHandle: string | null;
  characterRole: string | null;
  characterPortraitUrl: string;
  characterPortraitSeed: string;
  createdAt: string;
}

export interface StoryInvite {
  id: string;
  storyId: string;
  code: string;
  createdBy: string;
  maxUses: number;
  uses: number;
  redeemedBy: string[];
  createdAt: string;
}

export interface PendingActionRecord {
  clientActionId: string;
  storyId: string;
  userId?: string;
  characterName: string;
  content: string;
  status: 'pending' | 'rate_limited' | 'failed';
  error?: string;
  retryAfterSeconds?: number;
  retryAt?: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  userId: string;
  handle: string;
  displayName: string;
  isDemo: boolean;
  karma: number;
  actionsPenned: number;
  charactersCreated: number;
  storiesCompleted: number;
}
