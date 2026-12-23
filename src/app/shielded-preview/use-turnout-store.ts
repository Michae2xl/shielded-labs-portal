'use client';

import { useSyncExternalStore } from 'react';

type Snapshot<T> = { snapshot: T | null; failed: boolean };
const EMPTY = { snapshot: null, failed: false };
const empty = () => EMPTY;

/** Views of the same poll share a request. Hidden or unmounted views stop refreshing. */
export function createTurnoutStore<T>(url: string) {
  let current: Snapshot<T> = EMPTY;
  const listeners = new Set<() => void>();
  let timer: number;
  let pending: AbortController | null = null;

  async function load() {
    if (pending || document.visibilityState !== 'visible') return;
    const request = new AbortController();
    pending = request;
    try {
      const response = await fetch(url, { cache: 'no-store', signal: request.signal });
      if (!response.ok) throw new Error('Turnout unavailable');
      const snapshot: T = await response.json();
      if (!request.signal.aborted) current = { snapshot, failed: false };
    } catch {
      if (!request.signal.aborted) current = { ...current, failed: true };
    } finally {
      if (pending === request) {
        pending = null;
        listeners.forEach(notify => notify());
      }
    }
  }

  function subscribe(notify: () => void) {
    listeners.add(notify);
    if (listeners.size === 1) {
      void load();
      timer = window.setInterval(load, 60_000);
      document.addEventListener('visibilitychange', load);
    }
    return () => {
      listeners.delete(notify);
      if (listeners.size === 0) {
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', load);
        pending?.abort();
        pending = null;
      }
    };
  }
  return { subscribe, getSnapshot: () => current };
}

export function useTurnoutStore<T>(store: ReturnType<typeof createTurnoutStore<T>>) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, empty);
}
