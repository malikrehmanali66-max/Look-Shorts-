import { CheckCircle2, Film, Loader2, ShieldAlert, Upload } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { analyzeShortWithDecisions } from '../services/decisionsService';
import { publishShortToFirestore } from '../services/firestoreService';
import { BLUEPRINT_LIMITS, DecisionAnalysis, ShortCategory, UserProfile } from '../types';

const BACKDROP_PRESETS = [
  {
    label: 'Night Skate',
    url: '/src/assets/images/short_urban_skate_1796481956088.jpg',
  },
  {
    label: 'Modular Studio',
    url: '/src/assets/images/short_neon_synth_1796481957162.jpg',
  },
  {
    label: 'Alpine Ridge',
    url: '/src/assets/images/short_alpine_trail_1796481956599.jpg',
  },
  {
    label: 'Stoneware Wheel',
    url: '/src/assets/images/short_ceramic_wheel_1796481958746.jpg',
  },
];

export function UploadView({
  profile,
  onPublished,
}: {
  profile: UserProfile;
  onPublished: (newShortId: string, localVideoUrl?: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [audioTitle, setAudioTitle] = useState('Original Sound');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [localVideoPreview, setLocalVideoPreview] = useState('');
  const [posterUrl, setPosterUrl] = useState(BACKDROP_PRESETS[0].url);
  const [durationSec, setDurationSec] = useState(18);
  const [thumbBase64, setThumbBase64] = useState<string | undefined>(undefined);

  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [analysis, setAnalysis] = useState<DecisionAnalysis | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<ShortCategory | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const objectUrl = URL.createObjectURL(file);
    setLocalVideoPreview(objectUrl);

    // Capture first frame for multimodal Gemini Decision 1 inspection
    const tempVid = document.createElement('video');
    tempVid.src = objectUrl;
    tempVid.muted = true;
    tempVid.playsInline = true;
    tempVid.onloadeddata = () => {
      if (Number.isFinite(tempVid.duration) && tempVid.duration > 0) {
        setDurationSec(Math.min(180, Math.max(1, Math.round(tempVid.duration))));
      }
      tempVid.currentTime = Math.min(0.5, tempVid.duration / 2 || 0);
    };
    tempVid.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 270;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(tempVid, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const base64 = dataUrl.split(',')[1];
          if (base64) setThumbBase64(base64);
        }
      } catch {
        // Ignore frame capture errors on unsupported codecs
      }
    };
  };

  const runDecisionCheck = async (): Promise<DecisionAnalysis | null> => {
    if (!title.trim() || !caption.trim()) {
      setErrorMsg('Enter both a title and caption before running content triage.');
      return null;
    }

    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await analyzeShortWithDecisions({
        title: title.trim(),
        caption: caption.trim(),
        audioTitle: audioTitle.trim() || 'Original Sound',
        thumbnailBase64: thumbBase64,
        thumbnailMimeType: thumbBase64 ? 'image/jpeg' : undefined,
      });
      setAnalysis(res);
      setSelectedCategory(res.category);
      return res;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Content triage failed.');
      return null;
    } finally {
      setChecking(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim() || !caption.trim()) {
      setErrorMsg('Please enter a title and caption for your short.');
      return;
    }

    setPublishing(true);
    try {
      const result = analysis ?? (await runDecisionCheck());
      if (!result) {
        setPublishing(false);
        return;
      }

      if (!result.safetyPass) {
        setErrorMsg(
          `Blocked by safety triage (${Math.round(result.safetyProbability * 100)}% safe). Revise your title or caption before publishing.`,
        );
        setPublishing(false);
        return;
      }

      const finalCategory = selectedCategory ?? result.category;
      const newId = await publishShortToFirestore(profile, {
        title: title.trim(),
        caption: caption.trim(),
        audioTitle: audioTitle.trim() || 'Original Sound',
        category: finalCategory,
        posterUrl,
        videoUrl: videoUrlInput.trim(),
        durationSec,
        safetyPass: result.safetyPass,
        hookScore: result.hookScore,
        decisionConfidence: result.categoryConfidence,
      });

      onPublished(newId, localVideoPreview || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish short.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 pt-5 pb-24 md:pb-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold text-white">Upload Short</h1>
          <p className="text-sm text-zinc-400">
            Publish a vertical clip. Gemini Decision 1 evaluates feed safety, assigns category, and
            scores your hook before publishing.
          </p>
        </div>

        <form onSubmit={handlePublish} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Vertical Preview */}
          <div className="lg:col-span-5 space-y-4">
            <div className="relative aspect-[9/16] max-w-[300px] mx-auto rounded-2xl overflow-hidden bg-[#111216] border border-white/10">
              {localVideoPreview || videoUrlInput.trim() ? (
                <video
                  src={localVideoPreview || videoUrlInput.trim()}
                  controls
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={posterUrl}
                  alt="Short cover preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/90 to-transparent" />
              <div className="pointer-events-none absolute bottom-3 left-3 right-3 space-y-1">
                <p className="text-xs font-semibold text-white">@{profile.handle}</p>
                <p className="text-sm font-bold text-white truncate">
                  {title.trim() || 'Untitled Short'}
                </p>
                <p className="text-xs text-zinc-300 line-clamp-2">
                  {caption.trim() || 'Your caption preview appears here.'}
                </p>
              </div>
            </div>

            <div className="max-w-[300px] mx-auto space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                onChange={handleVideoFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#111216] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2 hover:bg-[#191A22] transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>{localVideoPreview ? 'Replace Video File' : 'Select Local Video (.mp4 / .webm)'}</span>
              </button>

              <div className="grid grid-cols-4 gap-2">
                {BACKDROP_PRESETS.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setPosterUrl(preset.url);
                      setLocalVideoPreview('');
                    }}
                    className={`relative aspect-[9/16] rounded-lg overflow-hidden border transition-all ${
                      posterUrl === preset.url && !localVideoPreview
                        ? 'border-[#FE2C55] ring-1 ring-[#FE2C55]'
                        : 'border-white/10 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Metadata & Gemini Decision 1 Triage */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-[#111216] border border-white/10 p-5 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="upload-title" className="font-medium text-zinc-300">
                    Title
                  </label>
                  <span className="font-mono-nums text-zinc-500">
                    {title.length}/{BLUEPRINT_LIMITS.MAX_TITLE}
                  </span>
                </div>
                <input
                  id="upload-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setAnalysis(null);
                  }}
                  maxLength={BLUEPRINT_LIMITS.MAX_TITLE}
                  placeholder="Midnight alley run in 60fps"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="upload-caption" className="font-medium text-zinc-300">
                    Caption
                  </label>
                  <span className="font-mono-nums text-zinc-500">
                    {caption.length}/{BLUEPRINT_LIMITS.MAX_CAPTION}
                  </span>
                </div>
                <textarea
                  id="upload-caption"
                  rows={3}
                  value={caption}
                  onChange={(e) => {
                    setCaption(e.target.value);
                    setAnalysis(null);
                  }}
                  maxLength={BLUEPRINT_LIMITS.MAX_CAPTION}
                  placeholder="Describe the moment, gear, or story behind this clip..."
                  className="w-full p-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="upload-audio" className="block text-xs font-medium text-zinc-300">
                    Soundtrack / Audio
                  </label>
                  <input
                    id="upload-audio"
                    type="text"
                    value={audioTitle}
                    onChange={(e) => setAudioTitle(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.MAX_AUDIO_TITLE}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white focus:outline-none focus:border-[#FE2C55]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="upload-video-url" className="block text-xs font-medium text-zinc-300">
                    Optional HTTPS Video URL
                  </label>
                  <input
                    id="upload-video-url"
                    type="url"
                    value={videoUrlInput}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.MAX_URL}
                    placeholder="https://.../clip.mp4"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0B0C10] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void runDecisionCheck()}
                  disabled={checking || !title.trim() || !caption.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1A1B23] border border-white/10 text-xs font-semibold text-white flex items-center gap-2 hover:bg-[#232530] disabled:opacity-50 transition-colors"
                >
                  {checking ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#FE2C55]" />
                  ) : (
                    <Film className="w-4 h-4 text-[#FE2C55]" />
                  )}
                  <span>Run Decision 1 Pre-Check</span>
                </button>
              </div>
            </div>

            {/* Decision 1 Results Card */}
            {analysis && (
              <div className="rounded-2xl bg-[#111216] border border-white/10 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {analysis.safetyPass ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-rose-400" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {analysis.safetyPass ? 'Ready for Feed' : 'Safety Flag Triggered'}
                      </p>
                      <p className="text-xs text-zinc-400">
                        Safety score {Math.round(analysis.safetyProbability * 100)}% · Auto-routed to{' '}
                        <span className="capitalize text-zinc-200">{analysis.category}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-zinc-400">Hook Rubric</p>
                    <p className="text-sm font-bold text-white font-mono-nums">
                      {analysis.hookScore.toFixed(2)} / 3.00
                    </p>
                  </div>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed">{analysis.hookTopLabel}</p>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5"
              >
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={publishing || checking}
              className="w-full min-h-[48px] px-6 rounded-xl bg-[#FE2C55] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#ff3d63] active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{publishing ? 'Evaluating & Publishing...' : 'Publish Short'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
