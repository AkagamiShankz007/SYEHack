import { useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import { SUPPORTED_UI_LANGS, VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';
import type { JourneyProgressState } from '../lib/journeyProgress.ts';

export type LegacyRouteId =
  | 'try'
  | 'episodes'
  | 'progress'
  | 'share'
  | 'proof'
  | 'ops'
  | 'benchmark'
  | 'habit'
  | 'settings';

interface ProfileViewProps {
  progress: JourneyProgressState;
  lang: UiLang;
  theme: 'dark' | 'light';
  onChangeLang: (lang: UiLang) => void;
  onToggleTheme: () => void;
  onOpenLegacy: (route: LegacyRouteId) => void;
}

const MORE_TOOLS: Array<{ id: LegacyRouteId; label: string; primary?: boolean }> = [
  { id: 'try', label: 'Try to fool the judge', primary: true },
  { id: 'episodes', label: 'Episodes (cliffhangers)' },
  { id: 'progress', label: 'Chapter map' },
  { id: 'share', label: 'Share card' },
  { id: 'proof', label: 'Proof wall' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'habit', label: 'Daily habit' },
  { id: 'ops', label: 'What Sarvam did' },
  { id: 'settings', label: 'Settings & export' },
];

export function ProfileView({
  progress,
  lang,
  theme,
  onChangeLang,
  onToggleTheme,
  onOpenLegacy,
}: ProfileViewProps) {
  const [showMore, setShowMore] = useState(false);

  let liesCaught = 0;
  try {
    liesCaught = Number(localStorage.getItem('kb_lies_caught_v1') ?? '0') || 0;
  } catch {
    liesCaught = 0;
  }

  const level = Math.floor(progress.xp / 100) + 1;

  return (
    <div className="kbj-screen" style={{ paddingBottom: '96px', gap: '14px' }}>
      <div className="kbj-banner" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <img
          src="/logo.png"
          alt="Kitaab Band"
          width={48}
          height={48}
          style={{ borderRadius: '12px', objectFit: 'cover', flexShrink: 0, background: 'rgba(0,0,0,0.08)' }}
        />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800 }}>Your Profile</h1>
          <p style={{ margin: '2px 0 0', fontSize: '14px', fontWeight: 700, opacity: 0.85 }}>
            {progress.streakDays}d · {progress.xp} exp · Level {level}
          </p>
        </div>
      </div>

      {/* Balanced 2x2 stats grid matching top bar terminology */}
      <div className="kbj-tile-grid">
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
          <Icon name="fire" size={26} />
          <div style={{ fontSize: '24px', fontWeight: 800 }}>{progress.streakDays}d</div>
          <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Streak</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
          <Icon name="star" size={26} />
          <div style={{ fontSize: '24px', fontWeight: 800 }}>{progress.xp} exp</div>
          <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Experience</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
          <Icon name="nav-spot" size={26} />
          <div style={{ fontSize: '24px', fontWeight: 800 }}>{liesCaught}</div>
          <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Spotted</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
          <Icon name="award" size={26} />
          <div style={{ fontSize: '24px', fontWeight: 800 }}>Lvl {level}</div>
          <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Reader Level</div>
        </div>
      </div>

      {/* Preferences */}
      <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '16px' }}>
        <label
          htmlFor="kbj-lang-select"
          style={{ fontSize: '14px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <Icon name="volume-2" size={18} />
          Default reading voice
        </label>
        <select
          id="kbj-lang-select"
          className="kbj-input"
          style={{ minHeight: '46px' }}
          value={lang}
          onChange={(e) => onChangeLang(e.target.value as UiLang)}
        >
          {SUPPORTED_UI_LANGS.map((code) => (
            <option key={code} value={code}>
              {VOICE_PROFILES[code].label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '46px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          onClick={onToggleTheme}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          {theme === 'dark' ? 'Switch to light paper' : 'Switch to dark theme'}
        </button>
      </div>

      {/* Extra/judge tools kept safely tucked away until needed */}
      <div className="kbj-card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px', justifyContent: 'space-between', fontSize: '14px' }}
          aria-expanded={showMore}
          onClick={() => setShowMore((open) => !open)}
        >
          <span>More tools</span>
          <span style={{ opacity: 0.7 }}>{showMore ? '▲' : '▼'}</span>
        </button>

        {showMore && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '2px' }}>
            {MORE_TOOLS.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className={tool.primary ? 'kbj-btn' : 'kbj-btn kbj-btn--secondary'}
                style={{ minHeight: '44px', fontSize: '14px' }}
                onClick={() => onOpenLegacy(tool.id)}
              >
                {tool.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="kbj-card" style={{ padding: '12px 14px', fontSize: '12px', color: 'var(--kb-text-muted)', lineHeight: 1.5, textAlign: 'center' }}>
        Progress and books stay saved on this device — no login needed.
      </div>
    </div>
  );
}
