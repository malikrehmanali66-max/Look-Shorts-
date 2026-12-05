import { onAuthStateChanged, User } from 'firebase/auth';
import {
  ChevronDown,
  ChevronUp,
  Home,
  Loader2,
  MessageSquare,
  PlusSquare,
  Search,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CommentsDrawer } from './components/CommentsDrawer';
import { DecisionPanel } from './components/DecisionPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InboxView } from './components/InboxView';
import { LookShortsLogo } from './components/LookShortsLogo';
import { ProfileView } from './components/ProfileView';
import { SearchView } from './components/SearchView';
import { ShareSheet } from './components/ShareSheet';
import { ShortPlayerCard } from './components/ShortPlayerCard';
import { UploadView } from './components/UploadView';
import { STARTER_SHORTS } from './data/starterShorts';
import { auth } from './firebase';
import {
  checkFirestoreShortLiked,
  ensureUserProfile,
  fetchUserProfile,
  loadUserInteractions,
  recordShareShort,
  subscribeNotifications,
  subscribePublishedShorts,
  toggleFollowCreator,
  toggleLikeShort,
} from './services/firestoreService';
import {
  CommentItem,
  NavTab,
  NotificationItem,
  ProfileTarget,
  ShortItem,
  UserProfile,
} from './types';

function LookShortsApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [feedMode, setFeedMode] = useState<'foryou' | 'following'>('foryou');
  const [muted, setMuted] = useState(true);

  const [firestoreShorts, setFirestoreShorts] = useState<ShortItem[]>([]);
  const [localVideoMap, setLocalVideoMap] = useState<Record<string, string>>({});
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [starterInteractions, setStarterInteractions] = useState<{
    likeDelta: Record<string, number>;
    commentDelta: Record<string, number>;
    shareDelta: Record<string, number>;
    commentsByShort: Record<string, CommentItem[]>;
  }>({
    likeDelta: {},
    commentDelta: {},
    shareDelta: {},
    commentsByShort: {},
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeShortIndex, setActiveShortIndex] = useState(0);
  const [commentsShortId, setCommentsShortId] = useState<string | null>(null);
  const [decisionShortId, setDecisionShortId] = useState<string | null>(null);
  const [shareShortId, setShareShortId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Another creator's profile currently being viewed (null = normal tab content)
  const [viewedCreator, setViewedCreator] = useState<ProfileTarget | null>(null);
  const [creatorProfile, setCreatorProfile] = useState<UserProfile | null>(null);
  const [creatorLoading, setCreatorLoading] = useState(false);

  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const checkedLikeIdsRef = useRef<Set<string>>(new Set());
  const viewedCreatorUidRef = useRef<string | null>(null);
  const pendingDeepLinkRef = useRef<string | null>(
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('short') : null,
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2600);
  };

  // Auth listener & profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      ensureUserProfile(user)
        .then((prof) => {
          setProfile(prof);
          return loadUserInteractions(user.uid);
        })
        .then((inter) => {
          setLikedIds(inter.likedIds);
          setFollowedIds(inter.followedIds);
          setStarterInteractions((prev) => ({
            ...prev,
            commentsByShort: inter.starterComments,
          }));
        })
        .catch((err) => {
          console.error(err);
        })
        .finally(() => {
          setAuthReady(true);
        });
    });
    return unsub;
  }, []);

  // Firestore real-time subscriptions gated on authReady & user
  const uid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubShorts = subscribePublishedShorts(uid, setFirestoreShorts);
    const unsubNotifs = subscribeNotifications(uid, setNotifications);
    return () => {
      unsubShorts();
      unsubNotifs();
    };
  }, [authReady, uid]);

  // Check liked status for Firestore shorts the first time each one loads.
  // Re-checking on every snapshot would race with in-flight like writes and
  // flip the heart back off.
  useEffect(() => {
    checkedLikeIdsRef.current = new Set();
  }, [uid]);

  useEffect(() => {
    if (!uid || firestoreShorts.length === 0) return;
    const unchecked = firestoreShorts.filter((s) => !checkedLikeIdsRef.current.has(s.id));
    if (unchecked.length === 0) return;
    unchecked.forEach((s) => checkedLikeIdsRef.current.add(s.id));
    let cancelled = false;
    Promise.all(
      unchecked.map(async (s) => ({
        id: s.id,
        liked: await checkFirestoreShortLiked(uid, s.id),
      })),
    )
      .then((results) => {
        if (cancelled) return;
        setLikedIds((prev) => {
          const next = new Set(prev);
          results.forEach(({ id, liked }) => {
            if (liked) next.add(id);
            else next.delete(id);
          });
          return next;
        });
      })
      .catch(() => {
        unchecked.forEach((s) => checkedLikeIdsRef.current.delete(s.id));
      });
    return () => {
      cancelled = true;
    };
  }, [firestoreShorts, uid]);

  // Combined shorts list
  const allShorts = useMemo<ShortItem[]>(() => {
    const enhancedFirestore = firestoreShorts.map((s) => ({
      ...s,
      videoUrl: localVideoMap[s.id] || s.videoUrl,
    }));
    const enhancedStarter = STARTER_SHORTS.map((s) => ({
      ...s,
      likesCount: s.likesCount + (likedIds.has(s.id) ? 1 : 0),
      commentsCount: Math.max(
        0,
        s.commentsCount +
          (starterInteractions.commentsByShort[s.id]?.length || 0) +
          (starterInteractions.commentDelta[s.id] || 0),
      ),
      sharesCount: Math.max(0, s.sharesCount + (starterInteractions.shareDelta[s.id] || 0)),
    }));
    return [...enhancedFirestore, ...enhancedStarter];
  }, [firestoreShorts, likedIds, localVideoMap, starterInteractions]);

  const feedShorts = useMemo(() => {
    if (feedMode === 'following') {
      const filtered = allShorts.filter((s) => followedIds.has(s.authorId));
      return filtered.length > 0 ? filtered : allShorts;
    }
    return allShorts;
  }, [allShorts, feedMode, followedIds]);

  const currentShort = feedShorts[activeShortIndex] ?? feedShorts[0] ?? null;
  const commentsShort = useMemo(
    () => allShorts.find((s) => s.id === commentsShortId) ?? null,
    [allShorts, commentsShortId],
  );
  const decisionShort = useMemo(
    () => allShorts.find((s) => s.id === decisionShortId) ?? null,
    [allShorts, decisionShortId],
  );
  const shareShort = useMemo(
    () => allShorts.find((s) => s.id === shareShortId) ?? null,
    [allShorts, shareShortId],
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const jumpToShort = (shortId: string) => {
    setViewedCreator(null);
    setFeedMode('foryou');
    setActiveTab('home');
    const idx = allShorts.findIndex((s) => s.id === shortId);
    if (idx >= 0) {
      setActiveShortIndex(idx);
      window.setTimeout(() => {
        const container = feedScrollRef.current;
        if (container) {
          container.scrollTo({ top: idx * container.clientHeight, behavior: 'smooth' });
        }
      }, 60);
    }
  };

  // Open a short shared via link (/?short=<id>) once it is available
  useEffect(() => {
    const target = pendingDeepLinkRef.current;
    if (!target || !profile) return;
    if (!allShorts.some((s) => s.id === target)) return;
    pendingDeepLinkRef.current = null;
    jumpToShort(target);
    window.history.replaceState(null, '', window.location.pathname);
  });

  const openProfile = (target: ProfileTarget) => {
    setCommentsShortId(null);
    setDecisionShortId(null);
    if (profile && target.uid === profile.uid) {
      setViewedCreator(null);
      setActiveTab('profile');
      return;
    }
    viewedCreatorUidRef.current = target.uid;
    setViewedCreator(target);
    setCreatorProfile(null);
    if (target.isStarter) {
      setCreatorLoading(false);
      return;
    }
    setCreatorLoading(true);
    fetchUserProfile(target.uid)
      .then((prof) => {
        if (viewedCreatorUidRef.current === target.uid) setCreatorProfile(prof);
      })
      .catch((err) => console.error(err))
      .finally(() => setCreatorLoading(false));
  };

  const scrollStep = (dir: -1 | 1) => {
    const container = feedScrollRef.current;
    if (!container) return;
    const nextIdx = Math.max(0, Math.min(feedShorts.length - 1, activeShortIndex + dir));
    setActiveShortIndex(nextIdx);
    container.scrollTo({ top: nextIdx * container.clientHeight, behavior: 'smooth' });
  };

  // Keyboard arrow navigation on Home Feed
  useEffect(() => {
    if (activeTab !== 'home' || viewedCreator || commentsShortId || decisionShortId || shareShortId)
      return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollStep(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollStep(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleToggleLike = async (short: ShortItem) => {
    if (!profile) return;
    const currentlyLiked = likedIds.has(short.id);
    const setLiked = (liked: boolean) =>
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (liked) next.add(short.id);
        else next.delete(short.id);
        return next;
      });
    setLiked(!currentlyLiked);
    try {
      await toggleLikeShort(profile, short, currentlyLiked);
    } catch (err) {
      console.error(err);
      setLiked(currentlyLiked);
      showToast('Could not save your like. Please try again.');
    }
  };

  const handleToggleFollow = async (target: { uid: string; handle: string; isStarter: boolean }) => {
    if (!profile || target.uid === profile.uid) return;
    const currentlyFollowing = followedIds.has(target.uid);
    const applyFollow = (following: boolean) => {
      setFollowedIds((prev) => {
        const next = new Set(prev);
        if (following) next.add(target.uid);
        else next.delete(target.uid);
        return next;
      });
      setCreatorProfile((prev) =>
        prev && prev.uid === target.uid
          ? {
              ...prev,
              followersCount: Math.max(0, prev.followersCount + (following ? 1 : -1)),
            }
          : prev,
      );
    };
    applyFollow(!currentlyFollowing);
    const label = target.handle ? `@${target.handle}` : 'creator';
    showToast(currentlyFollowing ? `Unfollowed ${label}` : `Following ${label}`);
    try {
      await toggleFollowCreator(profile, target.uid, target.isStarter, currentlyFollowing);
    } catch (err) {
      console.error(err);
      applyFollow(currentlyFollowing);
      showToast('Could not save follow. Please try again.');
    }
  };

  const followTargetFromShort = (short: ShortItem) => ({
    uid: short.authorId,
    handle: short.authorHandle,
    isStarter: short.source === 'starter',
  });

  const profileTargetFromShort = (short: ShortItem): ProfileTarget => ({
    uid: short.authorId,
    name: short.authorName,
    handle: short.authorHandle,
    avatar: short.authorAvatar,
    isStarter: short.source === 'starter',
  });

  const buildShareUrl = (short: ShortItem) =>
    `${window.location.origin}/?short=${encodeURIComponent(short.id)}`;

  const recordShare = (short: ShortItem) => {
    if (short.source === 'starter') {
      setStarterInteractions((prev) => ({
        ...prev,
        shareDelta: {
          ...prev.shareDelta,
          [short.id]: (prev.shareDelta[short.id] || 0) + 1,
        },
      }));
    } else {
      void recordShareShort(short).catch(() => {});
    }
  };

  const handleShare = async (short: ShortItem) => {
    const shareUrl = buildShareUrl(short);
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const shareData = {
      title: short.title,
      text: `${short.title} — watch @${short.authorHandle} on Look Shorts`,
      url: shareUrl,
    };

    // On phones, open the device's native share sheet (WhatsApp, Facebook, Copy Link, ...)
    if (
      isTouchDevice &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare(shareData))
    ) {
      try {
        await navigator.share(shareData);
        recordShare(short);
        return;
      } catch (err) {
        // User dismissed the sheet: nothing else to do
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // Desktop or unsupported browsers: show the in-app share sheet
    setShareShortId(short.id);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070709] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#FE2C55]" />
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <AuthScreen />;
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'upload', label: 'Upload', icon: PlusSquare },
    { id: 'inbox', label: 'Inbox', icon: MessageSquare, badge: unreadNotificationsCount },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="h-[100dvh] w-full bg-[#070709] text-zinc-100 flex overflow-hidden">
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col justify-between border-r border-white/10 bg-[#0B0C10] p-4">
        <div className="space-y-6">
          <div className="px-2 pt-1">
            <LookShortsLogo size="md" />
          </div>

          <nav aria-label="Primary navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setViewedCreator(null);
                    setActiveTab(item.id);
                  }}
                  className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center justify-between text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#171820] text-[#FE2C55]'
                      : 'text-zinc-300 hover:bg-[#13141B] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="text-xs font-mono-nums text-[#FE2C55]">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Creator Card */}
        <button
          type="button"
          onClick={() => {
            setViewedCreator(null);
            setActiveTab('profile');
          }}
          className="w-full p-2.5 rounded-xl bg-[#12131A] border border-white/10 flex items-center gap-3 text-left hover:bg-[#181922] transition-colors"
        >
          <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{profile.displayName}</p>
            <p className="text-[11px] text-zinc-400 truncate">@{profile.handle}</p>
          </div>
        </button>
      </aside>

      {/* Main Content Stage */}
      <main className="flex-1 h-full relative flex overflow-hidden">
        {viewedCreator && (
          <div className="flex-1 h-full overflow-hidden">
            <ProfileView
              key={viewedCreator.uid}
              profile={
                creatorProfile ?? {
                  uid: viewedCreator.uid,
                  displayName: viewedCreator.name || 'Creator',
                  handle:
                    viewedCreator.handle ||
                    allShorts.find((s) => s.authorId === viewedCreator.uid)?.authorHandle ||
                    'creator',
                  bio: '',
                  avatarUrl: viewedCreator.avatar,
                  isPublicProfile: true,
                  followersCount: viewedCreator.isStarter && followedIds.has(viewedCreator.uid) ? 1 : 0,
                  followingCount: 0,
                  likesCount: 0,
                }
              }
              email={null}
              shorts={allShorts}
              likedIds={likedIds}
              followedCount={0}
              onProfileUpdated={() => {}}
              onSelectShort={jumpToShort}
              visitor={{
                isFollowing: followedIds.has(viewedCreator.uid),
                loading: creatorLoading,
                onToggleFollow: () =>
                  void handleToggleFollow({
                    uid: viewedCreator.uid,
                    handle: creatorProfile?.handle || viewedCreator.handle,
                    isStarter: viewedCreator.isStarter,
                  }),
                onBack: () => {
                  setViewedCreator(null);
                  // Feed remounts on return: restore the short the user was watching
                  window.setTimeout(() => {
                    const container = feedScrollRef.current;
                    if (container) container.scrollTo({ top: activeShortIndex * container.clientHeight });
                  }, 0);
                },
              }}
            />
          </div>
        )}

        {!viewedCreator && activeTab === 'home' && (
          <div className="flex-1 h-full flex items-center justify-center relative bg-[#070709]">
            {/* Top Feed Mode Switcher */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-xl bg-black/55 backdrop-blur-md border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setFeedMode('following');
                  setActiveShortIndex(0);
                }}
                className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  feedMode === 'following'
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                Following
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedMode('foryou');
                  setActiveShortIndex(0);
                }}
                className={`min-h-[34px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  feedMode === 'foryou'
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                For You
              </button>
            </div>

            {/* Vertical Snap-Scroll Feed Container */}
            <div
              ref={feedScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.clientHeight > 0) {
                  const idx = Math.round(el.scrollTop / el.clientHeight);
                  if (idx !== activeShortIndex && idx >= 0 && idx < feedShorts.length) {
                    setActiveShortIndex(idx);
                  }
                }
              }}
              className="w-full h-full md:h-[calc(100dvh-2rem)] md:max-w-[430px] md:rounded-2xl md:border md:border-white/10 overflow-y-scroll snap-y snap-mandatory no-scrollbar"
            >
              {feedShorts.map((short, idx) => (
                <div key={short.id} className="w-full h-full snap-start snap-always">
                  <ShortPlayerCard
                    short={short}
                    isActive={idx === activeShortIndex}
                    isLiked={likedIds.has(short.id)}
                    isFollowing={followedIds.has(short.authorId)}
                    isOwnPost={short.authorId === profile.uid}
                    muted={muted}
                    onToggleMute={() => setMuted((m) => !m)}
                    onToggleLike={() => void handleToggleLike(short)}
                    onToggleFollow={() => void handleToggleFollow(followTargetFromShort(short))}
                    onOpenComments={() => setCommentsShortId(short.id)}
                    onShare={() => void handleShare(short)}
                    onOpenDecisionCheck={() => setDecisionShortId(short.id)}
                    onOpenProfile={() => openProfile(profileTargetFromShort(short))}
                  />
                </div>
              ))}
            </div>

            {/* Desktop Up/Down Step Controls */}
            <div className="hidden lg:flex flex-col gap-2 ml-4">
              <button
                type="button"
                onClick={() => scrollStep(-1)}
                disabled={activeShortIndex <= 0}
                aria-label="Previous short"
                className="w-11 h-11 rounded-full bg-[#111216] border border-white/10 flex items-center justify-center text-zinc-200 hover:bg-[#1B1C24] disabled:opacity-30 transition-colors"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollStep(1)}
                disabled={activeShortIndex >= feedShorts.length - 1}
                aria-label="Next short"
                className="w-11 h-11 rounded-full bg-[#111216] border border-white/10 flex items-center justify-center text-zinc-200 hover:bg-[#1B1C24] disabled:opacity-30 transition-colors"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {!viewedCreator && activeTab === 'search' && (
          <div className="flex-1 h-full overflow-hidden">
            <SearchView shorts={allShorts} onSelectShort={jumpToShort} onOpenProfile={openProfile} />
          </div>
        )}

        {!viewedCreator && activeTab === 'upload' && (
          <div className="flex-1 h-full overflow-hidden">
            <UploadView
              profile={profile}
              onPublished={(newId, localUrl) => {
                if (localUrl) {
                  setLocalVideoMap((prev) => ({ ...prev, [newId]: localUrl }));
                }
                setFeedMode('foryou');
                setActiveTab('home');
                setActiveShortIndex(0);
                showToast('Short published to Look Shorts');
              }}
            />
          </div>
        )}

        {!viewedCreator && activeTab === 'inbox' && (
          <div className="flex-1 h-full overflow-hidden">
            <InboxView
              notifications={notifications}
              onOpenShort={jumpToShort}
              onOpenProfile={openProfile}
            />
          </div>
        )}

        {!viewedCreator && activeTab === 'profile' && (
          <div className="flex-1 h-full overflow-hidden">
            <ProfileView
              key="own-profile"
              profile={profile}
              email={firebaseUser.email}
              shorts={allShorts}
              likedIds={likedIds}
              followedCount={followedIds.size}
              onProfileUpdated={setProfile}
              onSelectShort={jumpToShort}
            />
          </div>
        )}

        {/* Comments Side Panel / Mobile Sheet */}
        {commentsShort && (
          <CommentsDrawer
            short={commentsShort}
            profile={profile}
            starterComments={starterInteractions.commentsByShort[commentsShort.id] ?? []}
            onClose={() => setCommentsShortId(null)}
            onOpenProfile={openProfile}
            onCommentAdded={(shortId, newComment) => {
              if (commentsShort.source === 'starter') {
                setStarterInteractions((prev) => ({
                  ...prev,
                  commentsByShort: {
                    ...prev.commentsByShort,
                    [shortId]: [newComment, ...(prev.commentsByShort[shortId] ?? [])],
                  },
                }));
              }
            }}
          />
        )}
      </main>

      {/* Gemini Decision 1 Inspection Modal */}
      {decisionShort && (
        <DecisionPanel short={decisionShort} onClose={() => setDecisionShortId(null)} />
      )}

      {/* Share Sheet (desktop / browsers without native sharing) */}
      {shareShort && (
        <ShareSheet
          short={shareShort}
          shareUrl={buildShareUrl(shareShort)}
          onShared={(target) => {
            recordShare(shareShort);
            if (target === 'copy') showToast('Short link copied to clipboard');
          }}
          onClose={() => setShareShortId(null)}
        />
      )}

      {/* Mobile Bottom Navigation Bar (5 destinations, compact <= 15% height) */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B0C10]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const isUpload = item.id === 'upload';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                    setViewedCreator(null);
                    setActiveTab(item.id);
                  }}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 relative transition-colors ${
                active ? 'text-[#FE2C55]' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isUpload ? (
                <div className="w-10 h-7 rounded-lg bg-[#FE2C55] text-white flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
              ) : (
                <Icon className="w-5 h-5" />
              )}
              <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1.5 right-4 text-[10px] font-mono-nums font-bold text-[#FE2C55]">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Subtle Toast Banner */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-14 md:top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-900/95 border border-white/15 text-xs font-medium text-white shadow-xl pointer-events-none"
        >
          {toastMsg}
        </div>
      )}

      {/* Keyboard Shortcut Focus Helper for active card */}
      {currentShort && <span className="sr-only">{currentShort.title}</span>}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LookShortsApp />
    </ErrorBoundary>
  );
}
