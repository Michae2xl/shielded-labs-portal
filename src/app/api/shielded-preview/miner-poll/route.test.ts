import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

vi.mock('server-only', () => ({}));
const endpoint = 'http://localhost/api/shielded-preview/miner-poll';
const archive = readFileSync(new URL('../../../../lib/shielded-preview/poll-result/fixtures/miner-poll-provisional.html', import.meta.url), 'utf8');
const sapling = readFileSync(new URL('../../../../lib/shielded-preview/miner-poll/fixtures/sapling-upcoming.html', import.meta.url), 'utf8');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('miner poll route', () => {
  it('checks access and the poll identifier before contacting a source', async () => {
    vi.stubGlobal('fetch', vi.fn());
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '');
    expect((await GET(new Request(endpoint))).status).toBe(404);
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    expect((await GET(new Request(endpoint + '?poll=invalid'))).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the legacy endpoint on the NU7.1 archive and isolates the current tally', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async input => {
      if (input === 'https://upbqdn.github.io/miner-poll/tally/nu7-1.html') return new Response(archive);
      if (input === 'https://miner-poll.zfnd.org/') return new Response(sapling);
      throw new Error('Unrecognized tally URL');
    }));
    for (const query of ['', '?poll=nu7-1']) {
      const result = await GET(new Request(endpoint + query));
      expect(await result.json()).toMatchObject({ phase: 'counting', tallied: 38325 });
    }
    const current = await GET(new Request(endpoint + '?poll=sapling-pause'));
    expect(await current.json()).toMatchObject({ phase: 'upcoming', tallied: 0, withBallot: 0 });
  });

  it('never uses the other election as a fallback or caches an invalid result', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(archive)).mockResolvedValueOnce(new Response(sapling)));
    for (const query of ['?poll=sapling-pause', '?poll=nu7-1']) {
      const response = await GET(new Request(endpoint + query));
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });
});
