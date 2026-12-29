import { useState } from 'react';
import { SUPPORTED_UI_LANGS, VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';
import type { JourneyProgressState } from '../lib/journeyProgress.ts';

export type LegacyRouteId =
  | 'read'
  | 'recall'
  | 'habit'
  | 'episodes'
  | 'progress'
  | 'share'
  | 'proof'
  | 'try'
  | 'settings'
  | 'ops'
  | 'benchmark';

interface ProfileViewProps {
  progress: JourneyProgressState;
  lang: UiLang;
  theme: 'dark' | 'light';
  onChangeLang: (lang: UiLang) => void;
  onToggleTheme: () => void;
  onOpenLegacy: (route: LegacyRouteId) => void;
}

const EXTRA_TOOLS: { id: LegacyRouteId; icon: string; label: string }[] = [
  { id: 'try', icon: '🎯', label: 'Try to Fool It' },
  { id: 'episodes', icon: '🎬', label: 'Episodes' },
  { id: 'progress', icon: '🗺️', label: 'Chapter Map' },
  { id: 'share', icon: '🃏', label: 'Share Card' },
  { id: 'proof', icon: '🛡️', label: 'Proof Wall' },
  { id: 'ops', icon: '📊', label: 'Ops Dashboard' },
  { id: 'benchmark', icon: '📏', label: 'Benchmark' },
  { id: 'settings', icon: '⚙️', label: 'Export & Offline' },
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
  const level = Math.floor(progress.xp / 100) + 1;

  return (
    <div className="kbj-screen">
      <div>
        <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 800 }}>Your Progress</h1>
        <p style={{ margin: '4px 0 0', fontSize: '15px', color: 'var(--kb-text-secondary)' }}>
          Keep reading a little every day!
        </p>
      </div>

      <div className="kbj-tile-grid">
        <div className="kbj-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '30px' }}>🔥</div>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{progress.streakDays}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Day streak</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '30px' }}>⭐</div>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{progress.xp}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Total XP</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '30px' }}>🏅</div>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>Lvl {level}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Reader level</div>
        </div>
        <div className="kbj-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '30px' }}>❤️</div>
          <div style={{ fontSize: '26px', fontWeight: 800 }}>{progress.hearts}</div>
          <div style={{ fontSize: '13px', color: 'var(--kb-text-muted)', fontWeight: 700 }}>Hearts left</div>
        </div>
      </div>

      <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <label htmlFor="kbj-lang-select" style={{ fontSize: '16px', fontWeight: 800 }}>
          🗣️ Reading Voice Language
        </label>
        <select
          id="kbj-lang-select"
          className="kbj-input"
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

      <button type="button" className="kbj-btn kbj-btn--secondary" onClick={onToggleTheme}>
        {theme === 'dark' ? '☀️ Switch to Warm Paper Look' : '🌙 Switch to Dark Look'}
      </button>

      <button
        type="button"
        className="kbj-btn kbj-btn--secondary"
        onClick={() => setShowMore((v) => !v)}
      >
        {showMore ? 'Hide extra tools ▲' : 'More tools (for judges) ▼'}
      </button>

      {showMore ? (
        <div className="kbj-tile-grid">
          {EXTRA_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className="kbj-tile"
              style={{ minHeight: '76px' }}
              onClick={() => onOpenLegacy(tool.id)}
            >
              <span style={{ fontSize: '22px' }}>{tool.icon}</span>
              <span style={{ fontSize: '13px' }}>{tool.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
