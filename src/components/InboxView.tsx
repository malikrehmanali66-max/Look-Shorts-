import { Bell, Heart, MessageCircle, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { markNotificationRead } from '../services/firestoreService';
import { NotificationItem, ProfileTarget } from '../types';
import { Avatar } from './Avatar';

function formatRelative(ms: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function InboxView({
  notifications,
  onOpenShort,
  onOpenProfile,
}: {
  notifications: NotificationItem[];
  onOpenShort: (shortId: string) => void;
  onOpenProfile: (target: ProfileTarget) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'like' | 'comment' | 'follow'>('all');

  const filtered = useMemo(
    () => notifications.filter((n) => filter === 'all' || n.type === filter),
    [filter, notifications],
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 pt-5 pb-24 md:pb-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-display font-bold text-white">Inbox</h1>
            <p className="text-sm text-zinc-400">
              Likes, comments, and new followers across your Look Shorts.
            </p>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="min-h-[40px] px-4 rounded-xl bg-[#111216] border border-white/10 text-xs font-semibold text-zinc-200 hover:bg-[#191A22] whitespace-nowrap"
            >
              Mark all read ({unreadCount})
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'All Activity' },
              { id: 'like', label: 'Likes' },
              { id: 'comment', label: 'Comments' },
              { id: 'follow', label: 'Followers' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-[#FE2C55] text-white'
                  : 'bg-[#111216] text-zinc-300 border border-white/10 hover:bg-[#191A22]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 text-center rounded-2xl bg-[#111216] border border-white/10 space-y-2 px-6">
            <Bell className="w-8 h-8 text-zinc-500 mx-auto" />
            <p className="text-base font-semibold text-white">No notifications yet</p>
            <p className="text-sm text-zinc-400 max-w-sm mx-auto">
              When viewers like your uploaded shorts, post a comment, or follow your profile,
              activity appears here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/10 rounded-2xl bg-[#111216] border border-white/10 overflow-hidden">
            {filtered.map((n) => {
              const openActor = () => {
                if (!n.read) void markNotificationRead(n.id);
                onOpenProfile({
                  uid: n.actorId,
                  name: n.actorName,
                  handle: '',
                  avatar: n.actorAvatar,
                  isStarter: false,
                });
              };
              return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.read) void markNotificationRead(n.id);
                  if (n.shortId) onOpenShort(n.shortId);
                  else openActor();
                }}
                className={`w-full px-5 py-4 flex items-center gap-4 text-left transition-colors hover:bg-[#171820] ${
                  !n.read ? 'bg-[#16151C]' : ''
                }`}
              >
                <div
                  className="relative"
                  role="button"
                  tabIndex={0}
                  aria-label={`Open ${n.actorName} profile`}
                  onClick={(e) => {
                    e.stopPropagation();
                    openActor();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      openActor();
                    }
                  }}
                >
                  <Avatar name={n.actorName} src={n.actorAvatar} size="md" />
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#070709] border border-white/15 flex items-center justify-center">
                    {n.type === 'like' ? (
                      <Heart className="w-3 h-3 text-[#FE2C55] fill-[#FE2C55]" />
                    ) : n.type === 'comment' ? (
                      <MessageCircle className="w-3 h-3 text-sky-400" />
                    ) : (
                      <UserPlus className="w-3 h-3 text-emerald-400" />
                    )}
                  </span>
                </div>

                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className="text-sm text-zinc-100 leading-snug">{n.message}</p>
                  <p className="text-xs text-zinc-500">{formatRelative(n.createdAtMs)}</p>
                </div>

                {!n.read && (
                  <span className="text-[11px] font-semibold text-[#FE2C55] shrink-0">New</span>
                )}
              </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
