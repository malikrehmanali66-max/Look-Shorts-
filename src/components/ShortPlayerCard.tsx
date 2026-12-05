import {
  Check,
  Heart,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Share2,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ShortItem } from '../types';
import { Avatar } from './Avatar';

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function ShortPlayerCard({
  short,
  isActive,
  isLiked,
  isFollowing,
  isOwnPost,
  muted,
  onToggleMute,
  onToggleLike,
  onToggleFollow,
  onOpenComments,
  onShare,
  onOpenDecisionCheck,
  onOpenProfile,
}: {
  short: ShortItem;
  isActive: boolean;
  isLiked: boolean;
  isFollowing: boolean;
  isOwnPost: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onToggleFollow: () => void;
  onOpenComments: () => void;
  onShare: () => void;
  onOpenDecisionCheck: () => void;
  onOpenProfile: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);

  const isPlaying = isActive && !paused;

  // Handle real <video> element playback when videoUrl exists
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = muted;
    if (isPlaying) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isPlaying, muted]);

  // Simulated timer progress for image-based curated reels
  useEffect(() => {
    if (short.videoUrl) return;
    if (!isActive) {
      setProgress(0);
      setPaused(false);
      return;
    }
    if (paused) return;

    const intervalMs = 100;
    const step = (intervalMs / (short.durationSec * 1000)) * 100;
    const timer = window.setInterval(() => {
      setProgress((prev) => (prev + step >= 100 ? 0 : prev + step));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActive, paused, short.durationSec, short.videoUrl]);

  // Subtle ambient Web Audio synth loop for curated reels when unmuted
  useEffect(() => {
    if (short.videoUrl || !isPlaying || muted) {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      return;
    }

    let cancelled = false;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = short.synthFreq || 196;
      gain.gain.value = 0.025;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      const lfo = window.setInterval(() => {
        if (cancelled || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        gain.gain.setTargetAtTime(0.035, now, 0.08);
        gain.gain.setTargetAtTime(0.012, now + 0.25, 0.15);
      }, 650);

      return () => {
        cancelled = true;
        window.clearInterval(lfo);
        try {
          osc.stop();
          void ctx.close().catch(() => {});
        } catch {
          // ignore
        }
        audioCtxRef.current = null;
      };
    } catch {
      // Web Audio blocked before user gesture
    }
  }, [isPlaying, muted, short.synthFreq, short.videoUrl]);

  const handleDoubleTap = () => {
    if (!isLiked) {
      onToggleLike();
    }
    setHeartBurst(true);
    window.setTimeout(() => setHeartBurst(false), 600);
  };

  return (
    <article className="relative w-full h-full bg-[#0A0B0E] overflow-hidden select-none flex items-center justify-center">
      {/* Media Canvas */}
      <div
        className="relative w-full h-full cursor-pointer overflow-hidden"
        onClick={() => setPaused((p) => !p)}
        onDoubleClick={handleDoubleTap}
      >
        {short.videoUrl ? (
          <video
            ref={videoRef}
            src={short.videoUrl}
            poster={short.posterUrl || undefined}
            loop
            playsInline
            muted={muted}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) {
                setProgress((el.currentTime / el.duration) * 100);
              }
            }}
            className="w-full h-full object-cover"
          />
        ) : short.posterUrl && !posterFailed ? (
          <img
            src={short.posterUrl}
            alt={short.title}
            referrerPolicy="no-referrer"
            onError={() => setPosterFailed(true)}
            className={`w-full h-full object-cover ${
              isPlaying ? 'animate-kenburns' : 'animate-kenburns-paused'
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#161722] via-[#0D0E14] to-[#1E141B] flex flex-col items-center justify-center p-8 text-center">
            <Music2 className="w-12 h-12 text-zinc-500 mb-3" />
            <p className="text-lg font-display font-bold text-white">{short.title}</p>
            <p className="text-xs text-zinc-400 mt-1">{short.audioTitle}</p>
          </div>
        )}

        {/* Top & Bottom Scrims */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

        {/* Play/Pause Center Indicator */}
        {paused && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 flex items-center justify-center">
              <Play className="w-7 h-7 text-white fill-white ml-0.5" />
            </div>
          </div>
        )}

        {/* Double-Tap Heart Burst */}
        {heartBurst && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Heart className="w-20 h-20 text-[#FE2C55] fill-[#FE2C55] animate-ping" />
          </div>
        )}
      </div>

      {/* Top Controls (Mute & Triage Trigger) */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenDecisionCheck}
          aria-label="Inspect content triage score"
          title="Content Triage & Score"
          className="min-h-[44px] px-3 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-xs font-medium text-zinc-100 flex items-center gap-1.5 hover:bg-black/70 transition-colors"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-mono-nums">{short.hookScore.toFixed(1)}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="min-w-[44px] min-h-[44px] rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/70 transition-colors"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Right Vertical Action Rail */}
      <div className="absolute right-3 bottom-20 md:bottom-6 z-20 flex flex-col items-center gap-4">
        {/* Creator Avatar + Follow */}
        <div className="relative mb-1">
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label={`Open @${short.authorHandle} profile`}
            className="block rounded-full"
          >
            <Avatar name={short.authorName} src={short.authorAvatar} size="lg" />
          </button>
          {!isOwnPost && (
            <button
              type="button"
              onClick={onToggleFollow}
              aria-label={isFollowing ? `Unfollow ${short.authorHandle}` : `Follow ${short.authorHandle}`}
              className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full flex items-center justify-center border border-[#070709] transition-colors ${
                isFollowing ? 'bg-zinc-800 text-white' : 'bg-[#FE2C55] text-white'
              }`}
            >
              {isFollowing ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Like */}
        <button
          type="button"
          onClick={onToggleLike}
          aria-label={isLiked ? 'Unlike short' : 'Like short'}
          className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-1 group"
        >
          <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-active:scale-90 transition-transform">
            <Heart
              className={`w-6 h-6 transition-colors ${
                isLiked ? 'text-[#FE2C55] fill-[#FE2C55]' : 'text-white'
              }`}
            />
          </div>
          <span className="text-xs font-medium text-white font-mono-nums drop-shadow">
            {formatCompactCount(short.likesCount)}
          </span>
        </button>

        {/* Comment */}
        <button
          type="button"
          onClick={onOpenComments}
          aria-label="Open comments"
          className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-1 group"
        >
          <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-active:scale-90 transition-transform">
            <MessageCircle className="w-6 h-6 text-white" />
          </div>
          <span className="text-xs font-medium text-white font-mono-nums drop-shadow">
            {formatCompactCount(short.commentsCount)}
          </span>
        </button>

        {/* Share */}
        <button
          type="button"
          onClick={onShare}
          aria-label="Share short"
          className="min-w-[44px] min-h-[44px] flex flex-col items-center justify-center gap-1 group"
        >
          <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm flex items-center justify-center group-active:scale-90 transition-transform">
            <Share2 className="w-6 h-6 text-white" />
          </div>
          <span className="text-xs font-medium text-white font-mono-nums drop-shadow">
            {formatCompactCount(short.sharesCount)}
          </span>
        </button>

        {/* Spinning Audio Disc */}
        <div
          className={`w-10 h-10 rounded-full bg-zinc-900 border-2 border-zinc-700 flex items-center justify-center mt-1 ${
            isPlaying ? 'animate-disc' : 'animate-disc-paused'
          }`}
          aria-hidden="true"
        >
          <div className="w-4 h-4 rounded-full bg-[#FE2C55]" />
        </div>
      </div>

      {/* Bottom Left Metadata Overlay (Unboxed Typography) */}
      <div className="absolute left-4 right-20 bottom-20 md:bottom-6 z-20 space-y-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenProfile}
            className="text-sm font-bold text-white drop-shadow hover:underline"
          >
            @{short.authorHandle}
          </button>
          {!isOwnPost && (
            <button
              type="button"
              onClick={onToggleFollow}
              className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                isFollowing
                  ? 'bg-white/15 text-zinc-200 hover:bg-white/25'
                  : 'bg-[#FE2C55] text-white hover:bg-[#ff3d63]'
              }`}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
        </div>

        <h3 className="text-base font-display font-bold text-white leading-snug drop-shadow">
          {short.title}
        </h3>

        <button
          type="button"
          onClick={() => setExpandedCaption((e) => !e)}
          className="text-left text-sm text-zinc-200/95 leading-snug block w-full"
        >
          <span className={expandedCaption ? '' : 'line-clamp-2'}>{short.caption}</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-zinc-300 pt-0.5">
          <Music2 className="w-3.5 h-3.5 shrink-0 text-zinc-300" />
          <span className="truncate">{short.audioTitle}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize shrink-0">{short.category}</span>
        </div>
      </div>

      {/* Playback Scrubber Bar */}
      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15 z-30">
        <div
          className="h-full bg-[#FE2C55] transition-[width] duration-100 ease-linear"
          style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
        />
      </div>

      {/* Subtle Play/Pause Accessibility Toggle in bottom-left on hover */}
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Play short' : 'Pause short'}
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-30 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-black/80 focus:text-white focus:text-xs"
      >
        {paused ? <Play className="w-4 h-4 inline mr-1" /> : <Pause className="w-4 h-4 inline mr-1" />}
        {paused ? 'Play' : 'Pause'}
      </button>
    </article>
  );
}
