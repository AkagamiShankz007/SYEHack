/**
 * Screen Wake Lock helper so the phone screen stays awake while reading or listening.
 * Safe no-op on browsers/WebViews that do not support the Wake Lock API.
 */

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

let activeSentinel: WakeLockSentinelLike | null = null;
let wantWakeLock = false;

export async function acquireWakeLock(): Promise<void> {
  wantWakeLock = true;
  if (typeof navigator === 'undefined') return;
  const nav = navigator as unknown as NavigatorWithWakeLock;
  if (!nav.wakeLock?.request) return;
  if (activeSentinel && !activeSentinel.released) return;
  try {
    activeSentinel = await nav.wakeLock.request('screen');
  } catch {
    // Permission denied, low battery, or unsupported WebView — fail silently.
    activeSentinel = null;
  }
}

export function releaseWakeLock(): void {
  wantWakeLock = false;
  if (activeSentinel && !activeSentinel.released) {
    void activeSentinel.release().catch(() => {});
  }
  activeSentinel = null;
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wantWakeLock) {
      void acquireWakeLock();
    }
  });
}
