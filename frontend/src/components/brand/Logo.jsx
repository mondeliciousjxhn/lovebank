import { useId } from 'react';

// AMITY VELORA "Progressive Identity" emblem: a diamond (value, stability) with a rising arrow
// (growth) and an orbit ring (the cooperative moving together). Drawn as SVG so it is sharp at
// every size. variant: "color" (default) or "mono" (uses the current text colour).
export function Emblem({ className = 'h-10 w-10', variant = 'color', title }) {
  const id = useId().replace(/:/g, '');
  const mono = variant === 'mono';
  const gold = mono ? 'currentColor' : '#FFB938';
  const frame = mono ? 'currentColor' : `url(#${id}-frame)`;
  const ring = mono ? 'currentColor' : `url(#${id}-ring)`;
  const inner = mono ? 'currentColor' : '#9C7DE6';
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {!mono && (
        <defs>
          <linearGradient id={`${id}-frame`} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFD27A" />
            <stop offset="0.42" stopColor="#FFB938" />
            <stop offset="0.62" stopColor="#B07CE8" />
            <stop offset="1" stopColor="#6A3FD0" />
          </linearGradient>
          <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#D9B978" stopOpacity="0.2" />
            <stop offset="0.35" stopColor="#FFB938" />
            <stop offset="1" stopColor="#D9B978" />
          </linearGradient>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#391C70" />
            <stop offset="1" stopColor="#251047" />
          </linearGradient>
        </defs>
      )}
      {/* back half of the orbit (behind the diamond) */}
      <path d="M3 34A29 8 0 0 1 61 34" transform="rotate(-18 32 34)" fill="none" stroke={ring} strokeWidth="1.8" strokeLinecap="round" opacity={mono ? 0.5 : 0.7} />
      {/* diamond */}
      <path d="M32 6 58 32 32 58 6 32Z" fill={mono ? 'none' : `url(#${id}-fill)`} stroke={frame} strokeWidth="4.2" strokeLinejoin="round" />
      {/* inner chevron: the base the arrow rises from */}
      <path d="M19 33.5 32 46.5 45 33.5" fill="none" stroke={inner} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity={mono ? 0.6 : 1} />
      {/* rising arrow */}
      <path d="M32 46V15.5" stroke={gold} strokeWidth="3" strokeLinecap="round" />
      <path d="M25 22.5 32 14.5 39 22.5" fill="none" stroke={gold} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="47.5" r="2.5" fill={gold} />
      {/* front half of the orbit passes in front of the diamond */}
      <path d="M3 34A29 8 0 0 0 61 34" transform="rotate(-18 32 34)" fill="none" stroke={ring} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

// The final "A" of VELORA: no crossbar, with a small gold triangle (as on the brand board).
function VeloraA({ mono }) {
  return (
    <svg viewBox="0 0 92 100" className="ml-[0.06em] inline-block h-[0.72em] w-auto align-baseline" aria-hidden="true" focusable="false">
      <path d="M4 100 46 4 88 100" fill="none" stroke="currentColor" strokeWidth="13" strokeLinejoin="miter" />
      <path d="M36 100 50 68 64 100Z" fill={mono ? 'currentColor' : '#FFB938'} />
    </svg>
  );
}

// Full lock-up. layout: "stacked" (AMITY above VELORA) or "inline" (emblem left of the words).
// tone: "onDark" for purple surfaces, "auto" follows light/dark theme.
export default function Logo({ layout = 'inline', tone = 'auto', size = 'md', variant = 'color', showWordmark = true, className = '' }) {
  const mono = variant === 'mono';
  const sizes = {
    sm: { emblem: 'h-8 w-8', amity: 'text-[0.55rem]', velora: 'text-lg', gap: 'gap-2.5' },
    md: { emblem: 'h-10 w-10', amity: 'text-[0.6rem]', velora: 'text-xl', gap: 'gap-3' },
    lg: { emblem: 'h-16 w-16', amity: 'text-xs', velora: 'text-4xl', gap: 'gap-4' },
    xl: { emblem: 'h-28 w-28', amity: 'text-sm', velora: 'text-5xl sm:text-6xl', gap: 'gap-6' },
  }[size];
  const word = tone === 'onDark' ? 'text-white' : 'text-brand-900 dark:text-white';
  const amity = tone === 'onDark' ? 'text-gold-300' : 'text-gold-700 dark:text-gold-300';
  const stacked = layout === 'stacked';

  return (
    <span
      className={`inline-flex items-center ${stacked ? 'flex-col text-center' : ''} ${sizes.gap} ${className}`}
      role="img"
      aria-label="Amity Velora"
    >
      <Emblem className={sizes.emblem} variant={variant} />
      {showWordmark && (
        <span className={`flex flex-col leading-none ${stacked ? 'items-center' : ''}`} aria-hidden="true">
          <span className={`flex items-center gap-1.5 font-semibold tracking-[0.42em] ${sizes.amity} ${mono ? '' : amity}`}>
            <span className="h-px w-3 bg-current opacity-60" />
            <span className="-mr-[0.42em]">AMITY</span>
            <span className="h-px w-3 bg-current opacity-60" />
          </span>
          <span className={`mt-1 font-semibold tracking-[0.12em] ${sizes.velora} ${mono ? '' : word}`}>
            VELOR<VeloraA mono={mono} />
          </span>
        </span>
      )}
    </span>
  );
}

export const TAGLINE = 'Together in Value. Stronger in Growth.';
