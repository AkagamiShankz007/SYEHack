import type { ReactNode } from 'react';

const STICKER_ICONS = new Set([
  'volume-2',
  'play',
  'pause',
  'square',
  'mic',
  'audio-lines',
  'book-open',
  'library',
  'file-text',
  'upload',
  'camera',
  'link-2',
  'book-marked',
  'check-circle-2',
  'lock',
  'lock-red',
  'target',
  'sparkles',
  'award',
  'party-popper',
  'heart-yellow',
  'heart-red',
  'fire',
  'star',
  'sun',
  'moon',
  'arrow-right',
  'nav-today',
  'nav-reader',
  'nav-tell',
  'nav-play',
  'nav-books',
  'nav-me',
]);

/* Custom die-cut white-border sticker SVGs matching the hand-drawn ink & pencil palette */
const CUSTOM_STICKER_SVGS: Record<'bulb' | 'eye' | 'eye-off' | 'nav-spot', ReactNode> = {
  bulb: (
    <>
      {/* Die-cut white sticker backing */}
      <g fill="none" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2.6v1.4M4.6 6.1l1.1 1.1M19.4 6.1l-1.1 1.1M3.2 12h1.3M19.5 12h1.3" />
        <path d="M12 5.4a5.6 5.6 0 0 0-3.7 9.8c.7.6 1 1.4 1 2.2v.6h5.4v-.6c0-.8.3-1.6 1-2.2A5.6 5.6 0 0 0 12 5.4z" fill="#ffffff" />
        <path d="M9.6 20.6h4.8" />
      </g>
      {/* Rays */}
      <path d="M12 2.6v1.4M4.6 6.1l1.1 1.1M19.4 6.1l-1.1 1.1M3.2 12h1.3M19.5 12h1.3" stroke="#f4c430" strokeWidth="1.9" strokeLinecap="round" />
      {/* Bulb body */}
      <path d="M12 5.4a5.6 5.6 0 0 0-3.7 9.8c.7.6 1 1.4 1 2.2v.6h5.4v-.6c0-.8.3-1.6 1-2.2A5.6 5.6 0 0 0 12 5.4z" fill="#f7cf4d" stroke="#1e293b" strokeWidth="1.6" strokeLinejoin="round" />
      {/* Warm inner shine */}
      <path d="M9.6 9.5a2.8 2.8 0 0 1 2.2-1.8" fill="none" stroke="#fff9db" strokeWidth="1.4" strokeLinecap="round" />
      {/* Filament */}
      <path d="M10.7 14.5v-1.7a1.3 1.3 0 0 1 2.6 0v1.7" fill="none" stroke="#c87b12" strokeWidth="1.3" strokeLinecap="round" />
      {/* Screw base */}
      <rect x="9.3" y="17.8" width="5.4" height="2.1" rx="0.8" fill="#526580" stroke="#1e293b" strokeWidth="1.4" />
      <path d="M10.2 21h3.6" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  eye: (
    <>
      {/* Die-cut white sticker backing */}
      <path
        d="M2.5 12s3.8-6.4 9.5-6.4 9.5 6.4 9.5 6.4-3.8 6.4-9.5 6.4S2.5 12 2.5 12z"
        fill="#ffffff"
        stroke="#ffffff"
        strokeWidth="4.2"
        strokeLinejoin="round"
      />
      {/* Cream sclera */}
      <path
        d="M2.8 12s3.6-5.8 9.2-5.8 9.2 5.8 9.2 5.8-3.6 5.8-9.2 5.8S2.8 12 2.8 12z"
        fill="#faf3e0"
        stroke="#1e293b"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Cobalt blue iris */}
      <circle cx="12" cy="12" r="3.9" fill="#3b69b8" stroke="#1e293b" strokeWidth="1.4" />
      {/* Pupil */}
      <circle cx="12" cy="12" r="1.9" fill="#1e293b" />
      {/* Highlight */}
      <circle cx="13.4" cy="10.6" r="1" fill="#ffffff" />
    </>
  ),
  'eye-off': (
    <>
      {/* Die-cut white sticker backing */}
      <g fill="none" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M2.5 12s3.8-6.4 9.5-6.4 9.5 6.4 9.5 6.4-3.8 6.4-9.5 6.4S2.5 12 2.5 12z"
          fill="#ffffff"
        />
        <path d="M4.2 4.2l15.6 15.6" />
      </g>
      {/* Cream sclera */}
      <path
        d="M2.8 12s3.6-5.8 9.2-5.8 9.2 5.8 9.2 5.8-3.6 5.8-9.2 5.8S2.8 12 2.8 12z"
        fill="#faf3e0"
        stroke="#1e293b"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {/* Cobalt blue iris */}
      <circle cx="12" cy="12" r="3.9" fill="#3b69b8" stroke="#1e293b" strokeWidth="1.4" />
      {/* Pupil */}
      <circle cx="12" cy="12" r="1.9" fill="#1e293b" />
      {/* Highlight */}
      <circle cx="13.4" cy="10.6" r="1" fill="#ffffff" />
      {/* Bold black slanted cross slash with subtle light halo */}
      <path d="M4.2 4.2l15.6 15.6" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M4.2 4.2l15.6 15.6" stroke="#111827" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  'nav-spot': (
    <>
      {/* Die-cut white sticker backing */}
      <g fill="none" stroke="#ffffff" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="10.5" cy="10.2" r="6.3" fill="#ffffff" />
        <path d="M15.2 15l5.1 5.1" />
      </g>
      {/* Handle */}
      <path d="M15.3 15.1l4.8 4.8" stroke="#c84b31" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M15.3 15.1l4.8 4.8" stroke="#1e293b" strokeWidth="4.2" strokeLinecap="round" fill="none" opacity="0.22" />
      <path d="M15.1 14.9l5 5" stroke="#1e293b" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      {/* Cobalt rim + cream lens */}
      <circle cx="10.5" cy="10.2" r="6.3" fill="#3b69b8" stroke="#1e293b" strokeWidth="1.6" />
      <circle cx="10.5" cy="10.2" r="4.4" fill="#faf3e0" stroke="#1e293b" strokeWidth="1.1" />
      {/* Terracotta exclamation mark ("spot the error") */}
      <path d="M10.5 7.4v3.2" stroke="#c84b31" strokeWidth="2" strokeLinecap="round" />
      <circle cx="10.5" cy="12.8" r="1.05" fill="#c84b31" />
      {/* Lens glint */}
      <path d="M7.6 8.3a3.2 3.2 0 0 1 1.6-1.3" fill="none" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
};

/* Fallback crisp stroke SVGs for minimal UI glyphs without sticker art */
const SVG_PATHS = {
  check: <path d="M20 6 9 17l-5-5" />,
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName =
  | 'volume-2'
  | 'play'
  | 'pause'
  | 'square'
  | 'mic'
  | 'audio-lines'
  | 'book-open'
  | 'library'
  | 'file-text'
  | 'upload'
  | 'camera'
  | 'link-2'
  | 'book-marked'
  | 'check-circle-2'
  | 'lock'
  | 'lock-red'
  | 'target'
  | 'sparkles'
  | 'award'
  | 'party-popper'
  | 'heart-yellow'
  | 'heart-red'
  | 'fire'
  | 'star'
  | 'sun'
  | 'moon'
  | 'arrow-right'
  | 'nav-today'
  | 'nav-reader'
  | 'nav-tell'
  | 'nav-play'
  | 'nav-spot'
  | 'nav-books'
  | 'nav-me'
  | 'bulb'
  | 'eye'
  | 'eye-off'
  | 'check'
  | 'x';

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  if (name in CUSTOM_STICKER_SVGS) {
    const px = Math.round(size * 1.2);
    return (
      <svg
        width={px}
        height={px}
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
        style={{
          width: `${px}px`,
          height: `${px}px`,
          display: 'inline-block',
          verticalAlign: '-0.28em',
          flexShrink: 0,
          overflow: 'visible',
          filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.35))',
        }}
      >
        {CUSTOM_STICKER_SVGS[name as keyof typeof CUSTOM_STICKER_SVGS]}
      </svg>
    );
  }

  if (STICKER_ICONS.has(name)) {
    const px = Math.round(size * 1.18);
    return (
      <img
        src={`/icons/${name}.png`}
        alt=""
        aria-hidden="true"
        width={px}
        height={px}
        draggable={false}
        style={{
          width: `${px}px`,
          height: `${px}px`,
          objectFit: 'contain',
          display: 'inline-block',
          verticalAlign: '-0.28em',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ verticalAlign: '-0.2em', flexShrink: 0, color }}
    >
      {SVG_PATHS[name as keyof typeof SVG_PATHS]}
    </svg>
  );
}
