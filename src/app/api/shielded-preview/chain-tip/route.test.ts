import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const blockchair = { data: { best_block_height: 3698475, best_block_time: '2026-12-21 00:58:01' } };
const zecblock = { data: [{ height: '3698475', timestamp: '1797814681' }], meta: {} };

function stubFetch(handler: (url: string) => Response) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => handler(String(input)));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe('chain tip', () => {
  it('reads the tip from Blockchair', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    const fetch = stubFetch(() => Response.json(blockchair));
    const response = await GET();
    expect(await response.json()).toEqual({ height: 3698475, time: '2026-12-21T00:58:01.000Z' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('falls back to ZecBlock when Blockchair fails', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    const fetch = stubFetch(url => url.includes('blockchair') ? new Response(null, { status: 430 }) : Response.json(zecblock));
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ height: 3698475, time: '2026-12-21T00:58:01.000Z' });
    expect(fetch.mock.calls.map(call => String(call[0]))).toEqual(['https://api.blockchair.com/zcash/stats', 'https://api.zecblock.com/v1/blocks?limit=1']);
  });
  it('reports the tip unavailable when both sources fail', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    stubFetch(url => url.includes('blockchair') ? new Response(null, { status: 503 }) : Response.json({ data: [] }));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
