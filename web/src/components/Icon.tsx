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
  | 'nav-books'
  | 'nav-me'
  | 'check'
  | 'x';

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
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
