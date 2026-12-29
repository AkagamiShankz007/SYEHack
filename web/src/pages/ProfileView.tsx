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

export function ProfileView({
  progress,
  lang,
  theme,
  onChangeLang,
  onToggleTheme,
  onOpenLegacy,
}: ProfileViewProps) {
  let liesCaught = 0;
  try {
    liesCaught = Number(localStorage.getItem('kb_lies_caught_v1') ?? '0') || 0;
  } catch {
    liesCaught = 0;
  }

  return (
    <div className="kbj-screen" style={{ paddingBottom: '96px', gap: '14px' }}>
      <div>
        <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>Your progress</h1>
        <p style={{ margin: '4px 0 0', fontSize: '15px', color: 'var(--kb-text-muted)' }}>
          {progress.streakDays}-day streak · {progress.xp} lines kept · {liesCaught} lies caught
        </p>
      </div>

      <div className="kbj-tile-grid">
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px' }}>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{progress.streakDays}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Day streak</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px' }}>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{progress.xp}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Lines kept</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center', padding: '14px' }}>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{liesCaught}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Lies caught</div>
        </div>
      </div>

      <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '14px' }}>
        <div style={{ fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--kb-text-muted)' }}>
          Track record
        </div>
        <div style={{ fontSize: '15px' }}>First prediction for you, so come back and check.</div>
      </div>

      <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '14px' }}>
        <button
          type="button"
          className="kbj-btn"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('try')}
        >
          Try to fool the judge
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('episodes')}
        >
          Episodes (cliffhangers)
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('progress')}
        >
          Chapter map
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('share')}
        >
          Share card
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('proof')}
        >
          Proof wall
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('benchmark')}
        >
          Benchmark
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('habit')}
        >
          Daily habit
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('ops')}
        >
          What Sarvam did
        </button>
        <button
          type="button"
          className="kbj-btn kbj-btn--secondary"
          style={{ minHeight: '44px' }}
          onClick={() => onOpenLegacy('settings')}
        >
          Settings & export
        </button>
      </div>

      <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '14px' }}>
        <label htmlFor="kbj-lang-select" style={{ fontSize: '15px', fontWeight: 800 }}>
          Reading voice language
        </label>
        <select
          id="kbj-lang-select"
          className="kbj-input"
          style={{ minHeight: '44px' }}
          value={lang}
          onChange={(e) => onChangeLang(e.target.value as UiLang)}
        >
          {SUPPORTED_UI_LANGS.map((code) => (
            <option key={code} value={code}>
              {VOICE_PROFILES[code].label}
            </option>
          ))}
        </select>
      </div>

      <button type="button" className="kbj-btn kbj-btn--secondary" style={{ minHeight: '44px' }} onClick={onToggleTheme}>
        {theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      </button>

      <div className="kbj-card" style={{ padding: '14px', fontSize: '13px', color: 'var(--kb-text-muted)', lineHeight: 1.5 }}>
        <strong style={{ color: 'var(--kb-text-primary)' }}>Good to know</strong>
        <div>Your progress stays in this browser.</div>
        <div>The sample books are public-domain texts.</div>
        <div>The narrator voices are AI voices.</div>
      </div>
    </div>
  );
}
