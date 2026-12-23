import { afterEach, expect, it, vi } from 'vitest';
import { createTurnoutStore } from './use-turnout-store';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shares the visible poll refresh, keeps its last observation on failure and stops when unsubscribed', async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { setInterval, clearInterval });
  const read = vi.fn()
    .mockResolvedValueOnce(Response.json({ ballots: 2 }))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ ballots: 3 }));
  vi.stubGlobal('fetch', read);
  const store = createTurnoutStore<{ ballots: number }>('/api/shielded-preview/turnout?poll=sapling-pause');
  const leaveResults = store.subscribe(vi.fn());
  const leaveCards = store.subscribe(vi.fn());
  await vi.advanceTimersByTimeAsync(59_999);
  expect(read).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot()).toEqual({ snapshot: { ballots: 2 }, failed: false });
  await vi.advanceTimersByTimeAsync(1);
  expect(store.getSnapshot()).toEqual({ snapshot: { ballots: 2 }, failed: true });
  doc.visibilityState = 'hidden';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(read).toHaveBeenCalledTimes(2);
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(store.getSnapshot()).toEqual({ snapshot: { ballots: 3 }, failed: false });
  leaveResults();
  leaveCards();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(read).toHaveBeenCalledTimes(3);
});
