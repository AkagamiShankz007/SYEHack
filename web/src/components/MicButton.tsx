import { Button } from './kit/index.tsx';

export type MicState = 'idle' | 'listening' | 'marking' | 'revealed' | 'denied' | 'error';

export function MicButton({
  state,
  level = 0,
  onStart,
  onStop,
  disabled = false,
}: {
  state: MicState;
  level?: number;
  onStart: () => void;
  onStop: () => void;
  disabled?: boolean;
}) {
  const listening = state === 'listening';
  const clamped = Math.min(1, Math.max(0, level));

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
      <Button
        variant={listening ? 'primary' : 'secondary'}
        disabled={disabled || state === 'marking'}
        onClick={listening ? onStop : onStart}
        aria-label={listening ? 'Stop recording recall' : 'Start speaking recall'}
      >
        {listening ? 'Stop & score' : state === 'marking' ? 'Scoring…' : 'Speak recall'}
      </Button>
      {listening ? (
        <span
          aria-label="Microphone level"
          style={{
            display: 'inline-block',
            width: '48px',
            height: '8px',
            borderRadius: '999px',
            background: 'var(--kb-bg-overlay)',
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              display: 'block',
              height: '100%',
              width: `${Math.max(12, Math.round(clamped * 100))}%`,
              background: 'var(--kb-accent-primary)',
            }}
          />
        </span>
      ) : null}
    </div>
  );
}
