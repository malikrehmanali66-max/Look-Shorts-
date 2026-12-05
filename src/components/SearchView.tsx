import { Heart, Play, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ProfileTarget, SHORT_CATEGORIES, ShortItem } from '../types';
import { Avatar } from './Avatar';

export function SearchView({
  shorts,
  onSelectShort,
  onOpenProfile,
}: {
  shorts: ShortItem[];
  onSelectShort: (shortId: string) => void;
  onOpenProfile: (target: ProfileTarget) => void;
}) {
  const [queryText, setQueryText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return shorts.filter((item) => {
      const catMatch = selectedCategory === 'all' || item.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q) ||
        item.authorHandle.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        item.audioTitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [queryText, selectedCategory, shorts]);

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-8 pt-5 pb-24 md:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold text-white">Explore Shorts</h1>
          <p className="text-sm text-zinc-400">
            Search creators, soundtracks, and Decision-1 categorized feeds.
          </p>
        </div>

        {/* Search Input */}
        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search creators, titles, or tracks..."
            className="w-full min-h-[48px] pl-11 pr-11 rounded-xl bg-[#111216] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === 'all'
                ? 'bg-[#FE2C55] text-white'
                : 'bg-[#111216] text-zinc-300 border border-white/10 hover:bg-[#191A22]'
            }`}
          >
            All
          </button>
          {SHORT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold capitalize whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#FE2C55] text-white'
                  : 'bg-[#111216] text-zinc-300 border border-white/10 hover:bg-[#191A22]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Results Grid */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center rounded-2xl bg-[#111216] border border-white/10 space-y-2">
            <p className="text-base font-semibold text-white">No matching shorts</p>
            <p className="text-sm text-zinc-400">Try a different keyword or switch category.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectShort(item.id)}
                className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#111216] border border-white/10 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FE2C55]"
              >
                {item.posterUrl ? (
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#191B26] to-[#0D0E12] flex items-center justify-center p-4">
                    <Play className="w-8 h-8 text-zinc-400" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                <div className="absolute top-2.5 right-2.5 text-[11px] font-mono-nums text-white/90 bg-black/50 backdrop-blur-sm px-2 py-0.5 rounded-md">
                  {item.durationSec}s
                </div>

                <div className="absolute bottom-3 left-3 right-3 space-y-1.5">
                  <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                    {item.title}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                    <div
                      className="flex items-center gap-1.5 min-w-0 hover:text-white"
                      role="button"
                      tabIndex={0}
                      aria-label={`Open @${item.authorHandle} profile`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenProfile({
                          uid: item.authorId,
                          name: item.authorName,
                          handle: item.authorHandle,
                          avatar: item.authorAvatar,
                          isStarter: item.source === 'starter',
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          onOpenProfile({
                            uid: item.authorId,
                            name: item.authorName,
                            handle: item.authorHandle,
                            avatar: item.authorAvatar,
                            isStarter: item.source === 'starter',
                          });
                        }
                      }}
                    >
                      <Avatar name={item.authorName} src={item.authorAvatar} size="sm" className="w-5 h-5 text-[10px]" />
                      <span className="truncate">@{item.authorHandle}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 shrink-0 font-mono-nums">
                      <Heart className="w-3 h-3" />
                      {item.likesCount}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
