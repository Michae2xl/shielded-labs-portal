import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseNetworkStatus, SCAN_STATUS } from './network';
vi.mock('server-only', () => ({}));

// The explorer's answer on 2 Dec 2026 (UTC), with fields the portal does not show left in.
const status = (overrides: Record<string, unknown> = {}) => ({ ok: true, error: null, data: {
  network: 'Crosslink Feature Net', ticker: 'cTAZ', tipHeight: 216_307, finalHeight: 216_301, finalHash: '4b72', finalityGap: 6, crosslinkActive: true,
  bft: { available: true, height: 156_207, round: 0, step: 'Propose' }, strictQuorum: true, finalizers: { candidates: 28, active: 12 },
  activeStakeZats: 97_277_760_766_536, updatedAt: 1_796_171_173_181, ...overrides,
} });
function source(responses: unknown[]) {
  const fetch = vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async () => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify(next), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('Feature-net status', () => {
  it('reads the heights, the gap and the finalizers', () => {
    expect(parseNetworkStatus(status())).toEqual({
      network: 'Crosslink Feature Net', ticker: 'cTAZ', tipHeight: 216_307, finalHeight: 216_301, finalityGap: 6, crosslinkActive: true,
      activeFinalizers: 12, candidateFinalizers: 28, updatedAt: '2026-12-02T00:26:13.181Z',
    });
  });

  it('refuses an answer that is malformed or does not add up', () => {
    expect(() => parseNetworkStatus({ ok: false, data: null, error: 'down' })).toThrow();
    expect(() => parseNetworkStatus(status({ tipHeight: '216307' }))).toThrow();
    expect(() => parseNetworkStatus(status({ finalityGap: 7 }))).toThrow('finality gap');
    expect(() => parseNetworkStatus(status({ finalHeight: 216_308, finalityGap: 0 }))).toThrow();
    expect(() => parseNetworkStatus(status({ finalizers: { candidates: 3, active: 12 } }))).toThrow('finalizers');
  });
});

describe('Live feature-net reading', () => {
  it('asks the explorer once a minute, however many readers there are', async () => {
    const fetch = source([status(), status({ tipHeight: 216_310, finalityGap: 9 })]);
    const { getCrosslinkNetwork } = await import('./network-provider');
    const first = await getCrosslinkNetwork(1_000);
    expect(first).toMatchObject({ state: 'fetched', observedAt: '1970-01-01T00:00:01.000Z', source: SCAN_STATUS });
    expect((await getCrosslinkNetwork(30_000)).reading?.tipHeight).toBe(216_307);
    expect((await getCrosslinkNetwork(62_000)).reading?.tipHeight).toBe(216_310);
    expect(fetch.mock.calls.map(call => String(call[0]))).toEqual([SCAN_STATUS, SCAN_STATUS]);
  });

  it('keeps the last reading, marked as old, when the explorer stops answering', async () => {
    source([status(), new Error('offline'), { ok: true, data: {} }]);
    const { getCrosslinkNetwork } = await import('./network-provider');
    await getCrosslinkNetwork(1_000);
    const stale = await getCrosslinkNetwork(62_000);
    expect(stale.state).toBe('stale');
    expect(stale.reading?.tipHeight).toBe(216_307);
    expect(stale.observedAt).toBe('1970-01-01T00:00:01.000Z');
    expect((await getCrosslinkNetwork(123_000)).state).toBe('stale');
  });

  it('says it has no reading, and retries sooner, when the first attempt fails', async () => {
    const fetch = source([new Error('offline'), status()]);
    const { getCrosslinkNetwork } = await import('./network-provider');
    expect(await getCrosslinkNetwork(1_000)).toMatchObject({ state: 'unavailable', reading: null });
    expect((await getCrosslinkNetwork(5_000)).state).toBe('unavailable');
    expect((await getCrosslinkNetwork(17_000)).state).toBe('fetched');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
