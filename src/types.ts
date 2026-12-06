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
export type FeedMode = 'following' | 'foryou' | 'nearby';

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
  type: 'like' | 'comment' | 'follow' | 'mention' | 'reply' | 'comment_like';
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

// ---------------------------------------------------------------------------
// Extended social features (stored in Netlify Database via /api)
// ---------------------------------------------------------------------------

export type Visibility = 'public' | 'friends' | 'private';

export interface TextOverlay {
  id: string;
  text: string;
  x: number; // 0..1 relative position (center)
  y: number;
  color: string;
  bg: boolean;
  size: number; // px at 360px wide preview
}

export interface StickerOverlay {
  id: string;
  emoji: string;
  x: number;
  y: number;
  scale: number;
}

export interface VideoEdits {
  filter?: string; // FILTERS id
  effect?: string; // EFFECTS id
  speed?: number; // playbackRate
  trimStart?: number; // seconds
  trimEnd?: number; // seconds (0 = end)
  texts?: TextOverlay[];
  stickers?: StickerOverlay[];
}

export interface ShortMeta {
  visibility: 'public' | 'friends';
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  musicId: string | null;
  keepOriginalSound: boolean;
  edits: VideoEdits;
  hashtags: string[];
  country: string | null;
  city: string | null;
  remixOf: string | null;
  remixKind: 'duet' | 'stitch' | null;
}

export interface FeedMetaEntry {
  views: number;
  saves: number;
  extraComments: number;
  meta: ShortMeta | null;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  language: string;
  privateAccount: boolean;
  allowDms: 'everyone' | 'following' | 'nobody';
  pushEnabled: boolean;
  pushLikes: boolean;
  pushComments: boolean;
  pushFollows: boolean;
  pushMessages: boolean;
  pushMentions: boolean;
}

export interface BlockedUser {
  uid: string;
  name: string;
  handle: string;
  avatar: string;
}

export interface GeoInfo {
  country: string | null;
  countryName: string | null;
  city: string | null;
}

export interface DbComment {
  id: string;
  shortId: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  text: string;
  createdAtMs: number;
}

export interface ActivityItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  type: 'mention' | 'reply' | 'comment_like' | string;
  shortId: string;
  commentId: string;
  message: string;
  read: boolean;
  createdAtMs: number;
}

export interface ProfileCard {
  uid: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
}

export interface Conversation {
  id: string;
  other: ProfileCard;
  lastPreview: string;
  lastSenderId: string;
  lastMessageAtMs: number;
  unread: boolean;
}

export interface DirectMessage {
  id: number;
  senderId: string;
  kind: 'text' | 'short' | 'video' | 'heart';
  body: string;
  shortId: string | null;
  mediaUrl: string | null;
  posterUrl: string | null;
  liked: boolean;
  createdAtMs: number;
}

export interface LiveStream {
  id: string;
  hostId: string;
  hostName: string;
  hostHandle: string;
  hostAvatar: string;
  title: string;
  status: 'live' | 'ended';
  likes: number;
  giftsTotal: number;
  peakViewers: number;
  viewers: number;
  startedAtMs: number;
  endedAtMs: number | null;
  thumbnail?: string | null;
}

export interface LiveEvent {
  id: number;
  userId: string;
  userName: string;
  userAvatar: string;
  kind: 'comment' | 'gift' | 'like' | 'join';
  body: string;
  giftId: string | null;
  createdAtMs: number;
}

/** Everything needed to (re)open the editor and publish a post. */
export interface DraftData {
  title: string;
  caption: string;
  category?: ShortCategory;
  videoUrl: string; // /api/media/v/... (empty for photo posts)
  posterUrl: string; // /api/media/i/... or preset image
  durationSec: number;
  musicId: string | null;
  keepOriginalSound: boolean;
  edits: VideoEdits;
  visibility: Visibility;
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  remixOf?: string | null;
  remixKind?: 'duet' | 'stitch' | null;
}

export interface DraftItem {
  id: string;
  status: 'draft' | 'private';
  data: DraftData;
  createdAtMs: number;
  updatedAtMs: number;
}

/** A request to open the creation studio pre-loaded for a duet/stitch or a saved draft. */
export type CreateIntent =
  | { kind: 'new' }
  | { kind: 'duet' | 'stitch'; source: ShortItem }
  | { kind: 'draft'; draft: DraftItem }
  | { kind: 'live' };

export interface CommentItemExtended extends CommentItem {
  parentId?: string | null;
  authorHandle?: string;
  origin: 'firestore' | 'starter-local' | 'db';
}
