/**
 * Global active audio registry so switching screens/tabs immediately stops
 * any playing or about-to-play narration audio across the whole app.
 */

const activeElements = new Set<HTMLAudioElement>();
let activeStopCallbacks = new Set<() => void>();

export function registerActiveAudio(el: HTMLAudioElement): () => void {
  activeElements.add(el);
  return () => {
    activeElements.delete(el);
  };
}

export function registerAudioStopListener(fn: () => void): () => void {
  activeStopCallbacks.add(fn);
  return () => {
    activeStopCallbacks.delete(fn);
  };
}

export function stopAllAppAudio(): void {
  for (const fn of activeStopCallbacks) {
    try {
      fn();
    } catch {
      // Ignore listener errors.
    }
  }
  for (const el of activeElements) {
    try {
      el.pause();
      el.currentTime = 0;
      el.src = '';
    } catch {
      // Ignore element teardown errors.
    }
  }
  activeElements.clear();
}
