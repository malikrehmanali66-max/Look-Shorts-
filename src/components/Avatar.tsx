import { useState } from 'react';

const AVATAR_TONES = [
  'bg-zinc-800 text-zinc-100',
  'bg-rose-950 text-rose-200',
  'bg-amber-950 text-amber-200',
  'bg-sky-950 text-sky-200',
  'bg-emerald-950 text-emerald-200',
];

function pickTone(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) {
    sum += name.charCodeAt(i);
  }
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}

export function Avatar({
  name,
  src,
  size = 'md',
  className = '',
}: {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'xl'
      ? 'w-20 h-20 text-2xl'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : size === 'sm'
          ? 'w-8 h-8 text-xs'
          : 'w-10 h-10 text-sm';

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'L';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} rounded-full object-cover border border-white/15 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${dims} ${pickTone(name)} rounded-full border border-white/15 flex items-center justify-center font-display font-semibold shrink-0 select-none ${className}`}
      aria-label={name}
    >
      {initials}
    </div>
  );
}
