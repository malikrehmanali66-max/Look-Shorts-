export function LookShortsLogo({
  size = 'md',
  showWordmark = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}) {
  const iconDim = size === 'lg' ? 40 : size === 'sm' ? 24 : 30;
  const textClass =
    size === 'lg'
      ? 'text-2xl font-extrabold tracking-tight'
      : size === 'sm'
        ? 'text-base font-bold tracking-tight'
        : 'text-xl font-bold tracking-tight';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="36" height="36" rx="10" fill="#14151B" stroke="rgba(255,255,255,0.12)" />
        <path
          d="M15.5 12.2C15.5 11.2 16.6 10.6 17.4 11.1L28.6 18.4C29.4 18.9 29.4 20.1 28.6 20.6L17.4 27.9C16.6 28.4 15.5 27.8 15.5 26.8V12.2Z"
          fill="#FE2C55"
          transform="translate(-1.5, -1)"
        />
        <path
          d="M15.5 12.2C15.5 11.2 16.6 10.6 17.4 11.1L28.6 18.4C29.4 18.9 29.4 20.1 28.6 20.6L17.4 27.9C16.6 28.4 15.5 27.8 15.5 26.8V12.2Z"
          fill="#FFFFFF"
          transform="translate(1.5, 1)"
          fillOpacity="0.95"
        />
      </svg>
      {showWordmark && (
        <span className={`${textClass} font-display text-white whitespace-nowrap shrink-0`}>
          Look Shorts
        </span>
      )}
    </div>
  );
}
