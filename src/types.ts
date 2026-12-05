export const BLUEPRINT_LIMITS = {
  MAX_DISPLAY_NAME: 60,
  MIN_HANDLE: 2,
  MAX_HANDLE: 32,
  HANDLE_PATTERN: /^[a-zA-Z0-9_.]+$/,
  MAX_BIO: 160,
  MAX_TITLE: 100,
  MAX_CAPTION: 280,
  MAX_AUDIO_TITLE: 80,
  MAX_COMMENT: 300,
  MAX_URL: 512,
} as const;

export const SHORT_CATEGORIES = [
  'comedy',
  'music',
  'sports',
  'tech',
  'food',
  'travel',
  'lifestyle',
  'other',
] as const;

export type ShortCategory = (typeof SHORT_CATEGORIES)[number];
export type CommentSentiment = 'praise' | 'question' | 'critique' | 'other';
export type NavTab = 'home' | 'search' | 'upload' | 'inbox' | 'profile';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  isPublicProfile: boolean;
  followersCount: number;
  followingCount: number;
  likesCount: number;
}

export interface ShortItem {
  id: string;
  source: 'starter' | 'firestore';
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  title: string;
  caption: string;
  audioTitle: string;
  category: ShortCategory;
  posterUrl: string;
  videoUrl: string;
  durationSec: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  safetyPass: boolean;
  hookScore: number;
  decisionConfidence: number;
  createdAtMs: number;
  synthFreq?: number;
}

export interface CommentItem {
  id: string;
  shortId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  sentiment: CommentSentiment;
  createdAtMs: number;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  type: 'like' | 'comment' | 'follow';
  shortId: string;
  shortTitle: string;
  message: string;
  read: boolean;
  createdAtMs: number;
}

export interface DecisionAnalysis {
  safetyPass: boolean;
  safetyProbability: number;
  safetyConfidence: number;
  category: ShortCategory;
  categoryConfidence: number;
  categoryProbabilities: Record<string, number>;
  hookScore: number;
  hookNormalized: number;
  hookTopLabel: string;
  hookConfidence: number;
}

export interface CommentModerationResult {
  allowed: boolean;
  safetyProbability: number;
  sentiment: CommentSentiment;
  sentimentConfidence: number;
}

/** Identifies a creator whose profile page should be opened. */
export interface ProfileTarget {
  uid: string;
  name: string;
  handle: string;
  avatar: string;
  isStarter: boolean;
}
