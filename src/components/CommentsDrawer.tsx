import { Loader2, Send, ShieldAlert, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { moderateCommentWithDecisions } from '../services/decisionsService';
import { addCommentToShort, fetchCommentsForFirestoreShort } from '../services/firestoreService';
import { BLUEPRINT_LIMITS, CommentItem, ProfileTarget, ShortItem, UserProfile } from '../types';
import { Avatar } from './Avatar';

const SENTIMENT_LABELS: Record<string, string> = {
  praise: 'Praise',
  question: 'Question',
  critique: 'Critique',
  other: 'Note',
};

function formatTimeAgo(ms: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function CommentsDrawer({
  short,
  profile,
  starterComments,
  onClose,
  onCommentAdded,
  onOpenProfile,
}: {
  short: ShortItem;
  profile: UserProfile;
  starterComments: CommentItem[];
  onClose: () => void;
  onCommentAdded: (shortId: string, comment: CommentItem) => void;
  onOpenProfile: (target: ProfileTarget) => void;
}) {
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setErrorMsg(null);

    if (short.source === 'starter') {
      setComments(starterComments);
      return;
    }

    setLoading(true);
    fetchCommentsForFirestoreShort(short.id)
      .then((list) => {
        if (active) setComments(list);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Failed to load comments.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [short.id, short.source, starterComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      // If the safety service itself is unreachable, still save the comment
      // rather than losing it; an explicit "not allowed" verdict still blocks.
      const mod = await moderateCommentWithDecisions(trimmed, short.title).catch((err) => {
        console.warn('Comment moderation unavailable, saving without it.', err);
        return null;
      });
      if (mod && !mod.allowed) {
        setErrorMsg(
          `Blocked by community safety check (${Math.round(mod.safetyProbability * 100)}% safe score). Please keep comments respectful.`,
        );
        setSubmitting(false);
        return;
      }

      const saved = await addCommentToShort(profile, short, trimmed, mod?.sentiment ?? 'other');
      setComments((prev) => [saved, ...prev]);
      onCommentAdded(short.id, saved);
      setText('');
    } catch (err) {
      console.error(err);
      setErrorMsg('Could not post your comment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 md:static md:inset-auto md:w-[380px] lg:w-[400px] md:h-full flex flex-col justify-end md:justify-start bg-black/60 md:bg-[#111216] backdrop-blur-sm md:backdrop-blur-none md:border-l md:border-white/10">
      <div className="w-full max-h-[78vh] md:max-h-full md:h-full rounded-t-3xl md:rounded-none bg-[#111216] border-t border-white/10 md:border-t-0 flex flex-col overflow-hidden">
        {/* Mobile Drag Handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h3 className="text-sm font-bold text-white">
              Comments <span className="text-zinc-400 font-mono-nums ml-1">{short.commentsCount}</span>
            </h3>
            <p className="text-xs text-zinc-500 truncate max-w-[260px]">{short.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Comment List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
            </div>
          ) : comments.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-zinc-300">No comments yet</p>
              <p className="text-xs text-zinc-500">Be the first to share a note on this short.</p>
            </div>
          ) : (
            comments.map((c) => {
              const openAuthor = () =>
                onOpenProfile({
                  uid: c.authorId,
                  name: c.authorId === profile.uid ? profile.displayName : c.authorName,
                  handle: c.authorId === profile.uid ? profile.handle : '',
                  avatar: c.authorAvatar,
                  isStarter: false,
                });
              return (
              <div key={c.id} className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={openAuthor}
                  aria-label={`Open ${c.authorName} profile`}
                  className="shrink-0 rounded-full"
                >
                  <Avatar name={c.authorName} src={c.authorAvatar} size="sm" />
                </button>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <button
                      type="button"
                      onClick={openAuthor}
                      className="font-semibold text-zinc-200 truncate hover:underline"
                    >
                      {c.authorName}
                    </button>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0">{SENTIMENT_LABELS[c.sentiment] || 'Note'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0">{formatTimeAgo(c.createdAtMs)}</span>
                  </div>
                  <p className="text-sm text-zinc-100 leading-relaxed break-words">{c.text}</p>
                </div>
              </div>
              );
            })
          )}
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="mx-4 mb-2 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-white/10 bg-[#0D0E12] flex items-center gap-2.5"
        >
          <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={BLUEPRINT_LIMITS.MAX_COMMENT}
            placeholder="Add a comment..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#16171E] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
          />
          <button
            type="submit"
            disabled={submitting || !text.trim()}
            aria-label="Send comment"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#FE2C55] text-white flex items-center justify-center hover:bg-[#ff3d63] disabled:opacity-40 transition-colors"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
