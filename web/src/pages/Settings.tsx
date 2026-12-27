import { useState } from 'react';
import { Button, Card, HonestState, Toast } from '../components/kit/index.tsx';
import {
  SUPPORTED_UI_LANGS,
  VOICE_PROFILES,
  switchLanguageAndVoice,
  type UiLang,
} from '../i18n/catalogue.ts';
import {
  clearOfflineQueue,
  flushOfflineQueue,
  getOfflineQueue,
} from '../lib/offlineQueue.ts';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

/**
 * Akhilesh's Settings screen:
 * - 8-language UI & Bulbul v4 voice selector (F11)
 * - Hinglish / Mayura transliteration toggle (F10)
 * - Offline IndexedDB queue sync & clear (F48)
 * - Export session link (F52)
 */
export function Settings() {
  const [lang, setLang] = useState<UiLang>('en');
  const [hinglishOn, setHinglishOn] = useState(false);
  const [queueCount, setQueueCount] = useState(() => getOfflineQueue().length);
  const [toast, setToast] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  }

  async function syncOffline() {
    const res = await flushOfflineQueue(API_BASE);
    setQueueCount(res.remaining);
    setStatusMsg(`Synced ${res.flushed} queued item(s); ${res.remaining} remaining.`);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Language & Bulbul v4 voice (F11)">
        <label
          htmlFor="kb-settings-lang"
          style={{ display: 'block', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginBottom: '0.25rem' }}
        >
          UI language & default narrator
        </label>
        <select
          id="kb-settings-lang"
          name="settingsLang"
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
              {VOICE_PROFILES[code].label} — {VOICE_PROFILES[code].bulbulVoiceId}
            </option>
          ))}
        </select>
      </Card>

      <Card title="Hinglish / transliteration (F10 · Mayura)">
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
          <input
            id="kb-settings-hinglish"
            name="hinglishToggle"
            type="checkbox"
            checked={hinglishOn}
            onChange={(e) => {
              setHinglishOn(e.target.checked);
              showToast(e.target.checked ? 'Mayura Hinglish enabled' : 'Original script mode');
            }}
          />
          <span style={{ fontSize: 'var(--kb-text-sm)' }}>
            Enable Mayura code-mixed Hinglish transliteration
          </span>
        </label>
      </Card>

      <Card title="Offline queue (F48 · IndexedDB)">
        <p style={{ marginTop: 0, fontSize: 'var(--kb-text-sm)' }}>
          Pending offline items: <strong>{queueCount}</strong>
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button variant="secondary" onClick={() => void syncOffline()}>
            Sync queued marks
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              clearOfflineQueue();
              setQueueCount(0);
              showToast('Offline queue cleared');
            }}
          >
            Clear queue
          </Button>
        </div>
        {statusMsg ? <div style={{ marginTop: '0.5rem' }}><HonestState status="empty" message={statusMsg} /></div> : null}
      </Card>

      <Card title="Session export (F52)">
        <p style={{ margin: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
          Export any session bundle from <code>GET /api/export/:sessionId</code>.
        </p>
      </Card>

      <Toast message={toast} />
    </div>
  );
}
