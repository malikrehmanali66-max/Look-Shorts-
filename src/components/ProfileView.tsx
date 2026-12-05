import { signOut } from 'firebase/auth';
import { ArrowLeft, Check, Edit3, Heart, Loader2, LogOut, Play, Plus, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { auth } from '../firebase';
import { updateUserProfile } from '../services/firestoreService';
import { BLUEPRINT_LIMITS, ShortItem, UserProfile } from '../types';
import { Avatar } from './Avatar';

export function ProfileView({
  profile,
  email,
  shorts,
  likedIds,
  followedCount,
  onProfileUpdated,
  onSelectShort,
  visitor,
}: {
  profile: UserProfile;
  email: string | null;
  shorts: ShortItem[];
  likedIds: Set<string>;
  followedCount: number;
  onProfileUpdated: (updated: UserProfile) => void;
  onSelectShort: (shortId: string) => void;
  /** Set when showing another creator's profile instead of the signed-in user's own. */
  visitor?: {
    isFollowing: boolean;
    loading: boolean;
    onToggleFollow: () => void;
    onBack: () => void;
  };
}) {
  const isOwnProfile = !visitor;
  const [tab, setTab] = useState<'posts' | 'liked'>('posts');
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const myShorts = useMemo(
    () => shorts.filter((s) => s.authorId === profile.uid),
    [profile.uid, shorts],
  );

  const likedShorts = useMemo(
    () => shorts.filter((s) => likedIds.has(s.id)),
    [likedIds, shorts],
  );

  const totalLikesReceived = useMemo(
    () => myShorts.reduce((sum, s) => sum + s.likesCount, 0),
    [myShorts],
  );

  const displayedList = tab === 'posts' || !isOwnProfile ? myShorts : likedShorts;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await updateUserProfile(profile.uid, { displayName, handle, bio });
      onProfileUpdated({
        ...profile,
        displayName: displayName.trim().slice(0, BLUEPRINT_LIMITS.MAX_DISPLAY_NAME),
        handle: handle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_.]/g, '')
          .slice(0, BLUEPRINT_LIMITS.MAX_HANDLE),
        bio: bio.trim().slice(0, BLUEPRINT_LIMITS.MAX_BIO),
      });
      setEditing(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 pt-6 pb-24 md:pb-10">
      <div className="max-w-4xl mx-auto space-y-8">
        {visitor && (
          <button
            type="button"
            onClick={visitor.onBack}
            aria-label="Go back"
            className="min-w-[40px] min-h-[40px] -mb-4 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}

        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-6 border-b border-white/10">
          <div className="flex items-center gap-5">
            <Avatar name={profile.displayName} src={profile.avatarUrl} size="xl" />
            <div className="space-y-1.5 min-w-0">
              <h1 className="text-2xl font-display font-bold text-white truncate">
                {profile.displayName}
              </h1>
              <p className="text-sm text-zinc-400">
                @{profile.handle}
                {isOwnProfile && email ? ` · ${email}` : ''}
              </p>
              {visitor?.loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-500" />
              ) : (
                profile.bio && <p className="text-sm text-zinc-300 max-w-md">{profile.bio}</p>
              )}
            </div>
          </div>

          {visitor ? (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={visitor.onToggleFollow}
                className={`min-h-[44px] px-5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  visitor.isFollowing
                    ? 'bg-[#111216] border border-white/10 text-zinc-200 hover:bg-[#191A22]'
                    : 'bg-[#FE2C55] text-white hover:bg-[#ff3d63]'
                }`}
              >
                {visitor.isFollowing ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{visitor.isFollowing ? 'Following' : 'Follow'}</span>
              </button>
            </div>
          ) : (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDisplayName(profile.displayName);
                setHandle(profile.handle);
                setBio(profile.bio);
                setEditing(true);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-[#111216] border border-white/10 text-xs font-semibold text-white flex items-center gap-2 hover:bg-[#191A22] transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Profile</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="min-h-[44px] px-4 rounded-xl bg-[#111216] border border-white/10 text-xs font-semibold text-zinc-300 flex items-center gap-2 hover:text-white hover:bg-[#191A22] transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
          )}
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-3 gap-4 max-w-md">
          <div>
            <p className="text-xl font-bold text-white font-mono-nums">
              {isOwnProfile ? Math.max(profile.followingCount, followedCount) : profile.followingCount}
            </p>
            <p className="text-xs text-zinc-400">Following</p>
          </div>
          <div>
            <p className="text-xl font-bold text-white font-mono-nums">{profile.followersCount}</p>
            <p className="text-xs text-zinc-400">Followers</p>
          </div>
          <div>
            <p className="text-xl font-bold text-white font-mono-nums">{totalLikesReceived}</p>
            <p className="text-xs text-zinc-400">Likes</p>
          </div>
        </div>

        {/* Edit Profile Form */}
        {isOwnProfile && editing && (
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl bg-[#111216] border border-white/10 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Edit Creator Profile</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Cancel profile edit"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="edit-name" className="block text-xs font-medium text-zinc-300">
                  Display Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.MAX_DISPLAY_NAME}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FE2C55]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="edit-handle" className="block text-xs font-medium text-zinc-300">
                  Handle
                </label>
                <input
                  id="edit-handle"
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.MAX_HANDLE}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FE2C55]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-bio" className="block text-xs font-medium text-zinc-300">
                Bio
              </label>
              <input
                id="edit-bio"
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.MAX_BIO}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FE2C55]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[40px] px-4 rounded-xl bg-white/5 text-xs font-semibold text-zinc-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-5 rounded-xl bg-[#FE2C55] text-xs font-semibold text-white hover:bg-[#ff3d63] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}

        {/* Shorts Tabs */}
        <div className="space-y-4">
          <div className="flex items-center gap-6 border-b border-white/10">
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === 'posts'
                  ? 'border-[#FE2C55] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isOwnProfile ? 'My Shorts' : 'Shorts'} ({myShorts.length})
            </button>
            {isOwnProfile && (
            <button
              type="button"
              onClick={() => setTab('liked')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === 'liked'
                  ? 'border-[#FE2C55] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Liked ({likedShorts.length})
            </button>
            )}
          </div>

          {displayedList.length === 0 ? (
            <div className="py-14 text-center rounded-2xl bg-[#111216] border border-white/10 space-y-1">
              <p className="text-sm font-semibold text-white">
                {tab === 'posts' || !isOwnProfile ? 'No published shorts yet' : 'No liked shorts yet'}
              </p>
              <p className="text-xs text-zinc-400">
                {!isOwnProfile
                  ? `@${profile.handle} hasn't posted any shorts yet.`
                  : tab === 'posts'
                    ? 'Tap Upload in the navigation bar to publish your first vertical clip.'
                    : 'Tap the heart button on any short in the feed to save it here.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {displayedList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectShort(item.id)}
                  className="group relative aspect-[9/16] rounded-xl overflow-hidden bg-[#111216] border border-white/10 text-left"
                >
                  {item.posterUrl ? (
                    <img
                      src={item.posterUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#181922]">
                      <Play className="w-7 h-7 text-zinc-400" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-xs text-white">
                    <span className="truncate font-medium">{item.title}</span>
                    <span className="inline-flex items-center gap-1 font-mono-nums shrink-0 text-zinc-300">
                      <Heart className="w-3 h-3" />
                      {item.likesCount}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
