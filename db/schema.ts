import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

/** Public profile cache mirrored from Firestore so the server can show names in DMs, live and mentions. */
export const profiles = pgTable('profiles', {
  uid: text('uid').primaryKey(),
  displayName: text('display_name').notNull(),
  handle: text('handle').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  uid: text('uid').primaryKey(),
  theme: text('theme').notNull().default('dark'),
  language: text('language').notNull().default('en'),
  privateAccount: boolean('private_account').notNull().default(false),
  allowDms: text('allow_dms').notNull().default('everyone'),
  pushEnabled: boolean('push_enabled').notNull().default(false),
  pushLikes: boolean('push_likes').notNull().default(true),
  pushComments: boolean('push_comments').notNull().default(true),
  pushFollows: boolean('push_follows').notNull().default(true),
  pushMessages: boolean('push_messages').notNull().default(true),
  pushMentions: boolean('push_mentions').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** Extra post data that the Firestore short document cannot hold (privacy, edits, music, location). */
export const shortMeta = pgTable('short_meta', {
  shortId: text('short_id').primaryKey(),
  authorId: text('author_id').notNull(),
  visibility: text('visibility').notNull().default('public'),
  allowComments: boolean('allow_comments').notNull().default(true),
  allowDuet: boolean('allow_duet').notNull().default(true),
  allowStitch: boolean('allow_stitch').notNull().default(true),
  musicId: text('music_id'),
  keepOriginalSound: boolean('keep_original_sound').notNull().default(true),
  edits: jsonb('edits').notNull().default({}),
  hashtags: text('hashtags').array().notNull().default([]),
  country: text('country'),
  city: text('city'),
  remixOf: text('remix_of'),
  remixKind: text('remix_kind'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shortStats = pgTable('short_stats', {
  shortId: text('short_id').primaryKey(),
  views: integer('views').notNull().default(0),
});

export const saves = pgTable(
  'saves',
  {
    userId: text('user_id').notNull(),
    shortId: text('short_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.shortId] }), index('saves_short_idx').on(t.shortId)],
);

export const notInterested = pgTable(
  'not_interested',
  {
    userId: text('user_id').notNull(),
    shortId: text('short_id').notNull(),
    authorId: text('author_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.shortId] })],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: text('reporter_id').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const blocks = pgTable(
  'blocks',
  {
    blockerId: text('blocker_id').notNull(),
    blockedId: text('blocked_id').notNull(),
    blockedName: text('blocked_name').notNull().default(''),
    blockedHandle: text('blocked_handle').notNull().default(''),
    blockedAvatar: text('blocked_avatar').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('blocks_blocked_idx').on(t.blockedId)],
);

/** Replies on every short, plus top-level comments on the built-in starter shorts. */
export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    shortId: text('short_id').notNull(),
    parentId: text('parent_id'),
    authorId: text('author_id').notNull(),
    authorName: text('author_name').notNull(),
    authorHandle: text('author_handle').notNull().default(''),
    authorAvatar: text('author_avatar').notNull().default(''),
    text: text('text').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('comments_short_idx').on(t.shortId)],
);

export const commentLikes = pgTable(
  'comment_likes',
  {
    userId: text('user_id').notNull(),
    commentId: text('comment_id').notNull(),
    shortId: text('short_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.commentId] }), index('comment_likes_short_idx').on(t.shortId)],
);

export const commentPins = pgTable('comment_pins', {
  shortId: text('short_id').primaryKey(),
  commentId: text('comment_id').notNull(),
  pinnedBy: text('pinned_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/** Notifications that Firestore cannot hold: mentions, replies, comment likes, live alerts. */
export const activity = pgTable(
  'activity',
  {
    id: serial('id').primaryKey(),
    recipientId: text('recipient_id').notNull(),
    actorId: text('actor_id').notNull(),
    actorName: text('actor_name').notNull(),
    actorAvatar: text('actor_avatar').notNull().default(''),
    type: text('type').notNull(),
    shortId: text('short_id').notNull().default(''),
    commentId: text('comment_id').notNull().default(''),
    message: text('message').notNull(),
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('activity_recipient_idx').on(t.recipientId)],
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    userA: text('user_a').notNull(),
    userB: text('user_b').notNull(),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    lastPreview: text('last_preview').notNull().default(''),
    lastSenderId: text('last_sender_id').notNull().default(''),
    aReadAt: timestamp('a_read_at'),
    bReadAt: timestamp('b_read_at'),
  },
  (t) => [index('conversations_a_idx').on(t.userA), index('conversations_b_idx').on(t.userB)],
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: text('conversation_id').notNull(),
    senderId: text('sender_id').notNull(),
    kind: text('kind').notNull(),
    body: text('body').notNull().default(''),
    shortId: text('short_id'),
    mediaUrl: text('media_url'),
    posterUrl: text('poster_url'),
    liked: boolean('liked').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('messages_conversation_idx').on(t.conversationId)],
);

export const liveStreams = pgTable('live_streams', {
  id: text('id').primaryKey(),
  hostId: text('host_id').notNull(),
  hostName: text('host_name').notNull(),
  hostHandle: text('host_handle').notNull().default(''),
  hostAvatar: text('host_avatar').notNull().default(''),
  title: text('title').notNull(),
  status: text('status').notNull().default('live'),
  likes: integer('likes').notNull().default(0),
  giftsTotal: integer('gifts_total').notNull().default(0),
  peakViewers: integer('peak_viewers').notNull().default(0),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
  lastHeartbeat: timestamp('last_heartbeat').defaultNow().notNull(),
});

export const liveViewers = pgTable(
  'live_viewers',
  {
    streamId: text('stream_id').notNull(),
    userId: text('user_id').notNull(),
    lastSeen: timestamp('last_seen').defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.streamId, t.userId] })],
);

export const liveEvents = pgTable(
  'live_events',
  {
    id: serial('id').primaryKey(),
    streamId: text('stream_id').notNull(),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    userAvatar: text('user_avatar').notNull().default(''),
    kind: text('kind').notNull(),
    body: text('body').notNull().default(''),
    giftId: text('gift_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('live_events_stream_idx').on(t.streamId)],
);

export const liveFrames = pgTable('live_frames', {
  streamId: text('stream_id').primaryKey(),
  frame: text('frame').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** Unpublished drafts and "Only me" posts. */
export const drafts = pgTable(
  'drafts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    status: text('status').notNull().default('draft'),
    data: jsonb('data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('drafts_user_idx').on(t.userId)],
);

export const mediaUploads = pgTable('media_uploads', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  kind: text('kind').notNull(),
  contentType: text('content_type').notNull(),
  size: integer('size').notNull(),
  chunkSize: integer('chunk_size').notNull(),
  chunks: integer('chunks').notNull(),
  complete: boolean('complete').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text('endpoint').primaryKey(),
    userId: text('user_id').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('push_user_idx').on(t.userId)],
);

/** Keys the server generates for itself at runtime (Web Push VAPID pair). */
export const appKeys = pgTable('app_keys', {
  name: text('name').primaryKey(),
  value: text('value').notNull(),
});
