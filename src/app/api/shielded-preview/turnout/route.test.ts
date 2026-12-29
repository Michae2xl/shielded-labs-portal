import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAPLING_QUEUE_SERVERS, type TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { dailyNew } from '@/lib/shielded-preview/poll-turnout/view';
import { announcedAuditGroups } from '@/lib/shielded-preview/poll-result/announced-verification';
import { POLLS, SAPLING_COINHOLDERS } from '@/lib/shielded-preview/governance-polls';
import { CAST_EVENTS, statusUrl, txSearchUrl } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { queueSummaryUrl } from '@/lib/shielded-preview/poll-turnout/share-queue';
import { txSearch } from '@/lib/shielded-preview/poll-turnout/test-chain';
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
  it('distinguishes a missing reading from a dated cast checkpoint on a Sapling cold start', async () => {
    vi.useFakeTimers();
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    vi.setSystemTime('2026-12-23T20:15:00Z');
    const { GET } = await import('./route');
    const read = async (): Promise<TurnoutSnapshot> => (await GET(new Request(url + '?poll=sapling-pause'))).json();
    const before = await read();
    expect(before.casts?.data).toBeNull();
    expect(before.miners).toMatchObject({ state: 'unavailable', data: null });
    vi.setSystemTime('2026-12-23T22:00:00Z');
    const later = await read();
    expect(later.casts).toEqual({
      state: 'stale', observedAt: '2026-12-23T21:39:46.455Z', data: { height: 13185977, questions: { 1: 2 } },
    });
    expect(later.queue?.data).toBeNull();
    expect(later.coinholder?.data).toBeNull();
    expect(later.questions[0].shares).toBeNull();
  });
  it('caches verified zeroes and labels a previous miner reading when the source changes elections', async () => {
    const html = readFileSync(new URL('../../../../lib/shielded-preview/miner-poll/fixtures/sapling-upcoming.html', import.meta.url), 'utf8');
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-24T21:04:00Z');
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async input => {
      if (String(input) !== 'https://miner-poll.zfnd.org/') throw new Error('offline');
      return new Response(++calls === 1 ? html : html.replace('sapling-pause', 'nu7-1'));
    }));
    const { GET } = await import('./route');
    const read = async (): Promise<TurnoutSnapshot> => (await GET(new Request(url + '?poll=sapling-pause'))).json();
    const live = await read();
    expect(live.miners).toMatchObject({
      state: 'fetched', observedAt: '2026-12-24T21:03:00.000Z',
      data: { phase: 'upcoming', height: null, tallied: 0, withBallot: 0, counts: null },
    });
    await read();
    expect(calls).toBe(1);
    vi.setSystemTime('2026-12-24T21:05:01Z');
    expect((await read()).miners).toEqual({ ...live.miners, state: 'stale' });
    expect(calls).toBe(2);
  });
  it('returns only aggregate readings for the registered Sapling elections', async () => {
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-23T20:15:00Z');
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    const brasil = '2606a848-f5a1-4282-8676-0615a9f4636e';
    const hub = 'bada510d-c495-4df6-88f1-c9b1ce8a131d';
    const engineers = '78f17a76-896b-4ec2-8a9f-6bb0235d1498';
    const espanol = 'ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce';
    const chain = 'https://prod.vote-chain-primary.valargroup.org/shielded-vote/v1/';
    const round = SAPLING_COINHOLDERS.round;
    const zcap = SIV_POLLS['sapling-pause'];
    const history = new URL(zcap.file, ZCAP_HISTORY_URL).href;
    const roster = 'https://docs.google.com/spreadsheets/d/1pg_zSzigrxjdF-1oLz9WDzscglL2_1vzK4jTRNcXiCQ/export?format=csv&gid=0';
    const choices = ['No fixed date. Pause only if needed.', 'Support: Schedule the pause for January 12th.', 'Do not set any policy. Defer.'];
    const vote_round_id = Buffer.from(round, 'hex').toString('base64');
    const fetcher = vi.fn<typeof fetch>(async input => {
      const endpoint = new URL(String(input));
      if (String(input) === statusUrl()) return Response.json({ result: {
        node_info: { network: 'zvote-1', other: { tx_index: 'on' } },
        sync_info: { earliest_block_height: '1', latest_block_height: '100', latest_block_time: new Date().toISOString(), catching_up: false },
      } });
      if (endpoint.pathname === '/tx_search') return Response.json(txSearch([
        { event: 'cast_vote', round, height: 80, questions: [1] },
        { event: 'cast_vote_batch', round, height: 81, questions: [1], code: 1 },
        { event: 'delegate_and_cast_vote_batch', round, height: 82, questions: [1] },
      ], endpoint));
      if (endpoint.pathname.endsWith('/queue-summary/' + round)) return Response.json({
        round_id: round, generated_at: Date.now() / 1000,
        buckets: [{ start: 1798052990, end: 1798067390, submitted: 3, pending_future: 5, overdue_pending: 0, processing: 0, failed: 0 }],
      });
      if (String(input) === roster) return new Response('Name,Date\nA,\nB,\nC,\nD,\n,\n');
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
      if (pathname.includes(espanol)) {
        if (pathname.endsWith('/ballots/')) return Response.json([
          { voter_uuid: 'member', cast_at: '2026-12-27 03:16:00' },
          { voter_uuid: 'member', cast_at: '2026-12-27 03:23:00' },
        ]);
        return Response.json({ uuid: espanol, questions: [{ min: 1, max: 1, answers: [
          'Sin fecha fija: Pausar Sapling únicamente si existe un riesgo demostrable e inminente.',
          'No establecer ninguna política: Aplazar la decisión sobre la pausa.',
          'A favor: Programar la pausa para el 12 de enero.',
        ] }] });
      }
      if (!pathname.endsWith('/ballots/')) return Response.json({
        uuid: pathname.includes(brasil) ? brasil : hub,
        questions: [{ min: pathname.includes(brasil) ? 1 : 0, max: 1, answers: ['Sem data fixa.', 'Apoio: agendar a pausa', 'Não definir nenhuma política.'] }],
      });
      return Response.json(pathname.includes(brasil) ? [{ voter_uuid: 'member', cast_at: '2026-12-23 12:08:00' }, { voter_uuid: 'member', cast_at: '2026-12-23 12:09:00' }] : []);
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
    expect(snapshot.coinholderPhase).toBe('open');
    expect(snapshot.questions).toEqual([{ id: 1, label: 'When should Sapling withdrawals pause?', shares: 6 }]);
    expect(snapshot.casts?.data).toEqual({ height: 100, questions: { 1: 2 } });
    expect(snapshot.queue?.data).toMatchObject({ servers: 14, asked: 14, sent: 6, waiting: 10 });
    expect(snapshot.queue?.data?.days).toHaveLength(14);
    expect(snapshot.bodies[0].logos.map(logo => logo.name)).toEqual(['Vizor', 'ZODL', 'Zkool', 'Noir']);
    expect(snapshot.bodies[0].logos[3]).toMatchObject({ src: '/wallet-logos/noir.svg', href: 'https://www.zknoir.com/' });
    expect(snapshot.bodies.map(b => [b.id, b.state, b.value, b.eligible, b.releasedCounts])).toEqual([
      ['coinholders', 'live', 6, null, undefined],
      [zcap.electionId, 'live', 3, null, undefined],
      [brasil, 'live', 1, 2, undefined], [hub, 'live', 0, 2, undefined], [engineers, 'unavailable', null, null, undefined],
      [espanol, 'unavailable', null, null, undefined],
    ]);
    expect(snapshot.bodies[1]).toMatchObject({ eligible: null, listedMembers: 4, previous: { value: 146, eligible: 202 } });
    expect(snapshot.bodies[1].series).toEqual([
      { at: '2026-12-23T20:05:00.000Z', value: 1 },
      { at: '2026-12-23T20:15:00.000Z', value: 3 },
    ]);
    expect(snapshot.bodies[2].series.at(-1)).toEqual({ at: '2026-12-23T20:09:00.000Z', value: 1 });
    expect(JSON.stringify(snapshot)).not.toContain('voter_uuid');
    expect(JSON.stringify(snapshot)).not.toContain('member');
    expect(JSON.stringify(snapshot)).not.toMatch(/tx_result|vote_decision|vote_round_id|TX0/);
    expect(new Set(fetcher.mock.calls.map(([input]) => String(input)))).toEqual(new Set([
      chain + 'vote-summary/' + round,
      statusUrl(), ...CAST_EVENTS.map(event => txSearchUrl(event, round, 0, 100, 1, 16)),
      ...SAPLING_QUEUE_SERVERS.map(server => queueSummaryUrl(server.origin, round)),
      'https://miner-poll.zfnd.org/', history, roster, sivCountUrl(zcap.electionId),
      ...[brasil, hub, engineers].flatMap(id => ['ballots/', 'voters/?limit=500'].map(path => 'https://vote.heliosvoting.org/helios/elections/' + id + '/' + path)),
    ]));
    const requests = fetcher.mock.calls.length;
    await GET(new Request(url + '?poll=sapling-pause'));
    expect(fetcher.mock.calls).toHaveLength(requests);
    vi.setSystemTime('2026-12-27T13:00:00Z');
    const active: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    const spanish = active.bodies.at(-1)!;
    expect(spanish).toMatchObject({ id: espanol, kind: 'helios', state: 'live', value: 1, eligible: 2 });
    expect(spanish.series).toEqual([
      { at: '2026-12-27T11:04:24.293Z', value: 0 },
      { at: '2026-12-27T11:23:00.000Z', value: 1 },
    ]);
    expect(dailyNew(active, Date.now()).slice(0, 5).map(day => day.values.at(-1))).toEqual([null, null, null, null, 1]);
    expect(JSON.stringify(spanish)).not.toMatch(/voter_uuid|member/);
    expect(spanish.releasedCounts).toBeUndefined();
    vi.setSystemTime(SAPLING_COINHOLDERS.closesAt);
    const coinholdersClosed: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    expect(coinholdersClosed.coinholder?.data).toEqual({ shares: 6, weights: [5, 2, 0] });
    expect(coinholdersClosed.phase).toBe('open');
    expect(coinholdersClosed.coinholderPhase).toBe('closed');
    expect(coinholdersClosed.questions[0].results?.map(answer => answer.zec)).toEqual([5, 2, 0]);
    expect(coinholdersClosed.bodies.every(body => body.releasedCounts === undefined)).toBe(true);
    vi.setSystemTime('2027-01-05T23:59:00Z');
    const afterClose: TurnoutSnapshot = await (await GET(new Request(url + '?poll=sapling-pause'))).json();
    expect(afterClose.bodies[1].listedMembers).toBeUndefined();
    // Match the Brazilian wording in its own ballot order. Suppress a tally greater than observed turnout.
    expect(afterClose.bodies.map(body => body.releasedCounts)).toEqual([undefined, [1, 1, 1], [1, 0, 0], undefined, undefined, [0, 0, 1]]);
    expect(fetcher.mock.calls.some(([input]) => String(input).includes('/elections/coinholders'))).toBe(false);
  });
  it('reconciles Helios answers only against fresh post-close turnout from the same election', async () => {
    vi.useFakeTimers();
    vi.stubEnv('SHIELDED_LABS_PREVIEW', '1');
    const ballot = POLLS['sapling-pause'].ballot;
    const closes = Date.parse(ballot.closesAt);
    vi.setSystemTime(closes - 1000);
    const [brasil, hub, engineers, espanol] = ballot.electorates.filter(group => group.source === 'helios').map(group => group.electionUuid);
    let invalidDesign = false;
    let tallyDown = false;
    let turnoutDown = false;
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async input => {
      const { hostname, pathname } = new URL(String(input));
      if (hostname !== 'vote.heliosvoting.org') throw new Error('offline');
      const [, , , uuid, resource] = pathname.split('/');
      if (resource === 'voters') return Response.json([{ uuid: 'member' }, { uuid: 'other' }]);
      if (resource === 'ballots') {
        if (turnoutDown) throw new Error('offline');
        return Response.json([{ voter_uuid: 'member' }, { voter_uuid: 'other' }]);
      }
      if (resource === 'result') {
        if (tallyDown) throw new Error('offline');
        return Response.json([[uuid === engineers ? 0 : 1, 0, 0]]);
      }
      const min = invalidDesign ? undefined : (uuid === brasil || uuid === espanol ? 1 : 0);
      return Response.json({
        uuid: invalidDesign && uuid === hub ? brasil : uuid,
        questions: [{ min: uuid === hub ? 0 : min, max: 1, answers: ballot.choices.map(choice => choice.prefixes[0]) }],
      });
    }));
    const { GET } = await import('./route');
    const read = async (): Promise<TurnoutSnapshot> => (await GET(new Request(url + '?poll=sapling-pause'))).json();
    await read();
    vi.setSystemTime(closes);
    expect((await read()).bodies.every(body => !body.releasedCounts)).toBe(true);
    vi.setSystemTime(closes + 60_000);
    const published = await read();
    const panels = published.bodies.filter(body => body.kind === 'helios');
    expect(panels.map(body => [body.id, body.releasedCounts, body.blankBallots])).toEqual([
      [brasil, undefined, undefined], [hub, [1, 0, 0], 1], [engineers, [0, 0, 0], 2], [espanol, undefined, undefined],
    ]);
    const audit = announcedAuditGroups(ballot, published, Date.now(), false);
    expect(audit.find(group => group.id === brasil)?.checks[1].state).toBe('failed');
    expect(audit.find(group => group.id === espanol)?.checks[1].state).toBe('failed');
    expect(audit.find(group => group.id === hub)?.checks[1]).toMatchObject({ state: 'passed', detail: expect.stringContaining('1 blank') });
    expect(audit.find(group => group.id === engineers)?.checks[1].state).toBe('passed');
    for (const failure of ['turnout', 'tally', 'design']) {
      turnoutDown = failure === 'turnout';
      tallyDown = failure === 'tally';
      invalidDesign = failure === 'design';
      vi.setSystemTime(Date.now() + 60_000);
      const next = await read();
      expect(next.bodies.every(body => !body.releasedCounts && body.blankBallots === undefined)).toBe(true);
    }
  });
});
