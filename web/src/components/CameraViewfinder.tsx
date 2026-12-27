import { useRef, useState, type ChangeEvent } from 'react';
import type { BookLine } from '../../../packages/contracts/index.ts';
import { setActiveBook } from '../lib/activeBook.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { Button, HonestState, Toast } from './kit/index.tsx';

interface CaptureResult {
  bookId: string;
  title: string;
  source: string;
  quality: 'clean' | 'skewed' | 'low-text';
  warnings: string[];
  lineCount: number;
  lines?: BookLine[];
}

export function CameraViewfinder({
  open = false,
  onClose,
  onCaptured,
}: {
  open?: boolean;
  onClose?: () => void;
  onCaptured?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<'idle' | 'capturing' | 'ready' | 'error'>('idle');
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  if (!open) return null;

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
    <div className="kb-camera-modal" role="dialog" aria-modal="true" aria-label="Photo OCR">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <Button variant="secondary" onClick={onClose} aria-label="Close camera">
          Close
        </Button>
        <strong style={{ fontSize: 'var(--kb-text-heading)', color: 'var(--kb-text-primary)' }}>
          Photo OCR
        </strong>
        <span style={{ width: '68px' }} aria-hidden="true" />
      </div>

      <div className="kb-scan-frame">
        <span className="kb-scan-corner kb-scan-corner--tl" aria-hidden="true" />
        <span className="kb-scan-corner kb-scan-corner--tr" aria-hidden="true" />
        <span className="kb-scan-corner kb-scan-corner--bl" aria-hidden="true" />
        <span className="kb-scan-corner kb-scan-corner--br" aria-hidden="true" />

        <div style={{ width: '100%', maxWidth: '280px', textAlign: 'center' }}>
          {status === 'idle' ? (
            <p style={{ margin: 0, fontSize: 'var(--kb-text-body)', color: 'var(--kb-text-secondary)' }}>
              Align a book page inside the guides, then tap the shutter to scan with Sarvam Document AI.
            </p>
          ) : null}
          {status === 'capturing' ? (
            <HonestState status="loading" message="Reading page with Sarvam Document AI..." />
          ) : null}
          {status === 'error' && error ? (
            <HonestState status="error" message={error} onRetry={() => fileInputRef.current?.click()} />
          ) : null}
          {status === 'ready' && result ? (
            <div
              style={{
                padding: '12px',
                borderRadius: 'var(--kb-radius)',
                background: 'var(--kb-bg-raised)',
                border: '1px solid var(--kb-accent-primary)',
                textAlign: 'left',
                fontSize: 'var(--kb-text-body)',
              }}
            >
              <strong style={{ color: 'var(--kb-accent-primary)' }}>{result.title}</strong>
              <p className="kb-mono" style={{ margin: '4px 0 0', fontSize: 'var(--kb-text-mono)', color: 'var(--kb-text-secondary)' }}>
                {result.lineCount} lines · {result.quality} · {result.source}
              </p>
              {result.warnings.length > 0 ? (
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', color: 'var(--kb-state-warning)', fontSize: 'var(--kb-text-caption)' }}>
                  {result.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <input
        ref={fileInputRef}
        id="kb-camera-photo-input"
        name="cameraPhoto"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Capture book page photo"
        onChange={(e) => void onPhotoUpload(e)}
        style={{ display: 'none' }}
      />

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', paddingBottom: '12px' }}>
        <button
          type="button"
          className="kb-shutter-btn"
          disabled={status === 'capturing'}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Take photo for OCR"
        />
        <span style={{ fontSize: 'var(--kb-text-caption)', color: 'var(--kb-text-muted)' }}>
          {status === 'capturing' ? 'Scanning…' : 'Tap shutter to capture or choose image'}
        </span>
      </div>

      <Toast message={toast} />
    </div>
  );
}
