'use client';

import { useEffect, useRef, useState } from 'react';

type Check = () => Promise<(() => void) | undefined>;
type Snapshot = {
  check: Check;
  enabled: boolean;
  known: (token: string) => boolean;
};

export function useDocumentSync(scope: string, snapshot: Snapshot) {
  const [offline, setOffline] = useState(false);
  const active = useRef<ReturnType<typeof watchDocuments> | null>(null);
  useEffect(() => {
    if (!scope) return;
    const watcher = watchDocuments(scope, setOffline);
    active.current = watcher;
    return () => {
      active.current = null;
      watcher.stop();
    };
  }, [scope]);
  useEffect(() => {
    active.current?.update(snapshot);
  }, [snapshot]);
  return scope && offline ? 'Live updates paused. Retrying…' : '';
}

// Keep the same connection through typing and autosave. Queue notifications
// while dirty and discard echoes once a successful save supplies its revision.
export function watchDocuments(
  scope: string,
  setOffline: (offline: boolean) => void,
) {
  let source: EventSource | undefined;
  let snapshot: Snapshot | undefined;
  let running = false,
    stopped = false,
    connected = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let retry = 1000;
  const pending = new Set<string>();
  function schedule(delay = 150) {
    if (
      stopped ||
      !connected ||
      !snapshot?.enabled ||
      running ||
      timer ||
      !pending.size
    )
      return;
    timer = setTimeout(flush, delay);
  }
  async function flush() {
    timer = undefined;
    const current = snapshot;
    if (!current?.enabled || !connected || stopped || running) return;
    const needed = Array.from(pending).some(
      (token) => token === 'refresh' || !current.known(token),
    );
    pending.clear();
    if (!needed) return;
    running = true;
    try {
      const apply = await current.check();
      if (stopped) return;
      if (current.check !== snapshot?.check || !snapshot.enabled || !connected)
        pending.add('refresh');
      else apply?.();
      retry = 1000;
      if (connected) setOffline(false);
    } catch {
      if (!stopped) {
        pending.add('refresh');
        setOffline(true);
        retry = Math.min(60000, retry * 2);
      }
    } finally {
      running = false;
      schedule(retry === 1000 ? 150 : retry);
    }
  }
  function disconnect() {
    connected = false;
    source?.close();
    source = undefined;
    clearTimeout(reconnect);
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }
  function connect() {
    if (stopped || document.hidden || navigator.onLine === false) {
      disconnect();
      return;
    }
    if (source) return;
    const stream = new EventSource('/api/document-events?' + scope);
    source = stream;
    stream.onmessage = ({ data }) => {
      if (source !== stream) return;
      if (data === 'paused') {
        connected = false;
        setOffline(true);
        return;
      }
      if (data === 'ready') {
        // A single version check covers the load/subscribe gap and reconnects.
        connected = true;
        setOffline(false);
        pending.clear();
        pending.add('refresh');
      } else if (!pending.has('refresh')) {
        pending.add(data);
        if (pending.size > 100) {
          pending.clear();
          pending.add('refresh');
        }
      }
      schedule();
    };
    stream.onerror = () => {
      if (source !== stream) return;
      setOffline(true);
      connected = false;
      // EventSource retries transient failures itself. A rejected request closes it.
      if (stream.readyState === EventSource.CLOSED) {
        disconnect();
        reconnect = setTimeout(connect, 30000);
      }
    };
  }
  function offline() {
    disconnect();
    setOffline(true);
  }
  connect();
  document.addEventListener('visibilitychange', connect);
  window.addEventListener('online', connect);
  window.addEventListener('offline', offline);
  window.addEventListener('pagehide', disconnect);
  window.addEventListener('pageshow', connect);
  return {
    update(next: Snapshot) {
      snapshot = next;
      schedule();
    },
    stop() {
      stopped = true;
      disconnect();
      document.removeEventListener('visibilitychange', connect);
      window.removeEventListener('online', connect);
      window.removeEventListener('offline', offline);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('pageshow', connect);
    },
  };
}
