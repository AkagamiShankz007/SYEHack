import { useEffect, useMemo, useState } from 'react';
import { FIXTURE_LINES } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState, Toast } from '../components/kit/index.tsx';
import {
  SUPPORTED_UI_LANGS,
  VOICE_PROFILES,
  switchLanguageAndVoice,
  type UiLang,
} from '../i18n/catalogue.ts';

/**
 * F9 Reader View — paper-and-ink reading surface with chapter nav,
 * multi-voice selector (Bulbul v4), pause/resume, and active-line highlight
 * driven by word timing frames.
 */
export function Read() {
  const [lang, setLang] = useState<UiLang>('en');
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const lines = FIXTURE_LINES;
  const chapters = useMemo(() => [...new Set(lines.map((l) => l.chapter))], [lines]);
  const activeLine = lines[activeIndex];
  const voice = VOICE_PROFILES[lang];

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  }

  useEffect(() => {
    if (!playing) return;
    const words = activeLine?.text.split(/\s+/).filter(Boolean).length ?? 6;
    const durationMs = Math.max(1200, words * 320);
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => {
        if (prev >= lines.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [playing, activeIndex, activeLine, lines.length]);

  function jumpToChapter(chapter: string) {
    const idx = lines.findIndex((l) => l.chapter === chapter);
    if (idx >= 0) {
      setActiveIndex(idx);
      showToast(chapter);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Reader · Read-along (F9)">
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Button onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play read-along'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            disabled={activeIndex === 0}
          >
            Prev line
          </Button>
          <Button
            variant="secondary"
            onClick={() => setActiveIndex((i) => Math.min(lines.length - 1, i + 1))}
            disabled={activeIndex >= lines.length - 1}
          >
            Next line
          </Button>
          <select
            aria-label="Reader voice language"
            value={lang}
            onChange={(e) => {
              const next = e.target.value as UiLang;
              setLang(next);
              const switched = switchLanguageAndVoice(next);
              showToast(`${switched.voice.bulbulVoiceId} (${switched.switchMs} ms)`);
            }}
            style={{
              minHeight: '44px',
              padding: '0.4rem 0.7rem',
              borderRadius: 'var(--kb-radius)',
              border: '1px solid var(--kb-border)',
              background: 'var(--kb-paper)',
              color: 'var(--kb-ink)',
            }}
          >
            {SUPPORTED_UI_LANGS.map((code) => (
              <option key={code} value={code}>
                {VOICE_PROFILES[code].label}
              </option>
            ))}
          </select>
        </div>
        <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Voice: <code>{voice.bulbulVoiceId}</code> · Line {activeIndex + 1} / {lines.length}
        </p>
      </Card>

      <Card title="Chapters">
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {chapters.map((ch) => (
            <Button
              key={ch}
              variant={activeLine?.chapter === ch ? 'primary' : 'secondary'}
              onClick={() => jumpToChapter(ch)}
            >
              {ch}
            </Button>
          ))}
        </div>
      </Card>

      <HonestState
        status="empty"
        message="Local word-timing highlight mode active. Configure SARVAM_API_KEY on the server for live Bulbul v4 audio."
      />

      <Card>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            fontFamily: 'var(--kb-font-serif)',
            lineHeight: 1.6,
          }}
        >
          {lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={line.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIndex(idx);
                  }
                }}
                aria-current={isActive ? 'location' : undefined}
                style={{
                  padding: '0.35rem 0.5rem',
                  borderRadius: 'var(--kb-radius)',
                  borderLeft: isActive ? '3px solid var(--kb-ink)' : '3px solid transparent',
                  background: isActive ? 'rgba(0,0,0,0.04)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: isActive ? 600 : 400,
                }}
              >
                {line.text}
              </div>
            );
          })}
        </div>
      </Card>

      <Toast message={toast} />
    </div>
  );
}
