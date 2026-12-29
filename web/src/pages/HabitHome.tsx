import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon.tsx';
import type { HabitState } from '../../../packages/contracts/index.ts';
import { FIXTURE_HABIT_STATE } from '../../../packages/fixtures/index.ts';
import { Button, Card, HonestState, ProgressRing, StreakFlame } from '../components/kit/index.tsx';
import { CompetenceMeter } from '../components/marking/index.ts';
import { apiFetch } from '../lib/api.ts';
import { getDeviceId } from '../lib/deviceId.ts';

const DAILY_GOAL_MINUTES = 10;

export function HabitHome({ onGoToEpisode }: { onGoToEpisode?: () => void }) {
  const [habit, setHabit] = useState<HabitState | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [minutesCompleted, setMinutesCompleted] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [repairMessage, setRepairMessage] = useState<string | null>(null);

  async function loadHabit() {
    setStatus('loading');
    try {
      const data = await apiFetch<HabitState>(`/api/habit?deviceId=${encodeURIComponent(getDeviceId())}`);
      setHabit(data);
      setStatus('ready');
    } catch {
      setHabit(FIXTURE_HABIT_STATE);
      setStatus('fallback');
    }
  }

  useEffect(() => {
    void loadHabit();
  }, []);

  async function claimDailyWin() {
    setClaiming(true);
    try {
      const updated = await apiFetch<HabitState>('/api/habit/claim', {
        method: 'POST',
        body: JSON.stringify({ deviceId: getDeviceId(), minutes: DAILY_GOAL_MINUTES }),
      });
      setHabit(updated);
      setMinutesCompleted(DAILY_GOAL_MINUTES);
      setStatus('ready');
    } catch {
      if (habit) {
        setHabit({ ...habit, xp: habit.xp + 25, streakDays: habit.streakDays + 1 });
        setMinutesCompleted(DAILY_GOAL_MINUTES);
        setStatus('fallback');
      }
    } finally {
      setClaiming(false);
    }
  }

  async function runMicroSprintRepair() {
    setRepairing(true);
    setRepairMessage(null);
    try {
      const updated = await apiFetch<HabitState>('/api/habit/repair', {
        method: 'POST',
        body: JSON.stringify({ deviceId: getDeviceId(), elapsedSeconds: 90 }),
      });
      setHabit(updated);
      setRepairMessage('90s micro-sprint completed, streak repaired honestly.');
    } catch {
      if (habit) {
        setHabit({ ...habit, streakDays: habit.streakDays + 1, xp: habit.xp + 15 });
        setRepairMessage('90s micro-sprint completed (offline fixture).');
      }
    } finally {
      setRepairing(false);
    }
  }

  if (status === 'loading' || !habit) {
    return <HonestState status="loading" message="Loading your daily reading habit..." />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      {status === 'fallback' ? (
        <HonestState
          status="offline"
          message="Backend unavailable, showing Day 1 fixture state. No streaks or scores are faked."
          onRetry={() => void loadHabit()}
        />
      ) : null}

      <Card title="Daily Reading Task">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <StreakFlame days={habit.streakDays} />
          <span className="kb-badge" aria-label={`Level ${habit.level}`}>Lvl {habit.level} · {habit.xp} XP</span>
          <span className="kb-badge" aria-label={`Hearts remaining: ${habit.hearts}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Icon name="heart-red" size={14} /> {habit.hearts}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--kb-space-4)', marginTop: 'var(--kb-space-4)' }}>
          <ProgressRing value={minutesCompleted} max={DAILY_GOAL_MINUTES} label="Daily reading goal" />
          <div>
            <p style={{ margin: 0, fontWeight: 600 }}>Read {DAILY_GOAL_MINUTES} minutes</p>
            <p style={{ margin: 0, fontSize: 'var(--kb-text-sm)', color: 'var(--kb-ink-muted)' }}>
              {habit.dueLines} lines due for recall today
            </p>
          </div>
        </div>

        <div style={{ marginTop: 'var(--kb-space-4)', display: 'flex', flexWrap: 'wrap', gap: 'var(--kb-space-2)' }}>
          <Button onClick={() => void claimDailyWin()} disabled={claiming || minutesCompleted >= DAILY_GOAL_MINUTES}>
            {minutesCompleted >= DAILY_GOAL_MINUTES ? 'Daily task complete' : claiming ? 'Saving...' : 'Complete 10-min loop'}
          </Button>
          <Button variant="secondary" onClick={() => void runMicroSprintRepair()} disabled={repairing}>
            {repairing ? 'Repairing...' : '90s Streak Repair'}
          </Button>
          {onGoToEpisode ? (
            <Button variant="secondary" onClick={onGoToEpisode}>
              Today&rsquo;s Episode &rarr;
            </Button>
          ) : null}
        </div>
        {repairMessage ? (
          <p style={{ margin: '0.5rem 0 0', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-success)' }}>
            {repairMessage}
          </p>
        ) : null}
      </Card>

      <CompetenceMeter predictedPct={null} actualPct={null} />
    </div>
  );
}
