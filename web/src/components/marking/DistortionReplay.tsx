import { useRef, useState } from 'react';
import { Button, Card } from '../kit/index.tsx';

export interface DistortionReplayProps {
  category: 'accurate' | 'omission' | 'digit_drift' | 'polarity_flip' | 'substitution' | 'fabrication';
  confidence: number;
  explanation: string;
  youSaid: string;
  bookSays: string;
  audioSliceUrl?: string;
}

const LABELS: Record<DistortionReplayProps['category'], string> = {
  accurate: 'Accurate',
  omission: 'Omission',
  digit_drift: 'Digit / Quote Drift',
  polarity_flip: 'Polarity Flip',
  substitution: 'Substitution',
  fabrication: 'Fabrication',
};

export function DistortionReplay({
  category,
  confidence,
  explanation,
  youSaid,
  bookSays,
  audioSliceUrl,
}: DistortionReplayProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  return (
    <Card title={`Distortion replay, ${LABELS[category]}`}>
      <div
        className="kb-mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 'var(--kb-text-mono)',
          color: 'var(--kb-text-secondary)',
          marginBottom: '8px',
        }}
      >
        <span
          className="kb-badge"
          style={{
            background: category === 'accurate' ? 'var(--kb-recall-ink-bg)' : 'var(--kb-recall-amber-bg)',
            color: category === 'accurate' ? 'var(--kb-recall-ink)' : 'var(--kb-recall-amber)',
            borderColor: category === 'accurate' ? 'rgba(127,168,255,0.4)' : 'rgba(255,176,32,0.4)',
          }}
        >
          {category}
        </span>
        <span>p={confidence.toFixed(3)}</span>
      </div>

      <p style={{ fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-secondary)', margin: '0 0 10px' }}>
        {explanation}
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div
          style={{
            padding: '10px 12px',
            background: 'var(--kb-bg-raised)',
            border: '1px solid var(--kb-recall-amber)',
            borderRadius: 'var(--kb-radius)',
          }}
        >
          <strong className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-recall-amber)', letterSpacing: '0.04em' }}>
            YOU SAID
          </strong>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-primary)' }}>
            {youSaid || 'n/a'}
          </p>
        </div>

        <div
          style={{
            padding: '10px 12px',
            background: 'var(--kb-bg-raised)',
            border: '1px solid var(--kb-recall-ink)',
            borderRadius: 'var(--kb-radius)',
          }}
        >
          <strong className="kb-mono" style={{ fontSize: '10px', color: 'var(--kb-recall-ink)', letterSpacing: '0.04em' }}>
            BOOK SAYS
          </strong>
          <p style={{ margin: '4px 0 0', fontFamily: 'var(--kb-font-serif)', fontSize: 'var(--kb-text-quote)', color: 'var(--kb-text-primary)' }}>
            &ldquo;{bookSays}&rdquo;
          </p>
        </div>
      </div>

      {audioSliceUrl ? (
        <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <audio
            ref={audioRef}
            src={audioSliceUrl}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (el.duration > 0) setProgress((el.currentTime / el.duration) * 100);
            }}
            onEnded={() => {
              setPlaying(false);
              setProgress(0);
            }}
          />
          <Button variant="secondary" onClick={togglePlay} aria-label={playing ? 'Pause replay' : 'Play replay'}>
            {playing ? 'Pause' : 'Play'}
          </Button>
          <input
            type="range"
            min={0}
            max={100}
            value={progress}
            onChange={(e) => {
              const val = Number(e.target.value);
              setProgress(val);
              if (audioRef.current && audioRef.current.duration > 0) {
                audioRef.current.currentTime = (val / 100) * audioRef.current.duration;
              }
            }}
            aria-label="Replay scrubber"
            style={{ flex: 1, minHeight: '24px', padding: 0, accentColor: 'var(--kb-accent-primary)' }}
          />
        </div>
      ) : (
        <p style={{ margin: '10px 0 0', fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-muted)' }}>
          No audio slice attached for this typed recall check.
        </p>
      )}
    </Card>
  );
}
