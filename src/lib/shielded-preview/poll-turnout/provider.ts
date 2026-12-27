import 'server-only';
import { POLLS, type AnnouncedBallot, type PollId } from '../governance-polls';
import { parseCsv } from '@/lib/zcg/csv';
import { HELIOS_PAGE, heliosBallotTimes, heliosChoiceTotals, heliosUrls, heliosVoterIds } from './helios';
import { cumulative } from './series';
import { combineQueues, parseQueueSummary, queueSummaryUrl, type ShareQueue } from './share-queue';
import {
  NU7_1_TURNOUT, NU71_ROUND, SAPLING_QUEUE_SERVERS, WALLET_LOGOS, ZCAP_ROSTER, buildSnapshot, pollPhase,
  type CountRead, type HeliosSource, type PollTurnoutConfig, type Read, type RecordedSource, type RecordedTally,
  type SivSource, type TurnoutSnapshot, type VoteChainSource,
} from './turnout';
import { createSivReader } from './siv-provider';
import { parseSivCount, SIV_POLLS, sivCountUrl, sivElectionUrl, ZCAP_HISTORY_URL } from './siv-history';
import { sivChoiceTotals } from './panel-choices';
import { VOTE_CHAIN_HOSTS, parseChainSummary, readFinalWeights, tallyResultsUrl, voteSummaryUrl, type ChainSummary } from './vote-chain';
import { PUBLISHED_RESULTS } from '../poll-result/published';
import { verifyResult, type HostReading } from '../poll-result/verify';
import { panelResult, readHelios, readSiv, recordedResult, type PanelReading } from '../poll-result/panels';
import { minerResult } from '../poll-result/miners';
import { readNu71Miners, readSaplingMiners } from '../miner-poll/read';
import { castCheckpoint, createVoteChainScanner, type GetJson } from './vote-chain-scanner';

// One reading a minute: votes arrive in bursts, Helios and the roster change slowly. A failed reading
// keeps the last good one, marked stale, and is retried sooner.
const TTL = 60_000;
const RETRY = 30_000;
const ROSTER_TTL = 3_600_000;
const LIMITS = { timeout: 5_000, maxBytes: 2_000_000 };
const HELIOS_LIMITS = { ...LIMITS, timeout: 15_000 };
// Several Sapling submission servers take 6–7 seconds to answer. Allow the quorum to form.
const QUEUE_LIMITS = { timeout: 8_000, maxBytes: 400_000 };
/** The vote chain servers have taken over five seconds to send a round's summary and tally. */
const RESULT_LIMITS = { timeout: 15_000, maxBytes: 2_000_000 };
/** How long a page request waits for the cast count; the archive node can take far longer to answer. */
const CAST_WAIT = 4_000;
/** The queue is published when at least this share of the servers answers; the rest are scaled for. */
const QUEUE_QUORUM = 2 / 3;
const MAX_VOTER_PAGES = 20;
const SIV_API = 'https://siv.org/api/election';
const ROSTER_CSV = ZCAP_ROSTER + '/export?format=csv&gid=0';

function jsonReader(fetcher: typeof fetch): GetJson {
  return async (url, limits) => {
    const response = await fetcher(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(limits.timeout),
      headers: { Accept: 'application/json', 'User-Agent': 'Shielded-Labs-Portal' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > limits.maxBytes) throw new Error('Response too large');
    return JSON.parse(body);
  };
}

/**
 * A slow reading kept off the visitor's request: it is awaited for a short while, and past that the last
 * result is returned while the reading carries on behind it.
 */
function promptRead<T>(read: (key: string) => Promise<Read<T>>, wait: number) {
  const last = new Map<string, Read<T>>();
  return (key: string): Promise<Read<T> | null> => {
    const reading = read(key).then((value) => {
      last.set(key, value);
      return value;
    });
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<Read<T> | null>((resolve) => {
      timer = setTimeout(() => resolve(last.get(key) ?? null), wait);
    });
    return Promise.race([reading, late]).finally(() => clearTimeout(timer));
  };
}

/** A cached reading per key: fresh for a while, the last good data kept and marked stale on failure. */
function cachedRead<T>(load: (key: string) => Promise<{ data: T; observedAt?: number }>, ttl: number, now: () => number) {
  const cache = new Map<string, { read: Read<T>; expires: number }>();
  const pending = new Map<string, Promise<Read<T>>>();
  return (key: string): Promise<Read<T>> => {
    const hit = cache.get(key);
    if (hit && now() < hit.expires) return Promise.resolve(hit.read);
    const running = pending.get(key);
    if (running) return running;
    const request = load(key)
      .then((loaded): Read<T> => ({ state: 'fetched', observedAt: new Date(loaded.observedAt ?? now()).toISOString(), data: loaded.data }))
      .catch((): Read<T> => (hit?.read.data != null ? { ...hit.read, state: 'stale' } : { state: 'unavailable', observedAt: null, data: null }))
      .then((read) => {
        cache.set(key, { read, expires: now() + (read.state === 'fetched' ? ttl : RETRY) });
        return read;
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  };
}

/** The vote chain's summary from Valar Group, or from the Zcash Foundation mirror when Valar fails. */
async function readSummary(getJson: GetJson, round: string, questionIds: number[]): Promise<ChainSummary> {
  const errors: string[] = [];
  let finalized: ChainSummary | undefined;
  for (const host of VOTE_CHAIN_HOSTS) {
    try {
      const raw = await getJson(voteSummaryUrl(host.origin, round), LIMITS);
      const summary = parseChainSummary(raw, round);
      if (summary.questions.length !== questionIds.length || summary.questions.some((q) => !questionIds.includes(q.id))) throw new Error('Incomplete question roster');
      if (summary.status === 'finalized') {
        finalized = summary;
        const tally = await getJson(tallyResultsUrl(host.origin, round), LIMITS);
        const weights = readFinalWeights(raw, tally, round);
        return { ...summary, questions: summary.questions.map((q) => ({ ...q, results: weights.get(q.id) })) };
      }
      if (!finalized) return summary;
    } catch (error) {
      errors.push(`${host.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (finalized) return finalized;
  throw new Error(errors.join('; '));
}

export function createTurnoutProvider(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  config: PollTurnoutConfig = NU7_1_TURNOUT,
  announced?: AnnouncedBallot,
) {
  const getJson = jsonReader(fetcher);
  const siv = createSivReader(fetcher, now);
  const sivCounter = cachedRead<number>(async (id) => ({ data: parseSivCount(await getJson(sivCountUrl(id), HELIOS_LIMITS)) }), TTL, now);

  async function sivTurnout(source: SivSource): Promise<Read<CountRead>> {
    const saved = await siv(source, config.closesAt);
    if (!source.historyUrl || (saved.observedAt && Date.parse(saved.observedAt) >= Date.parse(config.closesAt))) return saved;
    const current = await sivCounter(source.electionId);
    if (current.data == null || !current.observedAt || (saved.data && saved.data.value > current.data)) return saved;
    const at = Date.parse(current.observedAt);
    if (saved.observedAt && at <= Date.parse(saved.observedAt)) return saved;
    return { state: current.state, observedAt: current.observedAt, data: {
      value: current.data, eligible: null, approximate: false, liveCounter: true,
      points: [...(saved.data?.points ?? []), { at, value: current.data }],
    } };
  }
  const summary = cachedRead<ChainSummary>(async (round) => ({ data: await readSummary(getJson, round, config.questions.map((q) => q.id)) }), TTL, now);

  const coinholders = config.sources.find((s): s is VoteChainSource => s.kind === 'vote-chain');
  const chainDeadline = announced?.electorates.find(group => group.source === 'vote-chain')?.closesAt ?? config.closesAt;
  const scan = coinholders && createVoteChainScanner(coinholders.round, config.questions.map((q) => q.id), getJson, now);
  const casts = scan && promptRead(cachedRead(scan, TTL, now), CAST_WAIT);

  // Each panel's released tally, asked for once a minute. Helios refuses the result until its administrator
  // releases it, and SIV lists no votes until they are unlocked: both read as "not released yet".
  const questionCount = config.questions.length;
  const panelReading = cachedRead<PanelReading>(async (id) => {
    const source = config.sources.find((s) => s.id === id);
    if (source?.kind === 'helios') {
      const urls = heliosUrls(source.electionUuid);
      const [election, released] = await Promise.all([getJson(urls.election, HELIOS_LIMITS), getJson(urls.result, HELIOS_LIMITS).catch(() => null)]);
      return { data: readHelios(election, released, questionCount) };
    }
    if (source?.kind === 'siv') {
      const election = `${SIV_API}/${source.electionId}`;
      const [info, numVotes] = await Promise.all([getJson(`${election}/info`, HELIOS_LIMITS), getJson(`${election}/num-votes`, HELIOS_LIMITS).catch(() => null)]);
      const unlocked = typeof info === 'object' && info !== null && (info as { has_decrypted_votes?: unknown }).has_decrypted_votes === true;
      return { data: readSiv(info, numVotes, unlocked ? await getJson(`${election}/decrypted-votes`, HELIOS_LIMITS) : null, questionCount) };
    }
    throw new Error('not a panel');
  }, TTL, now);

  // The miners' official tally page, read beside the panels.
  const minerReading = cachedRead(async () => ({ data: await readNu71Miners(fetcher) }), TTL, now);

  // What each vote chain server says about the round, read side by side so the result can be checked across them.
  // A server that does not answer in time keeps its last answer: a finalized tally does not change, and one slow
  // reading must not take the published figures off the page.
  const lastAnswer = new Map<string, HostReading>();
  const hostReadings = cachedRead<HostReading[]>(async (round) => ({
    data: await Promise.all(VOTE_CHAIN_HOSTS.map(async (host): Promise<HostReading> => {
      const summary = await getJson(voteSummaryUrl(host.origin, round), RESULT_LIMITS).catch(() => null);
      const finalized = typeof summary === 'object' && summary !== null && (summary as { status?: unknown }).status === 3;
      const tally = finalized ? await getJson(tallyResultsUrl(host.origin, round), RESULT_LIMITS).catch(() => null) : null;
      const key = `${round}|${host.name}`;
      const previous = lastAnswer.get(key);
      if (summary === null || (finalized && tally === null)) return previous ?? { name: host.name, summary, tally };
      const reading = { name: host.name, summary, tally };
      lastAnswer.set(key, reading);
      return reading;
    })),
  }), TTL, now);

  // Every submission server's public queue summary, as one queue with each share counted once.
  const queueServers = coinholders?.queueServers ?? [];
  const queue = queueServers.length
    ? cachedRead<ShareQueue>(
        async (round) => {
          const answers = await Promise.allSettled(queueServers.map(async (server) => parseQueueSummary(await getJson(queueSummaryUrl(server.origin, round), QUEUE_LIMITS), round)));
          const read = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
          if (read.length < Math.ceil(queueServers.length * QUEUE_QUORUM)) throw new Error('Too few queue summaries');
          return { data: combineQueues(read, queueServers.length, { opensAt: Date.parse(config.opensAt), closesAt: Date.parse(chainDeadline) }, now()) };
        },
        TTL,
        now,
      )
    : null;

  // The same summary supplies the total and every question. Counts are accepted shares, as on
  // Zakura, not cast transactions or shares / 16. The summary has no historical timestamps.
  async function chain(round: string): Promise<Read<CountRead>> {
    const read = await summary(round);
    return {
      state: read.state,
      observedAt: read.observedAt,
      data: read.data ? { value: read.data.totalShares, questions: read.data.questions, points: [], eligible: null, approximate: false } : null,
    };
  }

  const helios = cachedRead<CountRead>(
    async (election) => {
      const urls = heliosUrls(election);
      const [ballots, firstPage] = await Promise.all([
        getJson(urls.ballots, HELIOS_LIMITS),
        getJson(urls.voters(), HELIOS_LIMITS),
      ]);
      const times = heliosBallotTimes(ballots);
      let ids = heliosVoterIds(firstPage);
      let voters = ids.length;
      for (let page = 1; ids.length === HELIOS_PAGE; page++) {
        if (page >= MAX_VOTER_PAGES) throw new Error('Voter list too long');
        ids = heliosVoterIds(await getJson(urls.voters(ids[ids.length - 1]), HELIOS_LIMITS));
        voters += ids.length;
      }
      if (times.length > voters) throw new Error('More ballots than voters');
      return { data: { value: times.length, points: cumulative(times.filter(Number.isFinite)), eligible: voters, approximate: false } };
    },
    TTL,
    now,
  );

  const roster = cachedRead<number>(
    async () => {
      const response = await fetcher(ROSTER_CSV, { cache: 'no-store', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'Shielded-Labs-Portal' } });
      if (!response.ok) throw new Error('Roster unavailable');
      const raw = await response.text();
      if (/^\s*</.test(raw)) throw new Error('Invalid roster');
      const members = parseCsv(raw)
        .slice(1)
        .filter((row) => row[0]?.trim()).length;
      if (!members) throw new Error('Empty roster');
      return { data: members };
    },
    ROSTER_TTL,
    now,
  );

  const readers: { [K in 'vote-chain' | 'helios' | 'siv']: (source: Extract<VoteChainSource | HeliosSource | SivSource, { kind: K }>) => Promise<Read<CountRead>> } = {
    'vote-chain': (source) => chain(source.round),
    helios: (source) => source.opensAt && now() < Date.parse(source.opensAt)
      ? Promise.resolve({ state: 'unavailable', observedAt: null, data: null })
      : helios(source.electionUuid),
    siv: sivTurnout,
  };

  return async function getPollTurnout(): Promise<TurnoutSnapshot> {
    const live = config.sources.filter((s): s is VoteChainSource | HeliosSource | SivSource => s.kind !== 'recorded');
    const needsRoster = config.sources.some(source =>
      ((source.kind === 'recorded' || source.kind === 'siv') && source.electorate === 'zcap-roster') ||
      (source.kind === 'siv' && source.compareRoster && now() < Date.parse(config.closesAt)));
    const [bodyReads, rosterRead, summaryRead, castRead, queueRead, hostRead] = await Promise.all([
      Promise.all(live.map((source) => (source.kind === 'vote-chain' ? readers['vote-chain'](source) : source.kind === 'helios' ? readers.helios(source) : readers.siv(source)))),
      needsRoster ? roster('zcap') : null,
      coinholders ? summary(coinholders.round) : null,
      coinholders && casts ? casts(coinholders.round) : null,
      coinholders && queue ? queue(coinholders.round) : null,
      coinholders && !announced ? hostReadings(coinholders.round) : null,
    ]);
    const seed = coinholders && castCheckpoint(coinholders.round, now());
    const castReading = castRead?.data || !seed ? castRead : { state: 'stale' as const, data: seed.count, observedAt: new Date(seed.time).toISOString() };
    const snapshot = buildSnapshot(
      config,
      {
        bodies: Object.fromEntries(live.map((source, i) => [source.id, bodyReads[i]])),
        roster: rosterRead?.data ?? null,
        // An announced ballot has its own choice labels and may close before the panels.
        chainStatus: announced ? null : summaryRead?.data?.status ?? null,
        casts: castReading ?? undefined,
        queue: queueRead ?? undefined,
      },
      now(),
    );
    if (announced && summaryRead) {
      const checked = Date.parse(snapshot.checkedAt);
      const summary = summaryRead.data;
      const status = checked >= Date.parse(chainDeadline) ? summary?.status ?? null : null;
      snapshot.coinholderPhase = pollPhase({ ...config, closesAt: chainDeadline }, status, checked);
      const released = status === 'finalized' ? summary?.questions[0]?.results : undefined;
      const ordered = released && released.length === announced.choices.length
        ? announced.choices.map(choice => released.find(answer => answer.label === choice.chainLabel))
        : null;
      const answers = ordered?.every(answer => answer !== undefined) ? ordered : null;
      if (answers) snapshot.questions[0].results = answers;
      snapshot.coinholder = {
        state: summaryRead.state, observedAt: summaryRead.observedAt,
        data: summary && { shares: summary.totalShares, weights: answers?.map(answer => answer.zec) ?? null },
      };
      return snapshot;
    }
    if (!coinholders || !hostRead?.data) return snapshot;
    const panelSources = config.sources.filter((s): s is HeliosSource | SivSource => s.kind === 'helios' || s.kind === 'siv');
    const readings = await Promise.all(panelSources.map((source) => panelReading(source.id)));
    // SIV's own count of accepted votes is fresher than the saved history: the turnout panel follows it when it is ahead.
    const bodies = snapshot.bodies.map((body) => {
      const index = panelSources.findIndex((source) => source.id === body.id && source.kind === 'siv');
      const accepted = index < 0 ? null : (readings[index].data?.accepted ?? null);
      if (accepted === null || (body.value !== null && accepted <= body.value)) return body;
      const at = new Date(now()).toISOString();
      return { ...body, value: accepted, state: 'live' as const, observedAt: at, series: [...body.series, { at, value: accepted }] };
    });
    const miners = minerResult((await minerReading('nu7-1')).data ?? null);
    const panels = panelSources.map((source, i) => {
      const body = snapshot.bodies.find((b) => b.id === source.id);
      return panelResult({
        id: source.id, name: source.name, kind: source.kind, manager: source.kind === 'siv' ? 'Zcash Foundation' : null,
        sources: source.kind === 'siv'
          ? [{ label: 'SIV election', href: `https://siv.org/election/${source.electionId}` }]
          : [{ label: 'Helios election', href: `${heliosUrls(source.electionUuid).election}/view` }],
        ballots: body?.value ?? null, eligible: body?.eligible ?? null, reading: readings[i].data ?? null, closesAt: config.closesAt, now: now(),
      });
    });
    // A panel whose own page cannot be read: its tally as copied by hand, with the checks the copy allows.
    const copied = config.sources
      .filter((s): s is RecordedSource & { tally: RecordedTally } => s.kind === 'recorded' && Boolean(s.tally))
      .map((source) => recordedResult({
        id: source.id, name: source.name, questions: config.questions.length, tally: source.tally, released: now() >= Date.parse(config.closesAt),
        sources: [{ label: source.liveLabel ?? 'Tally', href: source.liveUrl }],
      }));
    const castCount = castReading?.data ? Object.values(castReading.data.questions).reduce((sum, n) => sum + n, 0) : null;
    return {
      ...snapshot,
      bodies,
      result: { labels: config.questions.map((q) => ({ id: q.id, label: q.label })), panels: [...panels, ...copied, miners], ...verifyResult({
        round: coinholders.round,
        closesAt: config.closesAt,
        questions: config.questions.map((q) => ({ id: q.id, label: q.label })),
        hosts: hostRead.data,
        casts: castCount,
        sharesOnChain: snapshot.bodies.find((body) => body.id === coinholders.id)?.value ?? null,
        queue: queueRead?.data ? { waiting: queueRead.data.waiting, servers: queueRead.data.servers, asked: queueRead.data.asked } : null,
        published: PUBLISHED_RESULTS[coinholders.round] ?? null,
        sources: VOTE_CHAIN_HOSTS.map((host) => ({ label: host.name, href: voteSummaryUrl(host.origin, coinholders.round) })),
        now: now(),
      }) },
    };
  };
}

function announcedProvider(
  { title, ballot }: { title: string; ballot: AnnouncedBallot },
  network: Pick<VoteChainSource, 'queueServers' | 'earlier'>,
  previousZcap: SivSource['previous'],
) {
  const sources = ballot.electorates.flatMap<HeliosSource | SivSource | VoteChainSource>(panel => {
    if (panel.source === 'pending' || panel.source === 'miners') return [];
    if (panel.source === 'vote-chain') return [{
      id: 'coinholders', kind: 'vote-chain', name: panel.name, slot: 3, logos: WALLET_LOGOS,
      round: panel.round, previous: null, ...network,
    }];
    const common = { name: panel.name, slot: 1 as const, logos: [{ src: panel.logo, name: panel.name, shape: 'round' as const }], previous: null };
    if (panel.source === 'helios') return [{ ...common, id: panel.electionUuid, electionUuid: panel.electionUuid, kind: 'helios', opensAt: panel.opensAt }];
    const history = Object.values(SIV_POLLS).find(poll => poll.electionId === panel.electionId);
    if (!history) throw new Error('Missing SIV history for this election');
    const historyUrl = new URL(history.file, ZCAP_HISTORY_URL).href;
    return [{ ...common, id: panel.electionId, kind: 'siv', electionId: panel.electionId,
      liveUrl: sivElectionUrl(panel.electionId), historyUrl, readings: [], electorate: null,
      compareRoster: true, previous: previousZcap }];
  });
  const turnout = createTurnoutProvider(fetch, Date.now, {
    round: title, opensAt: new Date(ballot.opensOn).toISOString(), closesAt: ballot.closesAt,
    previousLabel: network.earlier?.label ?? '', questions: [{ id: 1, label: ballot.question }], sources,
  }, ballot);
  const getJson = jsonReader(fetch);
  // Keep this public tally separate from the SIV and Helios ballot histories.
  const readMiners = cachedRead(async () => {
    const data = await readSaplingMiners(fetch);
    return { data, observedAt: Date.parse(data.updatedAt) };
  }, TTL, Date.now);
  const released = cachedRead<{ counts: number[]; allowsBlank?: boolean }>(async election => {
    if (sources.some(source => source.kind === 'siv' && source.electionId === election)) {
      const base = `${SIV_API}/${election}`;
      const info = await getJson(`${base}/info`, HELIOS_LIMITS);
      if (!info || typeof info !== 'object' || !('has_decrypted_votes' in info) || info.has_decrypted_votes !== true) throw new Error('SIV tally not released');
      const [votes, accepted] = await Promise.all([getJson(`${base}/decrypted-votes`, HELIOS_LIMITS), getJson(sivCountUrl(election), HELIOS_LIMITS)]);
      return { data: { counts: sivChoiceTotals(info, votes, parseSivCount(accepted), ballot.choices) } };
    }
    const urls = heliosUrls(election);
    const [design, tally] = await Promise.all([getJson(urls.election, HELIOS_LIMITS), getJson(urls.result, HELIOS_LIMITS)]);
    return { data: heliosChoiceTotals(election, design, tally, ballot.choices) };
  }, TTL, Date.now);
  return async (): Promise<TurnoutSnapshot> => {
    const [snapshot, miners] = await Promise.all([turnout(), readMiners('sapling-pause')]);
    snapshot.miners = miners;
    const close = Date.parse(ballot.closesAt);
    if (Date.parse(snapshot.checkedAt) < close) return snapshot;
    await Promise.all(snapshot.bodies.map(async body => {
      if (body.kind === 'vote-chain' || body.value === null) return;
      // A cached pre-close count or a stale tally can turn missing answers into spurious blanks.
      if (body.state !== 'live' || !body.observedAt || !(Date.parse(body.observedAt) >= close)) return;
      const { data, state } = await released(body.id);
      if (!data || state !== 'fetched') return;
      const gap = body.value - data.counts.reduce((sum, count) => sum + count, 0);
      if (gap < 0 || (data.allowsBlank === false && gap !== 0)) {
        body.tallyMismatch = true;
        return;
      }
      body.releasedCounts = data.counts;
      if (data.allowsBlank) body.blankBallots = gap;
    }));
    return snapshot;
  };
}

const providers = {
  'nu7-1': createTurnoutProvider(),
  'sapling-pause': announcedProvider(POLLS['sapling-pause'], {
    queueServers: SAPLING_QUEUE_SERVERS,
    // Finalized share summary and all five indexed cast counts through zvote-1 block 13,185,834.
    earlier: {
      label: 'NU7.1 poll (5 questions)', casts: 19_500, shares: 308_751,
      source: voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, NU71_ROUND),
    },
  }, { value: 146, eligible: 202, note: 'NU7.1', source: 'https://zfnd.org/zcap-polling-results-nu7-1/' }),
} satisfies Record<PollId, () => Promise<TurnoutSnapshot>>;

export const getPollTurnout = (poll: PollId = 'nu7-1') => providers[poll]();
