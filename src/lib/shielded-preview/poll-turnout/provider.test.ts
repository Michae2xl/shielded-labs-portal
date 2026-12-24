import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.mock('server-only', () => ({}));
import live from './nu7-1-vote-summary.json';
import { ROUND, statusOf, txSearch, type FakeCast } from './test-chain';
import { createVoteChainScanner } from './vote-chain-scanner';
import { createTurnoutProvider } from './provider';
import { NU7_1_TURNOUT } from './turnout';

const ZCAP_SOURCE = NU7_1_TURNOUT.sources.find((source) => source.id === 'zcap');
const ZCAP_LAST = (ZCAP_SOURCE?.kind === 'siv' ? ZCAP_SOURCE.readings : []).at(-1)!;
const T0 = Date.parse('2026-11-17T00:00:00Z');
const ballots = [
  { voter_uuid: 'a', cast_at: '2026-11-16 11:39:21.731163' },
  { voter_uuid: 'b', cast_at: '2026-11-16 11:41:04.872919' },
  { voter_uuid: 'c', cast_at: '2026-11-16 12:24:46.692601' },
];
const voters = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => ({ uuid: `v${String(i + offset).padStart(4, '0')}` }));
const roster = 'Name,Status\nHidden A,active\nHidden B,active\n';
const secs = (iso: string) => Date.parse(iso) / 1000;
// One submission server's queue summary: 80 shares sent and 160 waiting, each share held by eight of the fifteen servers.
const held = {
  round_id: ROUND, generated_at: secs('2026-11-17T00:00:00Z'),
  buckets: [
    { start: secs('2026-11-16T20:10:00Z'), end: secs('2026-11-16T23:10:00Z'), submitted: 80, pending_future: 0, overdue_pending: 0, processing: 0, failed: 0 },
    { start: secs('2026-11-17T02:10:00Z'), end: secs('2026-11-17T05:10:00Z'), submitted: 0, pending_future: 160, overdue_pending: 0, processing: 0, failed: 0 },
  ],
};
type Network = { summary?: typeof live; tally?: unknown; down?: { valar?: boolean; zf?: boolean; helios?: boolean }; queue?: (host: string) => unknown };
function network(state: Network = {}) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const down = state.down ?? {};
    if (url.pathname === '/status') return Response.json({ result: {
      node_info: { network: 'zvote-1', other: { tx_index: 'on' } },
      sync_info: { latest_block_height: '50', latest_block_time: new Date(T0).toISOString(), earliest_block_height: '1', catching_up: false },
    } });
    if (url.pathname === '/tx_search') return Response.json({ result: { total_count: '0', txs: [] } });
    if (url.pathname.includes('/queue-summary/')) {
      const answer = state.queue?.(url.hostname);
      if (!answer) throw new Error('offline');
      return Response.json(answer);
    }
    if (url.pathname.includes('/tally-results/')) return Response.json(state.tally ?? { results: [] });
    if (url.hostname === 'prod.vote-chain-primary.valargroup.org') return down.valar ? new Response('down', { status: 502 }) : Response.json(state.summary ?? live);
    if (url.hostname === 'zvote.zfnd.org') {
      if (down.zf) throw new Error('offline');
      return Response.json(state.summary ?? live);
    }
    if (url.hostname === 'vote.heliosvoting.org') {
      if (down.helios) throw new Error('offline');
      // Helios refuses the result until the election's administrator releases it.
      if (url.pathname.endsWith('/result')) return new Response('Forbidden', { status: 403 });
      if (/\/elections\/[0-9a-f-]+$/.test(url.pathname)) return Response.json({ frozen_at: '2026-11-16 19:05:15.427074', voting_ends_at: '2026-12-01 02:59:00', questions: Array.from({ length: 5 }, () => ({ answers: ['Support', 'Oppose', 'Abstain'] })) });
      if (url.pathname.endsWith('/ballots/')) return Response.json(ballots);
      return Response.json(url.searchParams.get('after') ? voters(18, 500) : voters(500));
    }
    if (url.hostname === 'docs.google.com') return new Response(roster);
    if (url.href === 'https://upbqdn.github.io/miner-poll/tally/nu7-1.html') return new Response(minerPage);
    if (url.hostname === 'siv.org' && url.pathname.endsWith('/info')) return Response.json({ has_decrypted_votes: false, ballot_design_finalized: true, ballot_design: Array.from({ length: 5 }, () => ({ options: [{ name: 'Support' }, { name: 'Oppose' }, { name: 'Abstain' }] })) });
    if (url.hostname === 'siv.org' && url.pathname.endsWith('/num-votes')) return Response.json({ num_votes: 3 });
    throw new Error(`unexpected ${url}`);
  });
}

const minerPage = readFileSync(new URL('../poll-result/fixtures/miner-poll-provisional.html', import.meta.url), 'utf8');

describe('the turnout provider', () => {
  it('requires matching published tally rows, converts eighths to ZEC and preserves explicit zero weights', async () => {
    const summary = structuredClone(live);
    summary.status = 3;
    const results = summary.proposals.flatMap((p) => p.options.map((o, i) => {
      const units = i === 0 ? 91 : 0;
      Object.assign(o, { total_value: units });
      return { vote_round_id: summary.vote_round_id, proposal_id: p.id, vote_decision: o.index ?? 0, total_value: units };
    }));
    const get = (rows: typeof results) => createTurnoutProvider(network({ summary, tally: { results: rows } }), () => T0)();
    const final = await get(results);
    expect(final.phase).toBe('closed');
    expect(final.questions[0].results?.map((o) => o.zec)).toEqual([11.375, 0, 0]);
    for (const incomplete of [results.slice(1), [...results, results[0]], results.map((r) => ({ ...r, total_value: 99 }))]) {
      const unread = await get(incomplete);
      expect(unread.phase).toBe('closed');
      expect(unread.questions.every((q) => !q.results)).toBe(true);
    }
    summary.status = 1;
    expect((await get(results)).questions[0].results).toBeUndefined();
  });
  it('uses raw shares for each question and their sum, preserving panel ballots and one-minute caching', async () => {
    let now = T0;
    const fetcher = network({ queue: () => held });
    const get = createTurnoutProvider(fetcher, () => now);
    const [a, b] = await Promise.all([get(), get()]);
    expect(a.bodies.map((body) => [body.name, body.value, body.eligible, body.state])).toEqual([
      ['Coinholders', 276, null, 'live'],
      ['ZCAP', ZCAP_LAST.ballots, 2, 'recorded'],
      ['Zcash Brasil', 3, 518, 'live'],
      ['ZecHub', 3, 518, 'live'],
      ['Zcash Engineering Caucus', 3, 518, 'live'],
      ['Zcash Español', 16, null, 'recorded'],
    ]);
    expect(a.questions.map((q) => q.shares)).toEqual([105, 43, 35, 45, 48]);
    expect(a.bodies[0]).toMatchObject({ unit: 'shares', approximate: false, series: [], reference: null, previous: null });
    expect(a.bodies[2].series.map((p) => p.value)).toEqual([0, 2, 3]);
    expect(b.bodies).toEqual(a.bodies);
    expect(JSON.stringify(a)).not.toMatch(/Hidden|v0001|vote_decision|Support|Oppose|Abstain/);
    // One reading for the turnout, and one per server for the result check.
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('vote-summary'))).toHaveLength(3);
    expect(a.result).toMatchObject({ phase: 'open', questions: [], fingerprint: null });
    expect(a.result?.panels?.map((panel) => [panel.id, panel.questions, panel.checks.find((c) => c.id === 'released')?.state])).toEqual([['zcap', {}, 'pending'], ['zcash-brasil', {}, 'pending'], ['zechub', {}, 'pending'], ['engineering-caucus', {}, 'pending'], ['zcash-espanol', {}, undefined], ['miners', {}, undefined]]);
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/tx_search'))).toHaveLength(3);
    expect(a.casts?.data?.questions).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
    const calls = fetcher.mock.calls.length;
    now += 59_000;
    await get();
    expect(fetcher.mock.calls.length).toBe(calls);
    now += 2_000;
    expect((await get()).bodies[0].value).toBe(276);
  });

  it('replaces a cumulative reading instead of adding it or multiplying by the number of questions', async () => {
    let now = T0;
    const state: Network = { summary: structuredClone(live) };
    const get = createTurnoutProvider(network(state), () => now);
    await get();
    state.summary!.proposals[0].options[0].ballot_count = 73;
    now += 61_000;
    const later = await get();
    expect(later.bodies[0].value).toBe(277);
    expect(later.questions.map((q) => q.shares)).toEqual([106, 43, 35, 45, 48]);
  });

  it('uses the Foundation mirror when the primary summary is unavailable', async () => {
    const fetcher = network({ down: { valar: true } });
    const snapshot = await createTurnoutProvider(fetcher, () => T0)();
    expect(snapshot.bodies[0]).toMatchObject({ value: 276, state: 'live' });
    expect(snapshot.phase).toBe('open');
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('zvote.zfnd.org'))).toBe(true);
  });

  it('preserves the complete last reading and its timestamp when both summaries fail', async () => {
    let now = T0;
    const state: Network = {};
    const get = createTurnoutProvider(network(state), () => now);
    const first = await get();
    state.down = { valar: true, zf: true, helios: true };
    now += 61_000;
    const later = await get();
    expect(later.bodies[0]).toMatchObject({ value: 276, state: 'stale', observedAt: first.bodies[0].observedAt });
    expect(later.questions).toEqual(first.questions);
    expect(later.bodies[2]).toMatchObject({ value: 3, state: 'stale' });
  });

  it('does not publish a partial total if a question is missing', async () => {
    const incomplete = structuredClone(live);
    incomplete.proposals.pop();
    const snapshot = await createTurnoutProvider(network({ summary: incomplete }), () => T0)();
    expect(snapshot.bodies[0]).toMatchObject({ value: null, state: 'unavailable' });
    expect(snapshot.questions.every((q) => q.shares === null)).toBe(true);
  });

  it('distinguishes genuine zero shares from an unavailable source', async () => {
    const empty = structuredClone(live);
    empty.proposals.forEach((q) => q.options.forEach((o) => { o.ballot_count = 0; }));
    const zero = await createTurnoutProvider(network({ summary: empty }), () => T0)();
    expect(zero.bodies[0]).toMatchObject({ value: 0, state: 'live' });
    expect(zero.questions.map((q) => q.shares)).toEqual([0, 0, 0, 0, 0]);
    const down = await createTurnoutProvider(network({ down: { valar: true, zf: true } }), () => T0)();
    expect(down.bodies[0]).toMatchObject({ value: null, state: 'unavailable' });
    expect(down.questions.every((q) => q.shares === null)).toBe(true);
  });
});

describe('coinholder cast index', () => {
  it('resumes an incomplete block range and counts commitments once across batch and single events', async () => {
    // More casts than one run reads, so the first run stops part of the way.
    const history: FakeCast[] = Array.from({ length: 100 }, (_, i) => ({
      height: 10 + (i % 35), event: 'delegate_and_cast_vote_batch', questions: [1, 2],
    }));
    history.push({ height: 45, event: 'cast_vote', questions: [1] }, { height: 46, event: 'cast_vote_batch', questions: [2], code: 1 });
    let height = 50;
    const scanner = createVoteChainScanner(ROUND, [1, 2], async (url) => {
      if (url.endsWith('/status')) return { result: {
        node_info: { network: 'zvote-1', other: { tx_index: 'on' } },
        sync_info: { ...statusOf(height).result.sync_info, earliest_block_height: '1', catching_up: false },
      } };
      return txSearch(history, new URL(url));
    }, () => T0);
    await expect(scanner()).rejects.toThrow('pending');
    height = 60;
    history.push({ height: 55, event: 'cast_vote_batch', questions: [2] });
    expect((await scanner()).data).toEqual({ height: 50, questions: { 1: 101, 2: 100 } });
    expect((await scanner()).data).toEqual({ height: 60, questions: { 1: 101, 2: 101 } });
  });

  it('keeps a finalized tally on the page when a vote chain server stops answering', async () => {
    const summary = structuredClone(live);
    summary.status = 3;
    const results = summary.proposals.flatMap((proposal) => proposal.options.map((option, index) => ({ vote_round_id: summary.vote_round_id, proposal_id: proposal.id, vote_decision: index, total_value: 8 * (index + 1) })));
    for (const proposal of summary.proposals) proposal.options.forEach((option, index) => { (option as { total_value?: number }).total_value = 8 * (index + 1); });
    const state: Parameters<typeof network>[0] = { summary, tally: { results } };
    let now = T0;
    const get = createTurnoutProvider(network(state), () => now);
    expect((await get()).result?.phase).toBe('final');
    state.down = { valar: true, zf: true };
    now += 61_000;
    const later = await get();
    expect(later.result?.phase).toBe('final');
    expect(later.result?.checks.find((c) => c.id === 'servers')?.state).toBe('passed');
  });

  it('lets the ZCAP count follow SIV when SIV is ahead of the saved history', async () => {
    const saved = (await createTurnoutProvider(network(), () => T0)()).bodies.find((b) => b.id === 'zcap')!;
    expect(saved.value).toBeGreaterThan(3);
    const base = network();
    const ahead = vi.fn<typeof fetch>(async (input, init) => (String(input).endsWith('/num-votes') ? Response.json({ num_votes: 999 }) : base(input, init)));
    const body = (await createTurnoutProvider(ahead, () => T0)()).bodies.find((b) => b.id === 'zcap')!;
    expect(body).toMatchObject({ value: 999, state: 'live', observedAt: new Date(T0).toISOString() });
    expect(body.series.at(-1)).toEqual({ at: new Date(T0).toISOString(), value: 999 });
  });

  describe('the share queue', () => {
    const servers = NU7_1_TURNOUT.sources.flatMap((source) => (source.kind === 'vote-chain' ? (source.queueServers ?? []) : []));

    it('asks every submission server and counts each waiting share once', async () => {
      const fetcher = network({ queue: () => held });
      const snapshot = await createTurnoutProvider(fetcher, () => T0)();
      expect(servers).toHaveLength(15);
      expect(fetcher.mock.calls.filter(([url]) => String(url).includes('/queue-summary/')).map(([url]) => new URL(String(url)).origin).sort()).toEqual(servers.map((s) => s.origin).sort());
      expect(snapshot.queue).toMatchObject({ state: 'fetched', data: { servers: 15, asked: 15, sent: 150, waiting: 300, lastDueAt: '2026-11-17T05:10:00.000Z' } });
      expect(snapshot.earlier).toMatchObject({ label: 'NU7 scope poll', casts: 6_677, shares: 104_092 });
    });
    it('still answers when a third of the servers are silent, and says nothing when more are', async () => {
      const silent = (n: number) => new Set(servers.slice(0, n).map((s) => new URL(s.origin).hostname));
      const five = silent(5);
      const some = await createTurnoutProvider(network({ queue: (host) => (five.has(host) ? null : held) }), () => T0)();
      expect(some.queue).toMatchObject({ state: 'fetched', data: { servers: 10, asked: 15, waiting: 300 } });
      const six = silent(6);
      const few = await createTurnoutProvider(network({ queue: (host) => (six.has(host) ? null : held) }), () => T0)();
      expect(few.queue).toMatchObject({ state: 'unavailable', data: null });
    });
    it('does not let a summary for another round, or a page that is not a summary, into the count', async () => {
      const wrong = new URL(servers[0].origin).hostname;
      const snapshot = await createTurnoutProvider(network({ queue: (host) => (host === wrong ? { ...held, round_id: 'f'.repeat(64) } : held) }), () => T0)();
      expect(snapshot.queue).toMatchObject({ state: 'fetched', data: { servers: 14, waiting: 300 } });
    });
  });
});
