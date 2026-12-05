import { CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { analyzeShortWithDecisions } from '../services/decisionsService';
import { DecisionAnalysis, ShortItem } from '../types';

export function DecisionPanel({
  short,
  onClose,
}: {
  short: ShortItem;
  onClose: () => void;
}) {
  const [analysis, setAnalysis] = useState<DecisionAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    setAnalysis(null);

    analyzeShortWithDecisions({
      title: short.title,
      caption: short.caption,
      audioTitle: short.audioTitle,
    })
      .then((res) => {
        if (active) setAnalysis(res);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to run content triage.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [short.audioTitle, short.caption, short.id, short.title]);

  const topCategories = analysis
    ? Object.entries(analysis.categoryProbabilities)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 4)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-6">
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">Content Triage &amp; Hook Score</h3>
            <p className="text-xs text-zinc-400">
              Calibrated classification and rubric scoring via Gemini Decision 1
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close content triage panel"
            className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-[#181920] border border-white/10 p-4 space-y-1">
          <p className="text-sm font-semibold text-white">{short.title}</p>
          <p className="text-xs text-zinc-400 line-clamp-2">{short.caption}</p>
        </div>

        {loading && (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-6 h-6 animate-spin text-[#FE2C55]" />
            <span className="text-xs">Evaluating safety gate, category, and hook rubric...</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-4 text-xs text-rose-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {analysis && (
          <div className="space-y-4">
            {/* Safety Gate */}
            <div className="flex items-center justify-between py-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                {analysis.safetyPass ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-white">
                    {analysis.safetyPass ? 'Feed Safety Approved' : 'Flagged for Review'}
                  </p>
                  <p className="text-xs text-zinc-400">Binary safety gate (noul)</p>
                </div>
              </div>
              <div className="text-right font-mono-nums">
                <p className="text-sm font-bold text-white">
                  {Math.round(analysis.safetyProbability * 100)}%
                </p>
                <p className="text-[11px] text-zinc-400">
                  {Math.round(analysis.safetyConfidence * 100)}% conf
                </p>
              </div>
            </div>

            {/* Rubric Hook Score */}
            <div className="py-2 border-b border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-400">Hook Quality Rubric (0 – 3)</span>
                <span className="text-sm font-bold text-white font-mono-nums">
                  {analysis.hookScore.toFixed(2)} / 3.00
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-[#FE2C55]"
                  style={{ width: `${Math.round(analysis.hookNormalized * 100)}%` }}
                />
              </div>
              <p className="text-xs text-zinc-300">{analysis.hookTopLabel}</p>
            </div>

            {/* Category Distribution */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-400">Predicted Feed Category</span>
                <span className="font-semibold text-white capitalize">
                  {analysis.category} ({Math.round(analysis.categoryConfidence * 100)}%)
                </span>
              </div>
              <div className="space-y-2">
                {topCategories.map(([cat, prob]) => (
                  <div key={cat} className="flex items-center gap-3 text-xs">
                    <span className="w-20 capitalize text-zinc-300 truncate">{cat}</span>
                    <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-zinc-200"
                        style={{ width: `${Math.round(prob * 100)}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-mono-nums text-zinc-400">
                      {Math.round(prob * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
