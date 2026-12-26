import { useState, type ChangeEvent } from 'react';
import { Button, Card, HonestState, Toast } from './kit/index.tsx';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

interface CaptureResult {
  bookId: string;
  title: string;
  source: string;
  quality: 'clean' | 'skewed' | 'low-text';
  warnings: string[];
  lineCount: number;
}

/**
 * F7 / F8 Camera Viewfinder UI — honest capture states using Arjun's design system.
 */
export function CameraViewfinder() {
  const [status, setStatus] = useState<'idle' | 'capturing' | 'ready' | 'error'>('idle');
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }

  async function captureFixture(fixtureId: 'clean-page' | 'skewed-page') {
    setStatus('capturing');
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/capture/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fixtureId }),
      });
      const data = (await res.json()) as CaptureResult & { error?: string };
      if (!res.ok) {
        setStatus('error');
        setError(data.error ?? 'OCR capture failed');
        return;
      }
      setResult(data);
      setStatus('ready');
      showToast(`${data.quality.toUpperCase()} · ${data.lineCount} lines`);
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Capture endpoint unreachable.');
    }
  }

  async function onPhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setStatus('capturing');
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const res = await fetch(`${API_BASE}/api/capture/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: btoa(binary),
          filename: file.name,
          mimeType: file.type || 'image/jpeg',
          title: file.name,
        }),
      });
      const data = (await res.json()) as CaptureResult & { error?: string };
      if (!res.ok) {
        setStatus('error');
        setError(data.error ?? 'Sarvam Document AI capture failed');
        return;
      }
      setResult(data);
      setStatus('ready');
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Capture endpoint unreachable.');
    }
  }

  return (
    <Card title="Camera OCR & Viewfinder (F7)">
      <p style={{ marginTop: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
        Uses Sarvam Document AI (Vision) when configured on the server. Test cleanly with page fixtures below:
      </p>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
        <Button variant="secondary" onClick={() => void captureFixture('clean-page')}>
          Clean page fixture
        </Button>
        <Button variant="secondary" onClick={() => void captureFixture('skewed-page')}>
          Skewed page fixture
        </Button>
      </div>
      <input
        id="kb-camera-photo-input"
        name="cameraPhoto"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Capture book page photo"
        onChange={onPhotoUpload}
      />

      <div style={{ marginTop: '0.75rem' }}>
        {status === 'capturing' && <HonestState status="loading" message="Segmenting captured page..." />}
        {status === 'error' && error && <HonestState status="error" message={error} />}
        {status === 'ready' && result && (
          <div style={{ fontSize: 'var(--kb-text-sm)' }}>
            <strong>{result.title}</strong> · {result.lineCount} lines · quality:{' '}
            <code>{result.quality}</code> ({result.source})
            {result.warnings.length > 0 ? (
              <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.2rem', color: 'var(--kb-ink-muted)' }}>
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </div>
      <Toast message={toast} />
    </Card>
  );
}
