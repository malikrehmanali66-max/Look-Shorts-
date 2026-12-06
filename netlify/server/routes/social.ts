import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  activity,
  blocks,
  commentLikes,
  commentPins,
  comments,
  conversations,
  db,
  drafts,
  notInterested,
  profiles,
  pushSubscriptions,
  reports,
  saves,
  shortMeta,
  shortStats,
  userSettings,
} from '../../../db/index.ts';
import { background, cleanText, geo, getProfileCard, ID_RE, type AppEnv } from '../lib/context.ts';
import { firestoreGet, getShortAuthor } from '../lib/firebase.ts';
import { getVapidKeys, sendPush, type PushCategory } from '../lib/push.ts';

export const socialRoutes = new Hono<AppEnv>();

const DEFAULT_SETTINGS = {
  theme: 'dark',
  language: 'en',
  privateAccount: false,
  allowDms: 'everyone',
  pushEnabled: false,
  pushLikes: true,
  pushComments: true,
  pushFollows: true,
  pushMessages: true,
  pushMentions: true,
};

function publicSettings(row: typeof userSettings.$inferSelect | undefined) {
  if (!row) return { ...DEFAULT_SETTINGS };
  const { uid: _uid, updatedAt: _u, ...rest } = row;
  return rest;
}

async function addActivity(entry: {
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  type: string;
  shortId?: string;
  commentId?: string;
  message: string;
}) {
  if (entry.recipientId === entry.actorId) return;
  // Respect blocks: no activity from people the recipient blocked.
  const [blocked] = await db
    .select()
    .from(blocks)
    .where(and(eq(blocks.blockerId, entry.recipientId), eq(blocks.blockedId, entry.actorId)));
  if (blocked) return;
  await db.insert(activity).values({
    recipientId: entry.recipientId,
    actorId: entry.actorId,
    actorName: entry.actorName.slice(0, 60),
    actorAvatar: entry.actorAvatar.slice(0, 512),
    type: entry.type,
    shortId: entry.shortId ?? '',
    commentId: entry.commentId ?? '',
    message: entry.message.slice(0, 200),
  });
}

function shortUrl(shortId?: string) {
  return shortId ? `/video/${encodeURIComponent(shortId)}` : '/';
}

// ---------- Me / settings ----------

socialRoutes.post('/me/sync', async (c) => {
  const uid = c.get('uid');
  const card = await getProfileCard(uid, c.get('token'), true);
  const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.uid, uid));
  const [savedRows, niRows, blockRows, blockedByRows, unreadActivity, convs] = await Promise.all([
    db.select({ shortId: saves.shortId }).from(saves).where(eq(saves.userId, uid)).orderBy(desc(saves.createdAt)),
    db.select().from(notInterested).where(eq(notInterested.userId, uid)),
    db.select().from(blocks).where(eq(blocks.blockerId, uid)),
    db.select({ blockerId: blocks.blockerId }).from(blocks).where(eq(blocks.blockedId, uid)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(activity)
      .where(and(eq(activity.recipientId, uid), eq(activity.read, false))),
    db
      .select()
      .from(conversations)
      .where(sql`${conversations.userA} = ${uid} or ${conversations.userB} = ${uid}`),
  ]);
  const unreadDms = convs.filter((cv) => {
    if (cv.lastSenderId === uid || !cv.lastSenderId) return false;
    const readAt = cv.userA === uid ? cv.aReadAt : cv.bReadAt;
    return !readAt || readAt < cv.lastMessageAt;
  }).length;
  return c.json({
    profile: card,
    settings: publicSettings(settingsRow),
    savedIds: savedRows.map((r) => r.shortId),
    notInterested: niRows.map((r) => ({ shortId: r.shortId, authorId: r.authorId })),
    blocks: blockRows.map((b) => ({
      uid: b.blockedId,
      name: b.blockedName,
      handle: b.blockedHandle,
      avatar: b.blockedAvatar,
    })),
    blockedBy: blockedByRows.map((b) => b.blockerId),
    unreadActivity: unreadActivity[0]?.n ?? 0,
    unreadDms,
    geo: geo(),
  });
});

socialRoutes.put('/me/settings', async (c) => {
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Partial<typeof userSettings.$inferInsert> = {};
  if (body.theme === 'dark' || body.theme === 'light') patch.theme = body.theme;
  if (typeof body.language === 'string' && /^[a-z]{2}$/.test(body.language)) patch.language = body.language;
  if (typeof body.privateAccount === 'boolean') patch.privateAccount = body.privateAccount;
  if (body.allowDms === 'everyone' || body.allowDms === 'following' || body.allowDms === 'nobody') {
    patch.allowDms = body.allowDms;
  }
  for (const key of ['pushLikes', 'pushComments', 'pushFollows', 'pushMessages', 'pushMentions'] as const) {
    if (typeof body[key] === 'boolean') patch[key] = body[key] as boolean;
  }
  const [row] = await db
    .insert(userSettings)
    .values({ uid, ...DEFAULT_SETTINGS, ...patch, updatedAt: new Date() })
    .onConflictDoUpdate({ target: userSettings.uid, set: { ...patch, updatedAt: new Date() } })
    .returning();
  return c.json({ settings: publicSettings(row) });
});

socialRoutes.get('/users/:uid/card', async (c) => {
  const uid = c.req.param('uid');
  if (!ID_RE.test(uid)) return c.json({ error: 'Bad id' }, 400);
  const card = await getProfileCard(uid, c.get('token'));
  const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.uid, uid));
  return c.json({ profile: card, privateAccount: settingsRow?.privateAccount ?? false });
});

socialRoutes.post('/users/lookup', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { handles?: unknown };
  const handles = Array.isArray(body.handles)
    ? body.handles.filter((h): h is string => typeof h === 'string').map((h) => h.toLowerCase()).slice(0, 20)
    : [];
  if (handles.length === 0) return c.json({ users: [] });
  const rows = await db.select().from(profiles).where(inArray(profiles.handle, handles));
  return c.json({ users: rows.map((r) => ({ uid: r.uid, handle: r.handle, displayName: r.displayName })) });
});

// ---------- Feed metadata ----------

socialRoutes.get('/feed/meta', async (c) => {
  const ids = (c.req.query('ids') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => ID_RE.test(s))
    .slice(0, 200);
  if (ids.length === 0) return c.json({ items: {} });
  const uid = c.get('uid');
  const [metaRows, statRows, saveCounts, commentCounts] = await Promise.all([
    db.select().from(shortMeta).where(inArray(shortMeta.shortId, ids)),
    db.select().from(shortStats).where(inArray(shortStats.shortId, ids)),
    db
      .select({ shortId: saves.shortId, n: sql<number>`count(*)::int` })
      .from(saves)
      .where(inArray(saves.shortId, ids))
      .groupBy(saves.shortId),
    db
      .select({ shortId: comments.shortId, n: sql<number>`count(*)::int` })
      .from(comments)
      .where(inArray(comments.shortId, ids))
      .groupBy(comments.shortId),
  ]);
  const items: Record<string, unknown> = {};
  for (const id of ids) items[id] = { views: 0, saves: 0, extraComments: 0, meta: null };
  for (const m of metaRows) {
    (items[m.shortId] as Record<string, unknown>).meta = {
      visibility: m.visibility,
      allowComments: m.allowComments,
      allowDuet: m.allowDuet,
      allowStitch: m.allowStitch,
      musicId: m.musicId,
      keepOriginalSound: m.keepOriginalSound,
      edits: m.edits,
      hashtags: m.hashtags,
      country: m.country,
      city: m.city,
      remixOf: m.remixOf,
      remixKind: m.remixKind,
    };
  }
  for (const s of statRows) (items[s.shortId] as Record<string, unknown>).views = s.views;
  for (const s of saveCounts) (items[s.shortId] as Record<string, unknown>).saves = s.n;
  for (const s of commentCounts) (items[s.shortId] as Record<string, unknown>).extraComments = s.n;
  return c.json({ items });
});

socialRoutes.post('/shorts/:id/meta', async (c) => {
  const shortId = c.req.param('id');
  const uid = c.get('uid');
  const author = await getShortAuthor(shortId, c.get('token'));
  if (author !== uid) return c.json({ error: 'Only the creator can change this post.' }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const visibility = ['public', 'friends'].includes(String(body.visibility)) ? String(body.visibility) : 'public';
  const hashtags = Array.isArray(body.hashtags)
    ? body.hashtags
        .filter((h): h is string => typeof h === 'string')
        .map((h) => h.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 40))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const edits = body.edits && typeof body.edits === 'object' ? body.edits : {};
  if (JSON.stringify(edits).length > 20000) return c.json({ error: 'Too many edits.' }, 400);
  const location = geo();
  const [existing] = await db.select().from(shortMeta).where(eq(shortMeta.shortId, shortId));
  const values = {
    shortId,
    authorId: uid,
    visibility,
    allowComments: body.allowComments !== false,
    allowDuet: body.allowDuet !== false,
    allowStitch: body.allowStitch !== false,
    musicId: typeof body.musicId === 'string' ? body.musicId.slice(0, 40) : null,
    keepOriginalSound: body.keepOriginalSound !== false,
    edits,
    hashtags,
    remixOf: typeof body.remixOf === 'string' && ID_RE.test(body.remixOf) ? body.remixOf : null,
    remixKind: body.remixKind === 'duet' || body.remixKind === 'stitch' ? body.remixKind : null,
    country: existing?.country ?? location.country,
    city: existing?.city ?? location.city,
  };
  await db.insert(shortMeta).values(values).onConflictDoUpdate({ target: shortMeta.shortId, set: values });
  return c.json({ ok: true, country: values.country, city: values.city });
});

socialRoutes.patch('/shorts/:id/meta', async (c) => {
  const shortId = c.req.param('id');
  const uid = c.get('uid');
  const author = await getShortAuthor(shortId, c.get('token'));
  if (author !== uid) return c.json({ error: 'Only the creator can change this post.' }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Partial<typeof shortMeta.$inferInsert> = {};
  if (body.visibility === 'public' || body.visibility === 'friends') patch.visibility = body.visibility;
  if (typeof body.allowComments === 'boolean') patch.allowComments = body.allowComments;
  if (typeof body.allowDuet === 'boolean') patch.allowDuet = body.allowDuet;
  if (typeof body.allowStitch === 'boolean') patch.allowStitch = body.allowStitch;
  await db
    .insert(shortMeta)
    .values({ shortId, authorId: uid, ...patch })
    .onConflictDoUpdate({ target: shortMeta.shortId, set: patch });
  return c.json({ ok: true });
});

socialRoutes.post('/shorts/:id/view', async (c) => {
  const shortId = c.req.param('id');
  if (!ID_RE.test(shortId)) return c.json({ error: 'Bad id' }, 400);
  await db
    .insert(shortStats)
    .values({ shortId, views: 1 })
    .onConflictDoUpdate({ target: shortStats.shortId, set: { views: sql`${shortStats.views} + 1` } });
  return c.json({ ok: true });
});

// ---------- Saves / not interested / reports / blocks ----------

socialRoutes.post('/shorts/:id/save', async (c) => {
  const shortId = c.req.param('id');
  if (!ID_RE.test(shortId)) return c.json({ error: 'Bad id' }, 400);
  await db.insert(saves).values({ userId: c.get('uid'), shortId }).onConflictDoNothing();
  return c.json({ ok: true });
});

socialRoutes.delete('/shorts/:id/save', async (c) => {
  await db.delete(saves).where(and(eq(saves.userId, c.get('uid')), eq(saves.shortId, c.req.param('id'))));
  return c.json({ ok: true });
});

socialRoutes.post('/shorts/:id/not-interested', async (c) => {
  const shortId = c.req.param('id');
  if (!ID_RE.test(shortId)) return c.json({ error: 'Bad id' }, 400);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const authorId = typeof body.authorId === 'string' && ID_RE.test(body.authorId) ? body.authorId : null;
  await db.insert(notInterested).values({ userId: c.get('uid'), shortId, authorId }).onConflictDoNothing();
  return c.json({ ok: true });
});

socialRoutes.delete('/shorts/:id/not-interested', async (c) => {
  await db
    .delete(notInterested)
    .where(and(eq(notInterested.userId, c.get('uid')), eq(notInterested.shortId, c.req.param('id'))));
  return c.json({ ok: true });
});

socialRoutes.post('/reports', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const targetType = ['short', 'user', 'comment', 'live', 'message'].includes(String(body.targetType))
    ? String(body.targetType)
    : null;
  const targetId = cleanText(body.targetId, 128);
  const reason = cleanText(body.reason, 80);
  if (!targetType || !targetId || !reason) return c.json({ error: 'Choose a reason.' }, 400);
  await db.insert(reports).values({
    reporterId: c.get('uid'),
    targetType,
    targetId,
    reason,
    details: cleanText(body.details, 500),
  });
  return c.json({ ok: true });
});

socialRoutes.get('/blocks', async (c) => {
  const rows = await db.select().from(blocks).where(eq(blocks.blockerId, c.get('uid'))).orderBy(desc(blocks.createdAt));
  return c.json({
    blocks: rows.map((b) => ({ uid: b.blockedId, name: b.blockedName, handle: b.blockedHandle, avatar: b.blockedAvatar })),
  });
});

socialRoutes.post('/blocks', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const blockedId = typeof body.uid === 'string' && ID_RE.test(body.uid) ? body.uid : null;
  if (!blockedId || blockedId === c.get('uid')) return c.json({ error: 'Cannot block this account.' }, 400);
  await db
    .insert(blocks)
    .values({
      blockerId: c.get('uid'),
      blockedId,
      blockedName: cleanText(body.name, 60),
      blockedHandle: cleanText(body.handle, 32),
      blockedAvatar: cleanText(body.avatar, 512),
    })
    .onConflictDoNothing();
  return c.json({ ok: true });
});

socialRoutes.delete('/blocks/:uid', async (c) => {
  await db.delete(blocks).where(and(eq(blocks.blockerId, c.get('uid')), eq(blocks.blockedId, c.req.param('uid'))));
  return c.json({ ok: true });
});

// ---------- Comments (replies, starter-short comments, likes, pins) ----------

async function findCommentAuthor(shortId: string, commentId: string, token: string): Promise<string | null> {
  const [row] = await db.select({ authorId: comments.authorId }).from(comments).where(eq(comments.id, commentId));
  if (row) return row.authorId;
  if (!ID_RE.test(commentId) || shortId.startsWith('starter_')) return null;
  const doc = await firestoreGet(`shorts/${shortId}/comments/${commentId}`, token);
  return typeof doc?.authorId === 'string' ? doc.authorId : null;
}

socialRoutes.get('/shorts/:id/comments', async (c) => {
  const shortId = c.req.param('id');
  if (!ID_RE.test(shortId)) return c.json({ error: 'Bad id' }, 400);
  const uid = c.get('uid');
  const [rows, likeCounts, myLikes, pin] = await Promise.all([
    db.select().from(comments).where(eq(comments.shortId, shortId)).orderBy(desc(comments.createdAt)).limit(500),
    db
      .select({ commentId: commentLikes.commentId, n: sql<number>`count(*)::int` })
      .from(commentLikes)
      .where(eq(commentLikes.shortId, shortId))
      .groupBy(commentLikes.commentId),
    db
      .select({ commentId: commentLikes.commentId })
      .from(commentLikes)
      .where(and(eq(commentLikes.shortId, shortId), eq(commentLikes.userId, uid))),
    db.select().from(commentPins).where(eq(commentPins.shortId, shortId)),
  ]);
  return c.json({
    comments: rows.map((r) => ({
      id: r.id,
      shortId: r.shortId,
      parentId: r.parentId,
      authorId: r.authorId,
      authorName: r.authorName,
      authorHandle: r.authorHandle,
      authorAvatar: r.authorAvatar,
      text: r.text,
      createdAtMs: r.createdAt.getTime(),
    })),
    likes: Object.fromEntries(likeCounts.map((l) => [l.commentId, l.n])),
    likedByMe: myLikes.map((l) => l.commentId),
    pinnedId: pin[0]?.commentId ?? null,
  });
});

socialRoutes.post('/shorts/:id/comments', async (c) => {
  const shortId = c.req.param('id');
  if (!ID_RE.test(shortId)) return c.json({ error: 'Bad id' }, 400);
  const uid = c.get('uid');
  const token = c.get('token');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const text = cleanText(body.text, 300);
  if (!text) return c.json({ error: 'Write something first.' }, 400);
  const parentId = typeof body.parentId === 'string' && body.parentId.length <= 128 ? body.parentId : null;
  if (!parentId && !shortId.startsWith('starter_')) {
    return c.json({ error: 'Top-level comments on this short are stored with the short itself.' }, 400);
  }
  const [meta] = await db.select().from(shortMeta).where(eq(shortMeta.shortId, shortId));
  if (meta && !meta.allowComments && meta.authorId !== uid) {
    return c.json({ error: 'The creator turned off comments for this short.' }, 403);
  }
  const author = await getProfileCard(uid, token);
  if (!author) return c.json({ error: 'Profile not found.' }, 400);
  const id = crypto.randomUUID();
  const [row] = await db
    .insert(comments)
    .values({
      id,
      shortId,
      parentId,
      authorId: uid,
      authorName: author.displayName,
      authorHandle: author.handle,
      authorAvatar: author.avatarUrl,
      text,
    })
    .returning();

  const shortTitle = cleanText(body.shortTitle, 60);
  const mentionIds = Array.isArray(body.mentions)
    ? [...new Set(body.mentions.filter((m): m is string => typeof m === 'string' && ID_RE.test(m)))].slice(0, 10)
    : [];

  background(
    (async () => {
      const notified = new Set<string>();
      if (parentId) {
        const parentAuthor = await findCommentAuthor(shortId, parentId, token);
        if (parentAuthor && parentAuthor !== uid) {
          notified.add(parentAuthor);
          const message = `${author.displayName} replied to your comment: "${text.slice(0, 70)}"`;
          await addActivity({
            recipientId: parentAuthor,
            actorId: uid,
            actorName: author.displayName,
            actorAvatar: author.avatarUrl,
            type: 'reply',
            shortId,
            commentId: id,
            message,
          });
          await sendPush(parentAuthor, 'comments', { title: 'New reply', body: message, url: shortUrl(shortId) });
        }
      }
      for (const m of mentionIds) {
        if (m === uid || notified.has(m)) continue;
        notified.add(m);
        const message = `${author.displayName} mentioned you in a comment${shortTitle ? ` on "${shortTitle}"` : ''}: "${text.slice(0, 60)}"`;
        await addActivity({
          recipientId: m,
          actorId: uid,
          actorName: author.displayName,
          actorAvatar: author.avatarUrl,
          type: 'mention',
          shortId,
          commentId: id,
          message,
        });
        await sendPush(m, 'mentions', { title: 'You were mentioned', body: message, url: shortUrl(shortId) });
      }
    })(),
  );

  return c.json({
    comment: {
      id: row.id,
      shortId,
      parentId,
      authorId: uid,
      authorName: author.displayName,
      authorHandle: author.handle,
      authorAvatar: author.avatarUrl,
      text,
      createdAtMs: row.createdAt.getTime(),
    },
  });
});

socialRoutes.delete('/comments/:id', async (c) => {
  const id = c.req.param('id');
  const uid = c.get('uid');
  const [row] = await db.select().from(comments).where(eq(comments.id, id));
  if (!row) return c.json({ error: 'Not found' }, 404);
  const shortAuthor = await getShortAuthor(row.shortId, c.get('token'));
  if (row.authorId !== uid && shortAuthor !== uid) return c.json({ error: 'Not allowed' }, 403);
  await db.delete(comments).where(sql`${comments.id} = ${id} or ${comments.parentId} = ${id}`);
  return c.json({ ok: true });
});

socialRoutes.post('/comments/:id/like', async (c) => {
  const commentId = c.req.param('id');
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const shortId = typeof body.shortId === 'string' && ID_RE.test(body.shortId) ? body.shortId : null;
  if (!shortId || commentId.length > 128) return c.json({ error: 'Bad request' }, 400);
  const inserted = await db
    .insert(commentLikes)
    .values({ userId: uid, commentId, shortId })
    .onConflictDoNothing()
    .returning();
  if (inserted.length > 0) {
    const token = c.get('token');
    background(
      (async () => {
        const commentAuthor = await findCommentAuthor(shortId, commentId, token);
        if (!commentAuthor || commentAuthor === uid) return;
        const actor = await getProfileCard(uid, token);
        if (!actor) return;
        const message = `${actor.displayName} liked your comment`;
        await addActivity({
          recipientId: commentAuthor,
          actorId: uid,
          actorName: actor.displayName,
          actorAvatar: actor.avatarUrl,
          type: 'comment_like',
          shortId,
          commentId,
          message,
        });
        await sendPush(commentAuthor, 'likes', { title: 'Comment liked', body: message, url: shortUrl(shortId) });
      })(),
    );
  }
  return c.json({ ok: true });
});

socialRoutes.delete('/comments/:id/like', async (c) => {
  await db
    .delete(commentLikes)
    .where(and(eq(commentLikes.userId, c.get('uid')), eq(commentLikes.commentId, c.req.param('id'))));
  return c.json({ ok: true });
});

socialRoutes.post('/shorts/:id/pin', async (c) => {
  const shortId = c.req.param('id');
  const uid = c.get('uid');
  const author = await getShortAuthor(shortId, c.get('token'));
  if (author !== uid) return c.json({ error: 'Only the creator can pin comments.' }, 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const commentId = cleanText(body.commentId, 128);
  if (!commentId) return c.json({ error: 'Bad request' }, 400);
  await db
    .insert(commentPins)
    .values({ shortId, commentId, pinnedBy: uid })
    .onConflictDoUpdate({ target: commentPins.shortId, set: { commentId, pinnedBy: uid, createdAt: new Date() } });
  return c.json({ ok: true });
});

socialRoutes.delete('/shorts/:id/pin', async (c) => {
  const shortId = c.req.param('id');
  const author = await getShortAuthor(shortId, c.get('token'));
  if (author !== c.get('uid')) return c.json({ error: 'Only the creator can unpin comments.' }, 403);
  await db.delete(commentPins).where(eq(commentPins.shortId, shortId));
  return c.json({ ok: true });
});

/** Mention notifications for top-level comments that live in Firestore. */
socialRoutes.post('/mentions', async (c) => {
  const uid = c.get('uid');
  const token = c.get('token');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const shortId = typeof body.shortId === 'string' && ID_RE.test(body.shortId) ? body.shortId : '';
  const text = cleanText(body.text, 300);
  const ids = Array.isArray(body.recipientIds)
    ? [...new Set(body.recipientIds.filter((m): m is string => typeof m === 'string' && ID_RE.test(m)))].slice(0, 10)
    : [];
  const actor = await getProfileCard(uid, token);
  if (!actor || !text) return c.json({ ok: true });
  background(
    (async () => {
      for (const r of ids) {
        if (r === uid) continue;
        const message = `${actor.displayName} mentioned you: "${text.slice(0, 80)}"`;
        await addActivity({
          recipientId: r,
          actorId: uid,
          actorName: actor.displayName,
          actorAvatar: actor.avatarUrl,
          type: 'mention',
          shortId,
          message,
        });
        await sendPush(r, 'mentions', { title: 'You were mentioned', body: message, url: shortUrl(shortId) });
      }
    })(),
  );
  return c.json({ ok: true });
});

/** Push alerts for likes, comments and follows (the notification itself is stored in Firestore). */
const notifyLimiter = new Map<string, number>();
socialRoutes.post('/notify', async (c) => {
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const recipientId = typeof body.recipientId === 'string' && ID_RE.test(body.recipientId) ? body.recipientId : null;
  const type = body.type === 'like' || body.type === 'comment' || body.type === 'follow' ? body.type : null;
  if (!recipientId || !type || recipientId === uid || recipientId.startsWith('creator_')) return c.json({ ok: true });
  const key = `${uid}:${recipientId}:${type}`;
  const last = notifyLimiter.get(key) ?? 0;
  if (Date.now() - last < 30_000) return c.json({ ok: true });
  notifyLimiter.set(key, Date.now());
  const actor = await getProfileCard(uid, c.get('token'));
  if (!actor) return c.json({ ok: true });
  const shortId = typeof body.shortId === 'string' && ID_RE.test(body.shortId) ? body.shortId : undefined;
  const text = cleanText(body.text, 80);
  const map: Record<string, { cat: PushCategory; title: string; body: string }> = {
    like: { cat: 'likes', title: 'New like', body: `${actor.displayName} liked your video` },
    comment: { cat: 'comments', title: 'New comment', body: `${actor.displayName} commented: "${text}"` },
    follow: { cat: 'follows', title: 'New follower', body: `${actor.displayName} started following you` },
  };
  const entry = map[type];
  background(
    sendPush(recipientId, entry.cat, {
      title: entry.title,
      body: entry.body,
      url: type === 'follow' ? `/profile/${uid}` : shortUrl(shortId),
    }),
  );
  return c.json({ ok: true });
});

// ---------- Activity ----------

socialRoutes.get('/activity', async (c) => {
  const rows = await db
    .select()
    .from(activity)
    .where(eq(activity.recipientId, c.get('uid')))
    .orderBy(desc(activity.createdAt))
    .limit(60);
  return c.json({
    items: rows.map((r) => ({
      id: `a${r.id}`,
      recipientId: r.recipientId,
      actorId: r.actorId,
      actorName: r.actorName,
      actorAvatar: r.actorAvatar,
      type: r.type,
      shortId: r.shortId,
      commentId: r.commentId,
      message: r.message,
      read: r.read,
      createdAtMs: r.createdAt.getTime(),
    })),
  });
});

socialRoutes.post('/activity/read', async (c) => {
  await db.update(activity).set({ read: true }).where(eq(activity.recipientId, c.get('uid')));
  return c.json({ ok: true });
});

// ---------- Drafts & private posts ----------

socialRoutes.get('/drafts', async (c) => {
  const rows = await db
    .select()
    .from(drafts)
    .where(eq(drafts.userId, c.get('uid')))
    .orderBy(desc(drafts.updatedAt))
    .limit(100);
  return c.json({
    drafts: rows.map((r) => ({
      id: r.id,
      status: r.status,
      data: r.data,
      createdAtMs: r.createdAt.getTime(),
      updatedAtMs: r.updatedAt.getTime(),
    })),
  });
});

function validDraftData(data: unknown): data is Record<string, unknown> {
  return !!data && typeof data === 'object' && JSON.stringify(data).length < 40000;
}

socialRoutes.post('/drafts', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!validDraftData(body.data)) return c.json({ error: 'Draft is too large.' }, 400);
  const status = body.status === 'private' ? 'private' : 'draft';
  const id = crypto.randomUUID();
  await db.insert(drafts).values({ id, userId: c.get('uid'), status, data: body.data });
  return c.json({ id });
});

socialRoutes.put('/drafts/:id', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Partial<typeof drafts.$inferInsert> = { updatedAt: new Date() };
  if (body.status === 'private' || body.status === 'draft') patch.status = body.status;
  if (body.data !== undefined) {
    if (!validDraftData(body.data)) return c.json({ error: 'Draft is too large.' }, 400);
    patch.data = body.data;
  }
  const res = await db
    .update(drafts)
    .set(patch)
    .where(and(eq(drafts.id, c.req.param('id')), eq(drafts.userId, c.get('uid'))))
    .returning({ id: drafts.id });
  if (res.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ ok: true });
});

socialRoutes.delete('/drafts/:id', async (c) => {
  await db.delete(drafts).where(and(eq(drafts.id, c.req.param('id')), eq(drafts.userId, c.get('uid'))));
  return c.json({ ok: true });
});

// ---------- Push subscriptions ----------

socialRoutes.get('/push/key', async (c) => {
  const keys = await getVapidKeys();
  return c.json({ publicKey: keys.publicKey });
});

socialRoutes.post('/push/subscribe', async (c) => {
  const uid = c.get('uid');
  const body = (await c.req.json().catch(() => ({}))) as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  const endpoint = typeof body.endpoint === 'string' && body.endpoint.startsWith('https://') ? body.endpoint : null;
  const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : null;
  const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : null;
  if (!endpoint || !p256dh || !auth) return c.json({ error: 'Invalid subscription.' }, 400);
  await db
    .insert(pushSubscriptions)
    .values({ endpoint, userId: uid, p256dh, auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: uid, p256dh, auth } });
  await db
    .insert(userSettings)
    .values({ uid, ...DEFAULT_SETTINGS, pushEnabled: true })
    .onConflictDoUpdate({ target: userSettings.uid, set: { pushEnabled: true, updatedAt: new Date() } });
  return c.json({ ok: true });
});

socialRoutes.post('/push/unsubscribe', async (c) => {
  const uid = c.get('uid');
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, uid));
  await db
    .insert(userSettings)
    .values({ uid, ...DEFAULT_SETTINGS, pushEnabled: false })
    .onConflictDoUpdate({ target: userSettings.uid, set: { pushEnabled: false, updatedAt: new Date() } });
  return c.json({ ok: true });
});

socialRoutes.post('/push/test', async (c) => {
  await sendPush(c.get('uid'), 'test', {
    title: 'Look Shorts',
    body: 'Push notifications are working 🎉',
    url: '/',
    tag: 'test',
  });
  return c.json({ ok: true });
});
