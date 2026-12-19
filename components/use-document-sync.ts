'use client';

import { useEffect, useState } from 'react';

// A changed editor snapshot cancels the previous effect. Even a response that
// arrives after the user started typing or switched months cannot apply itself.
type Check = () => Promise<(() => void) | undefined>;
export function useDocumentSync(check: Check, enabled: boolean) {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    return watchDocuments(check, setOffline);
  }, [check, enabled]);
  return offline ? 'Live updates paused. Retrying…' : '';
}

export function watchDocuments(
  check: Check,
  setOffline: (offline: boolean) => void,
) {
  let cancelled = false;
  let running = false;
  async function poll() {
    if (running || document.hidden || cancelled) return;
    running = true;
    try {
      const apply = await check();
      if (!cancelled) {
        apply?.();
        setOffline(false);
      }
    } catch {
      if (!cancelled) setOffline(true);
    } finally {
      running = false;
    }
  }
  const timer = window.setInterval(poll, 5000);
  document.addEventListener('visibilitychange', poll);
  window.addEventListener('online', poll);
  return () => {
    cancelled = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', poll);
    window.removeEventListener('online', poll);
  };
}
