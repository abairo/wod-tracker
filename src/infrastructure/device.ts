export function download(filename: string, value: string, type: string): void {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    if (document.visibilityState === 'visible' && navigator.wakeLock) {
      return await navigator.wakeLock.request('screen');
    }
  } catch {
    // The OS or browser may decline a wake lock.
  }
  return null;
}

export function vibrate(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}
