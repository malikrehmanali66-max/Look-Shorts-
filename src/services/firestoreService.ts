import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BLUEPRINT_LIMITS,
  CommentItem,
  CommentSentiment,
  NotificationItem,
  ShortCategory,
  ShortItem,
  UserProfile,
} from '../types';

function sanitizeHandle(raw: string, uid: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, BLUEPRINT_LIMITS.MAX_HANDLE - 4);
  if (cleaned.length >= BLUEPRINT_LIMITS.MIN_HANDLE) {
    return cleaned;
  }
  return `creator_${uid.slice(0, 6).toLowerCase()}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        displayName: data.displayName,
        handle: data.handle,
        bio: data.bio ?? '',
        avatarUrl: data.avatarUrl ?? '',
        isPublicProfile: Boolean(data.isPublicProfile),
        followersCount: Number(data.followersCount ?? 0),
        followingCount: Number(data.followingCount ?? 0),
        likesCount: Number(data.likesCount ?? 0),
      };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Creator')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.MAX_DISPLAY_NAME);
    const handle = sanitizeHandle(
      user.email?.split('@')[0] || displayName,
      user.uid,
    );
    const avatarUrl = (user.photoURL || '').slice(0, BLUEPRINT_LIMITS.MAX_URL);

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: user.uid,
      displayName,
      handle,
      bio: 'Filming vertical stories on Look Shorts.',
      avatarUrl,
      isPublicProfile: true,
      followersCount: 0,
      followingCount: 0,
      likesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    batch.set(privateRef, {
      uid: user.uid,
      email: (user.email || `${user.uid}@lookshorts.app`).slice(0, 254),
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      uid: user.uid,
      displayName,
      handle,
      bio: 'Filming vertical stories on Look Shorts.',
      avatarUrl,
      isPublicProfile: true,
      followersCount: 0,
      followingCount: 0,
      likesCount: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: data.uid ?? uid,
      displayName: data.displayName ?? 'Creator',
      handle: data.handle ?? '',
      bio: data.bio ?? '',
      avatarUrl: data.avatarUrl ?? '',
      isPublicProfile: Boolean(data.isPublicProfile),
      followersCount: Number(data.followersCount ?? 0),
      followingCount: Number(data.followingCount ?? 0),
      likesCount: Number(data.likesCount ?? 0),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: { displayName: string; handle: string; bio: string },
): Promise<void> {
  const cleanName = updates.displayName.trim().slice(0, BLUEPRINT_LIMITS.MAX_DISPLAY_NAME);
  const cleanHandle = updates.handle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, BLUEPRINT_LIMITS.MAX_HANDLE);
  const cleanBio = updates.bio.trim().slice(0, BLUEPRINT_LIMITS.MAX_BIO);

  if (cleanName.length < 1) {
    throw new Error('Display name is required.');
  }
  if (cleanHandle.length < BLUEPRINT_LIMITS.MIN_HANDLE) {
    throw new Error('Handle must be at least 2 characters (letters, numbers, _, .).');
  }

  const userRef = doc(db, 'users', uid);
  try {
    await updateDoc(userRef, {
      displayName: cleanName,
      handle: cleanHandle,
      bio: cleanBio,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export function subscribePublishedShorts(
  uid: string,
  onData: (shorts: ShortItem[]) => void,
): Unsubscribe {
  const path = 'shorts';
  const q = query(
    collection(db, path),
    where('safetyPass', '==', true),
    limit(100),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ShortItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          source: 'firestore',
          authorId: data.authorId,
          authorName: data.authorName,
          authorHandle: data.authorHandle,
          authorAvatar: data.authorAvatar ?? '',
          title: data.title,
          caption: data.caption,
          audioTitle: data.audioTitle,
          category: data.category as ShortCategory,
          posterUrl: data.posterUrl ?? '',
          videoUrl: data.videoUrl ?? '',
          durationSec: Number(data.durationSec ?? 15),
          likesCount: Number(data.likesCount ?? 0),
          commentsCount: Number(data.commentsCount ?? 0),
          sharesCount: Number(data.sharesCount ?? 0),
          safetyPass: Boolean(data.safetyPass),
          hookScore: Number(data.hookScore ?? 0),
          decisionConfidence: Number(data.decisionConfidence ?? 0),
          createdAtMs: toMillis(data.createdAt),
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      if (uid) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
  );
}

export async function publishShortToFirestore(
  profile: UserProfile,
  payload: {
    title: string;
    caption: string;
    audioTitle: string;
    category: ShortCategory;
    posterUrl: string;
    videoUrl: string;
    durationSec: number;
    safetyPass: boolean;
    hookScore: number;
    decisionConfidence: number;
  },
): Promise<string> {
  const shortRef = doc(collection(db, 'shorts'));
  const cleanPoster = payload.posterUrl.startsWith('blob:')
    ? ''
    : payload.posterUrl.slice(0, BLUEPRINT_LIMITS.MAX_URL);
  const cleanVideo = payload.videoUrl.startsWith('blob:')
    ? ''
    : payload.videoUrl.slice(0, BLUEPRINT_LIMITS.MAX_URL);

  try {
    const batch = writeBatch(db);
    batch.set(shortRef, {
      authorId: profile.uid,
      authorName: profile.displayName.slice(0, BLUEPRINT_LIMITS.MAX_DISPLAY_NAME),
      authorHandle: profile.handle.slice(0, BLUEPRINT_LIMITS.MAX_HANDLE),
      authorAvatar: profile.avatarUrl.slice(0, BLUEPRINT_LIMITS.MAX_URL),
      title: payload.title.trim().slice(0, BLUEPRINT_LIMITS.MAX_TITLE),
      caption: payload.caption.trim().slice(0, BLUEPRINT_LIMITS.MAX_CAPTION),
      audioTitle: payload.audioTitle.trim().slice(0, BLUEPRINT_LIMITS.MAX_AUDIO_TITLE),
      category: payload.category,
      posterUrl: cleanPoster,
      videoUrl: cleanVideo,
      durationSec: Math.max(1, Math.min(180, Math.round(payload.durationSec))),
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      safetyPass: payload.safetyPass,
      hookScore: Number(Math.max(0, Math.min(3, payload.hookScore)).toFixed(2)),
      decisionConfidence: Number(Math.max(0, Math.min(1, payload.decisionConfidence)).toFixed(4)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return shortRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shorts/${shortRef.id}`);
  }
}

export async function loadUserInteractions(uid: string): Promise<{
  likedIds: Set<string>;
  followedIds: Set<string>;
  starterComments: Record<string, CommentItem[]>;
}> {
  const likedIds = new Set<string>();
  const followedIds = new Set<string>();
  const starterComments: Record<string, CommentItem[]> = {};

  try {
    const interactionsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'interactions'),
        where('userId', '==', uid),
        limit(100),
      ),
    );
    interactionsSnap.forEach((d) => {
      const data = d.data();
      if (data.kind === 'like') likedIds.add(data.targetId);
      if (data.kind === 'follow') followedIds.add(data.targetId);
      if (data.kind === 'comment' && data.text) {
        const list = starterComments[data.targetId] ?? [];
        list.push({
          id: d.id,
          shortId: data.targetId,
          authorId: uid,
          authorName: 'You',
          authorAvatar: '',
          text: data.text,
          sentiment: (data.sentiment as CommentSentiment) ?? 'other',
          createdAtMs: toMillis(data.createdAt),
        });
        starterComments[data.targetId] = list;
      }
    });

    const followsSnap = await getDocs(
      query(collection(db, 'follows'), where('followerId', '==', uid), limit(100)),
    );
    followsSnap.forEach((d) => {
      const data = d.data();
      if (data.followingId) followedIds.add(data.followingId);
    });

    return { likedIds, followedIds, starterComments };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/interactions`);
  }
}

export async function checkFirestoreShortLiked(
  uid: string,
  shortId: string,
): Promise<boolean> {
  const likeRef = doc(db, 'shorts', shortId, 'likes', uid);
  try {
    const snap = await getDoc(likeRef);
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `shorts/${shortId}/likes/${uid}`);
  }
}

export async function toggleLikeShort(
  profile: UserProfile,
  short: ShortItem,
  currentlyLiked: boolean,
): Promise<void> {
  if (short.source === 'starter') {
    const interId = `like_${short.id}`;
    const interRef = doc(db, 'users', profile.uid, 'interactions', interId);
    try {
      if (currentlyLiked) {
        await deleteDoc(interRef);
      } else {
        const batch = writeBatch(db);
        batch.set(interRef, {
          userId: profile.uid,
          targetId: short.id,
          kind: 'like',
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${profile.uid}/interactions/${interId}`);
    }
    return;
  }

  const shortRef = doc(db, 'shorts', short.id);
  const likeRef = doc(db, 'shorts', short.id, 'likes', profile.uid);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(shortRef, {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(likeRef, {
        userId: profile.uid,
        shortId: short.id,
        createdAt: serverTimestamp(),
      });
      batch.update(shortRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      if (short.authorId !== profile.uid) {
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          recipientId: short.authorId,
          actorId: profile.uid,
          actorName: profile.displayName,
          actorAvatar: profile.avatarUrl,
          type: 'like',
          shortId: short.id,
          shortTitle: short.title.slice(0, BLUEPRINT_LIMITS.MAX_TITLE),
          message: `${profile.displayName} liked your short "${short.title.slice(0, 60)}"`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shorts/${short.id}/likes/${profile.uid}`);
  }
}

export async function toggleFollowCreator(
  profile: UserProfile,
  targetCreatorId: string,
  targetIsStarter: boolean,
  currentlyFollowing: boolean,
): Promise<void> {
  if (targetCreatorId === profile.uid) return;

  if (targetIsStarter) {
    const interId = `follow_${targetCreatorId}`;
    const interRef = doc(db, 'users', profile.uid, 'interactions', interId);
    try {
      if (currentlyFollowing) {
        await deleteDoc(interRef);
      } else {
        const batch = writeBatch(db);
        batch.set(interRef, {
          userId: profile.uid,
          targetId: targetCreatorId,
          kind: 'follow',
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${profile.uid}/interactions/${interId}`);
    }
    return;
  }

  const followId = `${profile.uid}_${targetCreatorId}`;
  const followRef = doc(db, 'follows', followId);
  const myUserRef = doc(db, 'users', profile.uid);
  const targetUserRef = doc(db, 'users', targetCreatorId);

  try {
    const [mySnap, targetSnap] = await Promise.all([getDoc(myUserRef), getDoc(targetUserRef)]);
    const batch = writeBatch(db);

    if (currentlyFollowing) {
      batch.delete(followRef);
      if (mySnap.exists() && Number(mySnap.data().followingCount ?? 0) > 0) {
        batch.update(myUserRef, {
          followingCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
      if (targetSnap.exists() && Number(targetSnap.data().followersCount ?? 0) > 0) {
        batch.update(targetUserRef, {
          followersCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(followRef, {
        followerId: profile.uid,
        followingId: targetCreatorId,
        createdAt: serverTimestamp(),
      });
      if (mySnap.exists()) {
        batch.update(myUserRef, {
          followingCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      if (targetSnap.exists()) {
        batch.update(targetUserRef, {
          followersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: targetCreatorId,
        actorId: profile.uid,
        actorName: profile.displayName,
        actorAvatar: profile.avatarUrl,
        type: 'follow',
        shortId: '',
        shortTitle: '',
        message: `${profile.displayName} started following you`,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `follows/${followId}`);
  }
}

export async function fetchCommentsForFirestoreShort(shortId: string): Promise<CommentItem[]> {
  const path = `shorts/${shortId}/comments`;
  try {
    const q = query(
      collection(db, path),
      where('shortId', '==', shortId),
      limit(100),
    );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        shortId: data.shortId,
        authorId: data.authorId,
        authorName: data.authorName,
        authorAvatar: data.authorAvatar ?? '',
        text: data.text,
        sentiment: (data.sentiment as CommentSentiment) ?? 'other',
        createdAtMs: toMillis(data.createdAt),
      };
    });
    return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCommentToShort(
  profile: UserProfile,
  short: ShortItem,
  text: string,
  sentiment: CommentSentiment,
): Promise<CommentItem> {
  const cleanText = text.trim().slice(0, BLUEPRINT_LIMITS.MAX_COMMENT);

  if (short.source === 'starter') {
    const interRef = doc(collection(db, 'users', profile.uid, 'interactions'));
    try {
      await writeBatch(db)
        .set(interRef, {
          userId: profile.uid,
          targetId: short.id,
          kind: 'comment',
          text: cleanText,
          sentiment,
          createdAt: serverTimestamp(),
        })
        .commit();
      return {
        id: interRef.id,
        shortId: short.id,
        authorId: profile.uid,
        authorName: profile.displayName,
        authorAvatar: profile.avatarUrl,
        text: cleanText,
        sentiment,
        createdAtMs: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${profile.uid}/interactions`);
    }
  }

  const commentRef = doc(collection(db, 'shorts', short.id, 'comments'));
  const shortRef = doc(db, 'shorts', short.id);
  try {
    const batch = writeBatch(db);
    batch.set(commentRef, {
      shortId: short.id,
      authorId: profile.uid,
      authorName: profile.displayName.slice(0, BLUEPRINT_LIMITS.MAX_DISPLAY_NAME),
      authorAvatar: profile.avatarUrl.slice(0, BLUEPRINT_LIMITS.MAX_URL),
      text: cleanText,
      sentiment,
      createdAt: serverTimestamp(),
    });
    batch.update(shortRef, {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (short.authorId !== profile.uid) {
      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        recipientId: short.authorId,
        actorId: profile.uid,
        actorName: profile.displayName,
        actorAvatar: profile.avatarUrl,
        type: 'comment',
        shortId: short.id,
        shortTitle: short.title.slice(0, BLUEPRINT_LIMITS.MAX_TITLE),
        message: `${profile.displayName} commented: "${cleanText.slice(0, 70)}"`,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return {
      id: commentRef.id,
      shortId: short.id,
      authorId: profile.uid,
      authorName: profile.displayName,
      authorAvatar: profile.avatarUrl,
      text: cleanText,
      sentiment,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shorts/${short.id}/comments`);
  }
}

export async function recordShareShort(short: ShortItem): Promise<void> {
  if (short.source === 'starter') return;
  const shortRef = doc(db, 'shorts', short.id);
  try {
    await updateDoc(shortRef, {
      sharesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shorts/${short.id}`);
  }
}

export function subscribeNotifications(
  uid: string,
  onData: (items: NotificationItem[]) => void,
): Unsubscribe {
  const path = 'notifications';
  const q = query(
    collection(db, path),
    where('recipientId', '==', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: NotificationItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          recipientId: data.recipientId,
          actorId: data.actorId,
          actorName: data.actorName,
          actorAvatar: data.actorAvatar ?? '',
          type: data.type,
          shortId: data.shortId ?? '',
          shortTitle: data.shortTitle ?? '',
          message: data.message,
          read: Boolean(data.read),
          createdAtMs: toMillis(data.createdAt),
        };
      });
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list.slice(0, 40));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const notifRef = doc(db, 'notifications', notifId);
  try {
    await updateDoc(notifRef, { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}
