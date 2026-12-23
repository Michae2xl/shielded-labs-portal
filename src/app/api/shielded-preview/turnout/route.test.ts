import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
vi.mock('server-only', () => ({}));
const url = 'http://localhost/api/shielded-preview/turnout';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});
describe('turnout route', () => {
  it('keeps the same local portal access boundary', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '');
    const { GET } = await import('./route');
    expect((await GET(new Request(url))).status).toBe(404);
    expect((await GET(new Request(url + '?poll=sapling-pause'))).status).toBe(404);
  });
  it('returns the snapshot without caching it in the browser', async () => {
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    const { GET } = await import('./route');
    const response = await GET(new Request(url));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    const body = await response.json();
    expect(body.bodies.map((b: { name: string; state: string }) => [b.name, b.state])).toEqual([
      ['Coinholders', 'unavailable'],
      ['ZCAP', 'recorded'],
      ['Zcash Brasil', 'unavailable'],
      ['ZecHub', 'unavailable'],
      ['Zcash Engineering Caucus', 'unavailable'],
      ['Zcash Español', 'recorded'],
    ]);
  });
  it('returns only aggregate readings for the registered Sapling elections', async () => {
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-23T20:15:00Z');
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    const brasil = '2606a848-f5a1-4282-8676-0615a9f4636e';
    const hub = 'bada510d-c495-4df6-88f1-c9b1ce8a131d';
    const engineers = '78f17a76-896b-4ec2-8a9f-6bb0235d1498';
    const fetcher = vi.fn<typeof fetch>(async input => {
      const { pathname } = new URL(String(input));
      if (pathname.includes(engineers)) return new Response(null, { status: 503 });
      if (pathname.endsWith('/voters/')) return Response.json([{ uuid: 'member' }, { uuid: 'other' }]);
      if (pathname.endsWith('/result')) return Response.json([[0, 1, 0]]);
      if (!pathname.endsWith('/ballots/')) return Response.json({ questions: [{ max: 1, answers: ['Sem data fixa.', 'Apoio: agendar a pausa', 'Não definir nenhuma política.'] }] });
      return Response.json(pathname.includes(brasil) ? [{ voter_uuid: 'member', cast_at: '2026-12-23 20:08:00' }, { voter_uuid: 'member', cast_at: '2026-12-23 20:09:00' }] : []);
    });
    vi.stubGlobal('fetch', fetcher);
    const { GET } = await import('./route');
    expect((await GET(new Request(url + '?poll=unknown'))).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    const response = await GET(new Request(url + '?poll=sapling-pause'));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    const snapshot: TurnoutSnapshot = await response.json();
    expect(snapshot.round).toBe('Sapling pause poll');
    expect(snapshot.result).toBeUndefined();
    expect(snapshot.bodies.map(b => [b.id, b.state, b.value, b.eligible, b.releasedCounts])).toEqual([
      [brasil, 'live', 1, 2, undefined], [hub, 'live', 0, 2, undefined], [engineers, 'unavailable', null, null, undefined],
    ]);
    expect(snapshot.bodies[0].series.at(-1)).toEqual({ at: '2026-12-23T20:09:00.000Z', value: 1 });
    expect(JSON.stringify(snapshot)).not.toContain('voter_uuid');
    expect(JSON.stringify(snapshot)).not.toContain('member');
    expect(new Set(fetcher.mock.calls.map(([input]) => String(input)))).toEqual(new Set(
      [brasil, hub, engineers].flatMap(id => ['ballots/', 'voters/?limit=500'].map(path => 'https://vote.heliosvoting.org/helios/elections/' + id + '/' + path)),
    ));
    vi.setSystemTime('2027-01-05T23:59:00Z');
    const afterClose: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    // Match the Brazilian wording in its own ballot order. Suppress a tally greater than observed turnout.
    expect(afterClose.bodies.map(body => body.releasedCounts)).toEqual([[1, 0, 0], undefined, undefined]);
  });
});
