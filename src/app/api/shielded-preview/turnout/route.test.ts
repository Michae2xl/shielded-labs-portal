import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { SAPLING_COINHOLDERS } from '@/lib/shielded-preview/governance-polls';
import { SIV_POLLS, ZCAP_HISTORY_URL, sivCountUrl } from '@/lib/shielded-preview/poll-turnout/siv-history';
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
    const chain = 'https://prod.vote-chain-primary.valargroup.org/shielded-vote/v1/';
    const round = SAPLING_COINHOLDERS.round;
    const zcap = SIV_POLLS['sapling-pause'];
    const history = new URL(zcap.file, ZCAP_HISTORY_URL).href;
    const choices = ['No fixed date. Pause only if needed.', 'Support: Schedule the pause for January 12th.', 'Do not set any policy. Defer.'];
    const vote_round_id = Buffer.from(round, 'hex').toString('base64');
    const fetcher = vi.fn<typeof fetch>(async input => {
      if (String(input) === history) return Response.json({ version: 1, electionId: zcap.electionId, observations: [
        { at: '2026-12-23T20:05:00Z', ballots: 1, method: 'api' },
      ] });
      if (String(input) === sivCountUrl(zcap.electionId)) return Response.json({ num_votes: 3, num_invalidated_votes: 1, num_pending_votes: 2 });
      if (String(input).endsWith(zcap.electionId + '/info')) return Response.json({
        has_decrypted_votes: true, ballot_design: [{ id: 'vote', type: 'choose-only-one', options: choices.map(name => ({ name })) }],
      });
      if (String(input).endsWith(zcap.electionId + '/decrypted-votes')) return Response.json(choices.map(name => ({ vote: name })));
      if (String(input) === chain + 'vote-summary/' + round) return Response.json({
        vote_round_id, status: Date.now() >= Date.parse(SAPLING_COINHOLDERS.closesAt) ? 3 : 1,
        proposals: [{ id: 1, options: [
          { index: 2, label: 'Do not set any policy', ballot_count: 1, total_value: 0 },
          { index: 1, label: 'No fixed date', ballot_count: 2, total_value: 16 },
          { index: 0, label: 'Support', ballot_count: 3, total_value: 40 },
        ] }],
      });
      if (String(input) === chain + 'tally-results/' + round) return Response.json({
        results: [40, 16, 0].map((total_value, vote_decision) => ({ vote_round_id, proposal_id: 1, vote_decision, total_value })),
      });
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
    expect(snapshot.coinholder?.data).toEqual({ shares: 6, weights: null });
    expect(snapshot.bodies.map(b => [b.id, b.state, b.value, b.eligible, b.releasedCounts])).toEqual([
      [zcap.electionId, 'live', 3, null, undefined],
      [brasil, 'live', 1, 2, undefined], [hub, 'live', 0, 2, undefined], [engineers, 'unavailable', null, null, undefined],
    ]);
    expect(snapshot.bodies[0].series.at(-1)).toEqual({ at: '2026-12-23T20:15:00.000Z', value: 3 });
    expect(snapshot.bodies[1].series.at(-1)).toEqual({ at: '2026-12-23T20:09:00.000Z', value: 1 });
    expect(JSON.stringify(snapshot)).not.toContain('voter_uuid');
    expect(JSON.stringify(snapshot)).not.toContain('member');
    expect(new Set(fetcher.mock.calls.map(([input]) => String(input)))).toEqual(new Set([
      chain + 'vote-summary/' + round,
      history, sivCountUrl(zcap.electionId),
      ...[brasil, hub, engineers].flatMap(id => ['ballots/', 'voters/?limit=500'].map(path => 'https://vote.heliosvoting.org/helios/elections/' + id + '/' + path)),
    ]));
    vi.setSystemTime(SAPLING_COINHOLDERS.closesAt);
    const coinholdersClosed: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    expect(coinholdersClosed.coinholder?.data).toEqual({ shares: 6, weights: [5, 2, 0] });
    expect(coinholdersClosed.bodies.every(body => body.releasedCounts === undefined)).toBe(true);
    vi.setSystemTime('2027-01-05T23:59:00Z');
    const afterClose: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    // Match the Brazilian wording in its own ballot order. Suppress a tally greater than observed turnout.
    expect(afterClose.bodies.map(body => body.releasedCounts)).toEqual([[1, 1, 1], [1, 0, 0], undefined, undefined]);
  });
});
