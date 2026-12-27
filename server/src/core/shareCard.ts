import type { HabitState, MarkResult } from '../../../packages/contracts/index.ts';

export interface ShareCardPayload {
  bookId: string;
  marks: MarkResult[];
  habit: HabitState;
}

export interface ShareCardOutput {
  width: 1080;
  height: 1350;
  inkedCount: number;
  amberCount: number;
  blankCount: number;
  honestAccuracyPct: number;
  svg: string;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * F39: Renders a 1080x1350 Memory Fingerprint share card (SVG) from real session marks.
 * Never fabricates numbers — all counts and accuracy trace directly to `marks`.
 */
export function generateMemoryFingerprintCard(input: ShareCardPayload): ShareCardOutput {
  const total = input.marks.length;
  const inkedCount = input.marks.filter((m) => m.label === 'ink').length;
  const amberCount = input.marks.filter((m) => m.label === 'amber').length;
  const blankCount = total - inkedCount - amberCount;
  const honestAccuracyPct = total > 0 ? Math.round((inkedCount / total) * 100) : 0;

  const bars = input.marks.slice(0, 40).map((m, idx) => {
    const col = idx % 8;
    const row = Math.floor(idx / 8);
    const x = 90 + col * 114;
    const y = 520 + row * 96;
    const fill = m.label === 'ink' ? '#1E1A16' : m.label === 'amber' ? '#B45309' : '#DFD5C5';
    return `<rect x="${x}" y="${y}" width="94" height="72" rx="10" fill="${fill}" />`;
  });

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">`,
    `<rect width="1080" height="1350" fill="#FBF7EF" />`,
    `<rect x="48" y="48" width="984" height="1254" rx="28" fill="#FFFDF8" stroke="#DFD5C5" stroke-width="3" />`,
    `<text x="90" y="150" font-family="Georgia, serif" font-size="56" font-weight="700" fill="#1E1A16">Kitaab Band</text>`,
    `<text x="90" y="210" font-family="system-ui, sans-serif" font-size="30" fill="#5C5349">Memory Fingerprint · ${escapeXml(input.bookId)}</text>`,
    `<text x="90" y="330" font-family="Georgia, serif" font-size="96" font-weight="700" fill="#1E1A16">${honestAccuracyPct}%</text>`,
    `<text x="90" y="390" font-family="system-ui, sans-serif" font-size="28" fill="#5C5349">${inkedCount} inked · ${amberCount} amber · ${blankCount} blank (${total} lines)</text>`,
    `<text x="90" y="455" font-family="system-ui, sans-serif" font-size="28" fill="#1E1A16">Streak: ${input.habit.streakDays}d · Level ${input.habit.level} · ${input.habit.xp} XP</text>`,
    ...bars,
    `<text x="90" y="1180" font-family="system-ui, sans-serif" font-size="26" fill="#5C5349">Read a little, close the book, tell it back.</text>`,
    `<text x="90" y="1230" font-family="system-ui, sans-serif" font-size="22" fill="#8A7F73">Measured session output · Sarvam Prism calibrated</text>`,
    `</svg>`,
  ].join('');

  return {
    width: 1080,
    height: 1350,
    inkedCount,
    amberCount,
    blankCount,
    honestAccuracyPct,
    svg,
  };
}
