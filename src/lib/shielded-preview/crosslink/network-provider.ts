import 'server-only';
import { parseNetworkStatus, SCAN_STATUS, type NetworkSource } from './network';

// One reading a minute for every visitor together, so the portal adds a single request a minute to the explorer.
const TTL = 60_000;
// Without any reading yet, a failed attempt is retried sooner.
const RETRY = 15_000;

let cache: NetworkSource = { state: 'unavailable', observedAt: null, reading: null, source: SCAN_STATUS };
let refreshedAt = -Infinity;
let pending: Promise<NetworkSource> | undefined;

async function refresh(now: number): Promise<NetworkSource> {
  try {
    const response = await fetch(SCAN_STATUS, { cache: 'no-store', signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json', 'User-Agent': 'Shielded-Labs-Portal' } });
    if (!response.ok) throw new Error('Feature-net status unavailable');
    cache = { state: 'fetched', observedAt: new Date(now).toISOString(), reading: parseNetworkStatus(await response.json()), source: SCAN_STATUS };
  } catch {
    // The last good reading is kept and marked as old; the page says so instead of showing nothing.
    cache = { ...cache, state: cache.reading ? 'stale' : 'unavailable' };
    refreshedAt = cache.reading ? now : now - TTL + RETRY;
    return cache;
  }
  refreshedAt = now;
  return cache;
}

export async function getCrosslinkNetwork(now = Date.now()): Promise<NetworkSource> {
  if (now - refreshedAt < TTL) return cache;
  pending ??= refresh(now).finally(() => { pending = undefined; });
  return pending;
}
