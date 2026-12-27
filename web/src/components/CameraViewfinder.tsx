import { useState, type ChangeEvent } from 'react';
import { Card, HonestState, Toast } from './kit/index.tsx';
import { setActiveBook } from '../lib/activeBook.ts';
import type { BookLine } from '../../../packages/contracts/index.ts';

import { API_BASE } from '../lib/apiBase.ts';

interface CaptureResult {
  bookId: string;
  title: string;
  source: string;
  quality: 'clean' | 'skewed' | 'low-text';
  warnings: string[];
  lineCount: number;
  lines?: BookLine[];
}

/**
 * F7 Camera OCR UI — uploads a book page photograph to Sarvam Document AI (Vision)
 * and segments the extracted text into lossless lines.
 */
export function CameraViewfinder({ onCaptured }: { onCaptured?: () => void } = {}) {
  const [status, setStatus] = useState<'idle' | 'capturing' | 'ready' | 'error'>('idle');
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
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
      if (data.bookId && data.title && Array.isArray(data.lines) && data.lines.length > 0) {
        setActiveBook({
          bookId: data.bookId,
          title: data.title,
          lines: data.lines,
        });
      }
      setStatus('ready');
      onCaptured?.();
      showToast(`${data.lineCount} lines extracted — open Reader tab`);
    } catch (err) {
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Capture endpoint unreachable.');
    }
  }

  return (
    <Card title="Camera OCR & Viewfinder (F7)">
      <p style={{ marginTop: 0, fontSize: 'var(--kb-text-xs)', color: 'var(--kb-ink-muted)' }}>
        Take or choose a photo of a book page to extract text with Sarvam Document AI (Vision).
      </p>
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
        {status === 'capturing' && (
          <HonestState status="loading" message="Reading page with Sarvam Document AI..." />
        )}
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
