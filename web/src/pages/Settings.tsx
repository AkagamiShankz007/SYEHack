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

import { getActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';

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
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  );
  const [queueCount, setQueueCount] = useState(() => getOfflineQueue().length);
  const [exportSessionId, setExportSessionId] = useState(() => {
    const active = getActiveBook();
    return active ? `${getDeviceId()}-${active.bookId}` : '';
  });
  const [exportStatus, setExportStatus] = useState<string | null>(null);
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

  function triggerDownload(filename: string, data: unknown) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function downloadSessionExport() {
    const id = exportSessionId.trim();
    if (!id) {
      setExportStatus('Enter a session ID first.');
      return;
    }
    setExportStatus(null);
    try {
      const res = await fetch(`${API_BASE}/api/export/${encodeURIComponent(id)}`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setExportStatus(err.error ?? `Export returned HTTP ${res.status}.`);
        return;
      }
      const data: unknown = await res.json();
      triggerDownload(`kitaab-band-${id}.json`, data);
      showToast('Session JSON downloaded');
    } catch {
      setExportStatus('Export server unreachable.');
    }
  }

  function downloadActiveBookExport() {
    const active = getActiveBook();
    if (!active) {
      setExportStatus('No active book loaded yet. Open or upload a book on Home first.');
      return;
    }
    setExportStatus(null);
    triggerDownload(`kitaab-band-${active.bookId}.json`, {
      exportedAt: new Date().toISOString(),
      book: active,
    });
    showToast(`Downloaded ${active.title}`);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--kb-space-4)' }}>
      <Card title="Appearance">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-secondary)' }}>
            Theme: <strong style={{ color: 'var(--kb-text-primary)' }}>{theme === 'dark' ? 'Dark' : 'Light'}</strong>
          </span>
          <Button
            variant="secondary"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark';
              setTheme(next);
              document.documentElement.setAttribute('data-theme', next);
              localStorage.setItem('kb-theme', next);
              showToast(`Switched to ${next} mode`);
            }}
          >
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </Button>
        </div>
      </Card>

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
        <label
          htmlFor="kb-export-session-id"
          style={{ display: 'block', fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)', marginBottom: '0.25rem' }}
        >
          Session ID
        </label>
        <input
          id="kb-export-session-id"
          name="exportSessionId"
          type="text"
          value={exportSessionId}
          onChange={(e) => setExportSessionId(e.target.value)}
          placeholder="sess-..."
          style={{
            width: '100%',
            minHeight: '44px',
            padding: '0.5rem 0.75rem',
            borderRadius: 'var(--kb-radius)',
            border: '1px solid var(--kb-border)',
            background: 'var(--kb-paper)',
            color: 'var(--kb-ink)',
            boxSizing: 'border-box',
            marginBottom: '0.5rem',
          }}
        />
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button onClick={() => void downloadSessionExport()}>
            Download session JSON
          </Button>
          <Button variant="secondary" onClick={downloadActiveBookExport}>
            Export active book JSON
          </Button>
        </div>
        {exportStatus ? (
          <div style={{ marginTop: '0.5rem' }}>
            <HonestState status="error" message={exportStatus} />
          </div>
        ) : null}
      </Card>

      <Toast message={toast} />
    </div>
  );
}
