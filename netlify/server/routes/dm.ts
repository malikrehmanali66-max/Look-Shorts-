import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { blocks, conversations, db, messages, profiles, userSettings } from '../../../db/index.ts';
import { background, cleanText, getProfileCard, ID_RE, type AppEnv } from '../lib/context.ts';
import { firestoreGet } from '../lib/firebase.ts';
import { sendPush } from '../lib/push.ts';

export const dmRoutes = new Hono<AppEnv>();

function convId(a: string, b: string) {
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function serializeMessage(m: typeof messages.$inferSelect) {
  return {
    id: m.id,
    senderId: m.senderId,
    kind: m.kind,
    body: m.body,
    shortId: m.shortId,
    mediaUrl: m.mediaUrl,
    posterUrl: m.posterUrl,
    liked: m.liked,
    createdAtMs: m.createdAt.getTime(),
  };
}

async function canMessage(sender: string, recipient: string, token: string): Promise<string | null> {
  const blockRows = await db
    .select()
    .from(blocks)
    .where(
      sql`(${blocks.blockerId} = ${sender} and ${blocks.blockedId} = ${recipient}) or (${blocks.blockerId} = ${recipient} and ${blocks.blockedId} = ${sender})`,
    );
  if (blockRows.some((b) => b.blockerId === sender)) return 'You blocked this account. Unblock to send messages.';
  if (blockRows.length > 0) return 'You can’t message this account.';
  const [settings] = await db.select().from(userSettings).where(eq(userSettings.uid, recipient));
  const allow = settings?.allowDms ?? 'everyone';
  if (allow === 'nobody') return 'This account doesn’t accept messages.';
  if (allow === 'following') {
    // Only people the recipient follows may write to them.
    const follow = await firestoreGet(`follows/${recipient}_${sender}`, token);
    if (!follow) return 'This account only accepts messages from people they follow.';
  }
  return null;
}

dmRoutes.get('/conversations', async (c) => {
  const uid = c.get('uid');
  const rows = await db
    .select()
    .from(conversations)
    .where(sql`${conversations.userA} = ${uid} or ${conversations.userB} = ${uid}`)
    .orderBy(desc(conversations.lastMessageAt))
    .limit(100);
  const otherIds = rows.map((r) => (r.userA === uid ? r.userB : r.userA));
  const cards = otherIds.length
    ? await db.select().from(profiles).where(inArray(profiles.uid, otherIds))
    : [];
  const byId = new Map(cards.map((p) => [p.uid, p]));
  return c.json({
    conversations: rows.map((r) => {
      const other = r.userA === uid ? r.userB : r.userA;
      const readAt = r.userA === uid ? r.aReadAt : r.bReadAt;
      const p = byId.get(other);
      return {
        id: r.id,
        other: {
          uid: other,
          displayName: p?.displayName ?? 'Look Shorts user',
          handle: p?.handle ?? '',
          avatarUrl: p?.avatarUrl ?? '',
        },
        lastPreview: r.lastPreview,
        lastSenderId: r.lastSenderId,
        lastMessageAtMs: r.lastMessageAt.getTime(),
        unread: r.lastSenderId !== uid && !!r.lastSenderId && (!readAt || readAt < r.lastMessageAt),
      };
    }),
  });
});

dmRoutes.get('/unread', async (c) => {
  const uid = c.get('uid');
  const rows = await db
    .select()
    .from(conversations)
    .where(sql`${conversations.userA} = ${uid} or ${conversations.userB} = ${uid}`);
  const unread = rows.filter((r) => {
    if (r.lastSenderId === uid || !r.lastSenderId) return false;
    const readAt = r.userA === uid ? r.aReadAt : r.bReadAt;
    return !readAt || readAt < r.lastMessageAt;
  }).length;
  return c.json({ unread });
});

dmRoutes.get('/:other/messages', async (c) => {
  const uid = c.get('uid');
  const other = c.req.param('other');
  if (!ID_RE.test(other) || other === uid) return c.json({ error: 'Bad id' }, 400);
  const after = Number(c.req.query('after') ?? 0) || 0;
  const id = convId(uid, other);
  const rows = after
    ? await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, id), gt(messages.id, after)))
        .orderBy(asc(messages.id))
        .limit(200)
    : (
        await db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, id))
          .orderBy(desc(messages.id))
          .limit(200)
      ).reverse();
  // Likes can change on older messages: send the liked ids so the client can refresh hearts.
  const likedIds = after
    ? (
        await db
          .select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.conversationId, id), eq(messages.liked, true)))
      ).map((r) => r.id)
    : undefined;
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, id));
  const otherReadAt = conv ? (conv.userA === other ? conv.aReadAt : conv.bReadAt) : null;
  const profile = after ? undefined : await getProfileCard(other, c.get('token'));
  const blocked = after ? undefined : await canMessage(uid, other, c.get('token'));
  return c.json({
    messages: rows.map(serializeMessage),
    likedIds,
    otherReadAtMs: otherReadAt ? otherReadAt.getTime() : 0,
    other: profile,
    cannotMessageReason: blocked ?? null,
  });
});

dmRoutes.post('/:other/messages', async (c) => {
  const uid = c.get('uid');
  const token = c.get('token');
  const other = c.req.param('other');
  if (!ID_RE.test(other) || other === uid || other.startsWith('creator_')) {
    return c.json({ error: 'You can’t message this account.' }, 400);
  }
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = ['text', 'short', 'video', 'heart'].includes(String(body.kind)) ? String(body.kind) : null;
  if (!kind) return c.json({ error: 'Unsupported message.' }, 400);
  const text = cleanText(body.body, 1000);
  if (kind === 'text' && !text) return c.json({ error: 'Message is empty.' }, 400);
  const shortId = kind === 'short' && typeof body.shortId === 'string' && ID_RE.test(body.shortId) ? body.shortId : null;
  if (kind === 'short' && !shortId) return c.json({ error: 'Missing video.' }, 400);
  const mediaUrl =
    kind === 'video' && typeof body.mediaUrl === 'string' && /^\/api\/media\/v\/[0-9a-f-]{36}$/.test(body.mediaUrl)
      ? body.mediaUrl
      : null;
  if (kind === 'video' && !mediaUrl) return c.json({ error: 'Missing video file.' }, 400);
  const posterUrl =
    typeof body.posterUrl === 'string' && /^\/api\/media\/i\/[0-9a-f-]{36}$/.test(body.posterUrl) ? body.posterUrl : null;

  const reason = await canMessage(uid, other, token);
  if (reason) return c.json({ error: reason }, 403);
  const [me, recipient] = await Promise.all([getProfileCard(uid, token), getProfileCard(other, token)]);
  if (!recipient) return c.json({ error: 'This account no longer exists.' }, 404);

  const id = convId(uid, other);
  const preview =
    kind === 'text' ? text.slice(0, 80) : kind === 'short' ? '📹 Shared a video' : kind === 'video' ? '🎬 Sent a video' : '❤️';
  const [a, b] = uid < other ? [uid, other] : [other, uid];
  const now = new Date();
  const myReadCol = uid === a ? { aReadAt: now } : { bReadAt: now };
  await db
    .insert(conversations)
    .values({ id, userA: a, userB: b, lastMessageAt: now, lastPreview: preview, lastSenderId: uid, ...myReadCol })
    .onConflictDoUpdate({
      target: conversations.id,
      set: { lastMessageAt: now, lastPreview: preview, lastSenderId: uid, ...myReadCol },
    });
  const [row] = await db
    .insert(messages)
    .values({ conversationId: id, senderId: uid, kind, body: text, shortId, mediaUrl, posterUrl, createdAt: now })
    .returning();
  background(
    sendPush(other, 'messages', {
      title: me?.displayName ?? 'New message',
      body: preview,
      url: `/messages/${uid}`,
      tag: `dm-${id}`,
    }),
  );
  return c.json({ message: serializeMessage(row) });
});

dmRoutes.post('/messages/:id/like', async (c) => {
  const uid = c.get('uid');
  const msgId = Number(c.req.param('id'));
  const [row] = await db.select().from(messages).where(eq(messages.id, msgId));
  if (!row) return c.json({ error: 'Not found' }, 404);
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, row.conversationId));
  if (!conv || (conv.userA !== uid && conv.userB !== uid) || row.senderId === uid) {
    return c.json({ error: 'Not allowed' }, 403);
  }
  const liked = !row.liked;
  await db.update(messages).set({ liked }).where(eq(messages.id, msgId));
  return c.json({ liked });
});

dmRoutes.post('/:other/read', async (c) => {
  const uid = c.get('uid');
  const other = c.req.param('other');
  if (!ID_RE.test(other)) return c.json({ error: 'Bad id' }, 400);
  const id = convId(uid, other);
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, id));
  if (!conv) return c.json({ ok: true });
  await db
    .update(conversations)
    .set(conv.userA === uid ? { aReadAt: new Date() } : { bReadAt: new Date() })
    .where(eq(conversations.id, id));
  return c.json({ ok: true });
});
