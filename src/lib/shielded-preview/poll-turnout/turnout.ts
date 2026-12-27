import type { SaplingMinerReading } from '../miner-poll/poll';
import { participationSources as wallets } from '../governance-participation';
import type { CoinholderResult } from '../poll-result/view';
import { toSeries, type SeriesPoint } from './series';
import type { QueueServer, ShareQueue } from './share-queue';
import { type AnswerWeight, type CastCount, type ChainQuestion, type ChainRoundStatus, VOTE_CHAIN_HOSTS, voteSummaryUrl } from './vote-chain';
import zcapHistory from './zcap-history.json';
import { ZCAP_ELECTION_ID, ZCAP_STATUS_URL } from './siv-history';

/**
 * Turnout of an open poll while it runs, from public sources only: how many have voted in each body,
 * never how anyone voted. Percentages of the answers wait for the published results.
 *
 * Each body is one source in the record below. A source of a kind the portal already reads (the vote
 * chain, a Helios election, a count read by hand) is one more entry; a new kind of source needs its
 * reader in the provider and nothing else.
 */

/**
 * A source's chart colour, by the kind of body: 3 is the Zcash gold of the coinholder vote, 1 the ink every
 * panel shares. Each card is named, so the colour marks the kind of body, never which one; it never changes
 * when a source is added.
 */
export type Slot = 1 | 3;

export interface PreviousTurnout {
  /** The count in the last poll, or the low end when the record gives a range. */
  value: number;
  high?: number;
  /** Who could vote then, when published. */
  eligible?: number;
  /** Said after the count, e.g. "2.4M ZEC". */
  note?: string;
  source: string;
}
/** A mark shown on a body's card: an organization's logo (round) or a wallet's app icon (square). */
export interface SourceLogo {
  src: string;
  name: string;
  shape: 'round' | 'square';
  /** Where the mark leads: a wallet's own site, for anyone who wants to vote with it. */
  href?: string;
}
interface SourceBase {
  id: string;
  name: string;
  slot: Slot;
  logos: SourceLogo[];
  previous: PreviousTurnout | null;
}
/** Coinholders on Valar Group's shielded vote chain. */
export interface VoteChainSource extends SourceBase {
  kind: 'vote-chain';
  /** The vote-chain round, 64 hex characters. */
  round: string;
  /** The submission servers that hold this round's shares until their time; each publishes a queue summary. */
  queueServers?: QueueServer[];
  /** The last coinholder poll's final counts, in this poll's own units. */
  earlier?: EarlierPoll;
}
/** A finished coinholder poll: every cast and every share it put on the chain. */
export interface EarlierPoll {
  label: string;
  casts: number;
  shares: number;
  source: string;
}
/** A panel on Helios: the server reads its ballots and voter list. */
export interface HeliosSource extends SourceBase {
  kind: 'helios';
  electionUuid: string;
  /** Public voting can start after the overall poll opens. */
  opensAt?: string;
}
/** A panel whose count the server cannot read: read by hand from its public page. */
export interface RecordedSource extends SourceBase {
  kind: 'recorded';
  /** Where anyone can watch the count while the poll runs. */
  liveUrl: string;
  /** Said on the link to liveUrl, when it is not SIV. */
  liveLabel?: string;
  /** Each count read there, oldest first, with the time it was read. Add a line to record a new one. */
  readings: { ballots: number; at: string }[];
  /** Who may vote, when the voting tool does not say. */
  electorate: 'zcap-roster' | null;
  /** Who could vote, as the election's organizer published it after the close; from then on it replaces the roster. */
  eligibleAtClose?: { value: number; source: string };
  /** The panel's released tally, copied by hand when its own page cannot be read. */
  tally?: RecordedTally;
}
/**
 * A released tally copied by hand from what a panel's organizers sent. Its ballots carry no times, so the panel's
 * count shows as a total only, never as ballots per day.
 */
export interface RecordedTally {
  /** Ballots for Support, Oppose and Abstain on each question, in that order. */
  answers: Record<number, [number, number, number]>;
  /** Where the election ran and how its tally reached the portal. */
  system: string;
  /** Where the tally came from, and why: said beside the panel's source in the verification. */
  note: string;
  /** The organizers' post of the same tally in the results topic, once there is one and it matches. */
  posted: string | null;
}
/** SIV publishes totals, not vote timestamps; the hourly collector persists its observations. */
export interface SivSource extends Omit<RecordedSource, 'kind'> {
  kind: 'siv';
  electionId: string;
  /** Compare to public membership while open, without treating it as the eligible electorate. */
  compareRoster?: boolean;
  /** Round-specific history, augmented by the public SIV counter between hourly samples. */
  historyUrl?: string;
}
export type TurnoutSource = VoteChainSource | HeliosSource | RecordedSource | SivSource;

export const ZCAP_ROSTER = 'https://docs.google.com/spreadsheets/d/1pg_zSzigrxjdF-1oLz9WDzscglL2_1vzK4jTRNcXiCQ';

export interface PollTurnoutConfig {
  round: string;
  opensAt: string;
  closesAt: string;
  previousLabel: string;
  /** The coinholder ballot's questions, by the chain's question id. */
  questions: { id: number; label: string }[];
  sources: TurnoutSource[];
}

export const WALLET_LOGOS: SourceLogo[] = [
  { src: '/wallet-logos/vizor.png', name: 'Vizor', shape: 'square', href: wallets.vizor },
  { src: '/wallet-logos/zodl.png', name: 'ZODL', shape: 'square', href: wallets.zodl },
  { src: '/wallet-logos/zkool.png', name: 'Zkool', shape: 'square', href: wallets.zkool },
];

// The 14 submission servers listed for Sapling on 23 Dec in
// https://voting.valargroup.dev/prod/dynamic-voting-config.json. NU7.1 also had katz.
export const SAPLING_QUEUE_SERVERS: QueueServer[] = [
  { label: 'valargroup', origin: 'https://prod.vote-chain-primary.valargroup.org' },
  { label: 'ruzcash', origin: 'https://ru.zcash.space' },
  { label: 'Zcash Labs', origin: 'https://svote.zcashlabs.com' },
  { label: 'ShieldedLabs', origin: 'https://134-209-215-69.sslip.io' },
  { label: 'Legends', origin: 'https://mnval01.zcash.legends.sh' },
  { label: 'stardust-staking', origin: 'https://zvote-1.stardust.rest' },
  { label: 'zodl', origin: 'https://zvote.zodl.com' },
  { label: 'Keplr', origin: 'https://zvote.keplr.app' },
  { label: 'ZF', origin: 'https://zvote.zfnd.org' },
  { label: 'v.ombie.cash', origin: 'https://v.ombie.cash' },
  { label: 'Atlas Staking', origin: 'https://vote.atlasstaking.com' },
  { label: 'polkachu', origin: 'https://zvote.polkachu.com' },
  { label: 'Crosnest', origin: 'https://zvote.cros-nest.net' },
  { label: 'Cypherpunk', origin: 'https://vote.infra.cypherpunk.com' },
];

export const NU71_ROUND = '290ce255ee4c4d63457a55b3e72e07c579e44b6e578438a01c3eaad5c158991e';

/**
 * NU7.1 poll: polling opened on 16 Nov; the vote chain closes on 1 Dec at 02:59 UTC.
 * Sources: forum topic 58906 (timeline, post 133), topic 59366, the vote chain.
 */
export const NU7_1_TURNOUT: PollTurnoutConfig = {
  round: 'NU7.1 poll',
  opensAt: '2026-11-16T00:00:00Z',
  closesAt: '2026-12-01T02:59:00Z',
  previousLabel: 'NU7 scope, Sep 2026',
  questions: [
    { id: 1, label: 'Wind down ZCG' },
    { id: 2, label: 'Future Dev and Legal Defense Fund' },
    { id: 3, label: 'Zcash Adoption Pool' },
    { id: 4, label: "Maintain ZCG's funding" },
    { id: 5, label: '20-second blocks' },
  ],
  sources: [
    {
      kind: 'vote-chain',
      id: 'coinholders',
      name: 'Coinholders',
      slot: 3,
      // The wallets the organizers named for this round: "Participate using Vizor, ZODL, or Zkool" (topic 58906, post 133).
      logos: WALLET_LOGOS,
      round: NU71_ROUND,
      // The fifteen vote servers of the organizers' voting configuration (voting.valargroup.dev/prod/dynamic-voting-config.json, read 26 Nov).
      queueServers: [
        ...SAPLING_QUEUE_SERVERS,
        { label: 'katz', origin: 'https://207-180-214-226.sslip.io' },
      ],
      // NU7 scope poll, finalized: 6,677 cast_vote transactions and 104,092 shares on the vote chain (its summary, and the RPC's count of both events).
      earlier: {
        label: 'NU7 scope poll',
        casts: 6_677,
        shares: 104_092,
        source: 'https://prod.vote-chain-primary.valargroup.org/shielded-vote/v1/vote-summary/16eef7ebc77e0e04fb1c7329abfcc390f4a0c002964671ebb360914a3e5a3f11',
      },
      // The panel cards' "last poll" line counts ballots; casts and shares compare through `earlier` instead.
      previous: null,
    },
    {
      kind: 'siv',
      id: 'zcap',
      name: 'ZCAP',
      slot: 1,
      // The Zcash Foundation runs ZCAP; its mark is the Foundation's GitHub organization image.
      logos: [{ src: '/community-logos/zcash-foundation.png', name: 'Zcash Foundation', shape: 'round' }],
      liveUrl: ZCAP_STATUS_URL,
      electionId: ZCAP_ELECTION_ID,
      // Dated fallback if the hourly history cannot be read, including on a cold start.
      readings: zcapHistory.observations,
      electorate: 'zcap-roster',
      // The Foundation's count of eligible members for this poll, in its post of the results.
      eligibleAtClose: { value: 202, source: 'https://forum.zcashcommunity.com/t/nu7-1-polling-results/59819/6' },
      previous: { value: 135, eligible: 198, source: 'https://forum.zcashcommunity.com/t/nu7-sentiment-polls-results/57590/4' },
    },
    {
      kind: 'helios',
      id: 'zcash-brasil',
      name: 'Zcash Brasil',
      slot: 1,
      logos: [{ src: '/community-logos/zcash-brazil.png', name: 'Zcash Brasil', shape: 'round' }],
      electionUuid: 'b2b63125-8cee-4f9c-bab5-dd8d5de0d030',
      previous: null,
    },
    {
      // "NU7.1 Sentiment Poll (ZecHub)", open 16 Nov 16:45 to 1 Dec 02:59 UTC.
      kind: 'helios',
      id: 'zechub',
      name: 'ZecHub',
      slot: 1,
      logos: [{ src: '/community-logos/zechub.png', name: 'ZecHub', shape: 'round' }],
      electionUuid: 'c197ce1b-f97a-4a88-a6b5-6eb9914d7b4c',
      previous: null,
    },
    {
      kind: 'helios',
      id: 'engineering-caucus',
      name: 'Zcash Engineering Caucus',
      slot: 1,
      logos: [{ src: '/community-logos/engineering-caucus.png', name: 'Zcash Engineering Caucus', shape: 'round' }],
      electionUuid: 'ada93733-ac84-4add-b6d7-cee7bc6109a5',
      previous: null,
    },
    {
      // Its Helios election is private, so the server cannot read it: the organizers posted the tally in the forum's
      // results topic on 1 Dec, and its counts are copied below.
      kind: 'recorded',
      id: 'zcash-espanol',
      name: 'Zcash Español',
      slot: 1,
      logos: [{ src: '/community-logos/zcash-en-espanol.png', name: 'Zcash en español', shape: 'round' }],
      liveUrl: 'https://forum.zcashcommunity.com/t/nu7-1-polling-results/59819/10',
      liveLabel: "Organizers' post",
      readings: [{ ballots: 16, at: '2026-12-01T08:43:00Z' }],
      electorate: null,
      tally: {
        answers: { 1: [1, 15, 0], 2: [9, 6, 1], 3: [9, 5, 2], 4: [13, 1, 2], 5: [13, 1, 2] },
        system: "Helios, private election · organizers' post",
        note: "The election's administrator created it as a private Helios election, so its page cannot be read; the tally above was copied from the organizers' post in the forum's results topic.",
        posted: 'https://forum.zcashcommunity.com/t/nu7-1-polling-results/59819/10',
      },
      previous: null,
    },
  ],
};

// ---------- What the provider reads ----------

export type ReadState = 'fetched' | 'stale' | 'unavailable';
export interface Read<T> {
  state: ReadState;
  observedAt: string | null;
  data: T | null;
}
/** One body's count as read: now, and its running total over time. */
export interface CountRead {
  value: number;
  /** A fresh SIV counter can supplement the hourly observations. */
  liveCounter?: boolean;
  points: { at: number; value: number }[];
  /** Who may vote, when the source says. */
  eligible: number | null;
  /** True when the count itself is an estimate (revealed shares ÷ 16). */
  approximate: boolean;
  /** Accepted shares per question, without conversion to votes or people. */
  questions?: ChainQuestion[];
}
export interface TurnoutReads {
  bodies: Record<string, Read<CountRead> | undefined>;
  roster: number | null;
  chainStatus: ChainRoundStatus | null;
  casts?: Read<CastCount>;
  queue?: Read<ShareQueue>;
}

// ---------- What the route returns ----------

export type BodyState = 'live' | 'stale' | 'recorded' | 'unavailable';
export interface BodyTurnout {
  id: string;
  liveCounter?: boolean;
  name: string;
  slot: Slot;
  logos: SourceLogo[];
  kind: TurnoutSource['kind'];
  unit: 'ballots' | 'shares';
  value: number | null;
  /** Published counts in the selected ballot's own answer order, when released. */
  releasedCounts?: number[];
  /** Only for a released, optional Helios question reconciled with post-close turnout. */
  blankBallots?: number;
  /** A published tally failed reconciliation. Its answer counts are withheld. */
  tallyMismatch?: boolean;
  approximate: boolean;
  eligible: number | null;
  /** Said after who may vote: "eligible". */
  eligibleLabel: string | null;
  /** A reference for participation only. This number must never validate a ballot count. */
  listedMembers?: number;
  series: SeriesPoint[];
  /** snapshot: a current total without event history; recorded: observed panel totals. */
  timing: 'exact' | 'recorded' | 'approximate' | 'snapshot';
  state: BodyState;
  observedAt: string | null;
  source: { label: string; href: string };
  previous: { value: number; high: number | null; eligible: number | null; note: string | null; href: string } | null;
  /** An earlier round's running total, set on this round's clock (hours since each round's first vote); null when not recorded. */
  reference: { label: string; openedAt: string; points: SeriesPoint[] } | null;
}
export type PollPhase = 'upcoming' | 'open' | 'counting' | 'closed';
export interface TurnoutSnapshot {
  miners?: Read<SaplingMinerReading>;
  round: string;
  opensAt: string;
  closesAt: string;
  checkedAt: string;
  phase: PollPhase;
  /** Some rounds close coinholder voting before the panels. */
  coinholderPhase?: PollPhase;
  previousLabel: string;
  casts?: Read<CastCount>;
  /** Shares still held by the submission servers, and when they are due. */
  queue?: Read<ShareQueue>;
  /** The last coinholder poll's final casts and shares. */
  earlier?: EarlierPoll;
  bodies: BodyTurnout[];
  /** Accepted shares while the coinholder poll runs, then finalized ZEC weights in ballot order. */
  coinholder?: Read<{ shares: number; weights: number[] | null }>;
  /** Accepted coinholder shares per question, summed across answers. */
  questions: { id: number; label: string; shares: number | null; results?: AnswerWeight[] }[];
  /** The coinholder count and the checks made on it. */
  result?: CoinholderResult;
}

const STATE: Record<ReadState, BodyState> = { fetched: 'live', stale: 'stale', unavailable: 'unavailable' };

function sourceLink(source: TurnoutSource): { label: string; href: string } {
  if (source.kind === 'vote-chain') return { label: 'Vote chain API', href: voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, source.round) };
  if (source.kind === 'helios') return { label: 'Helios', href: `https://vote.heliosvoting.org/helios/elections/${source.electionUuid}/voters/list` };
  return { label: source.liveLabel ?? 'SIV', href: source.liveUrl };
}

function previousOf(source: TurnoutSource): BodyTurnout['previous'] {
  const p = source.previous;
  return p ? { value: p.value, high: p.high ?? null, eligible: p.eligible ?? null, note: p.note ?? null, href: p.source } : null;
}

export function pollPhase(config: PollTurnoutConfig, status: ChainRoundStatus | null, now: number): PollPhase {
  if (status === 'finalized') return 'closed';
  if (status === 'tallying' || now >= Date.parse(config.closesAt)) return 'counting';
  return now < Date.parse(config.opensAt) ? 'upcoming' : 'open';
}

function turnoutSeries(source: Exclude<TurnoutSource, RecordedSource>, data: CountRead | null, opensAt: number): SeriesPoint[] {
  // The share summary has no event times. Never substitute cast history for shares.
  if (!data || data.approximate || source.kind === 'vote-chain') return [];
  if (source.kind === 'siv' && source.historyUrl) {
    // Preserve every SIV observation without adding an assumed starting zero.
    return data.points.filter(p => p.at >= opensAt).map(p => ({ at: new Date(p.at).toISOString(), value: p.value }));
  }
  if (source.kind === 'helios' && source.opensAt) {
    // Show nothing before this panel opened. Keep the baseline even if a ballot
    // arrived in the same half-hour bucket.
    return [{ at: source.opensAt, value: 0 }, ...toSeries(data.points, Date.parse(source.opensAt))];
  }
  return toSeries([{ at: opensAt, value: 0 }, ...data.points], opensAt);
}

function readBody(source: Exclude<TurnoutSource, RecordedSource>, read: Read<CountRead> | undefined, opensAt: number): BodyTurnout {
  const data = read?.data ?? null;
  return {
    id: source.id,
    name: source.name,
    slot: source.slot,
    logos: source.logos,
    kind: source.kind,
    unit: source.kind === 'vote-chain' ? 'shares' : 'ballots',
    value: data?.value ?? null,
    approximate: data?.approximate ?? false,
    eligible: data?.eligible ?? null,
    eligibleLabel: data?.eligible == null ? null : 'eligible',
    series: turnoutSeries(source, data, opensAt),
    ...(data?.liveCounter && { liveCounter: true }),
    timing: source.kind === 'vote-chain' ? 'snapshot' : source.kind === 'siv' ? 'recorded' : data?.approximate ? 'approximate' : 'exact',
    state: read ? STATE[read.state] : 'unavailable',
    observedAt: read?.observedAt ?? null,
    source: sourceLink(source),
    previous: previousOf(source),
    reference: null,
  };
}

function recordedBody(source: RecordedSource | SivSource, eligible: number | null, opensAt: number): BodyTurnout {
  const readings = [...source.readings].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const last = readings.at(-1) ?? null;
  return {
    id: source.id,
    name: source.name,
    slot: source.slot,
    logos: source.logos,
    kind: source.kind,
    unit: 'ballots',
    value: last?.ballots ?? null,
    approximate: false,
    eligible,
    eligibleLabel: eligible === null ? null : 'eligible',
    // A tally copied by hand has no ballot times: its count is a total, not a running line.
    series: source.tally || !readings.length ? [] : toSeries([{ at: opensAt, value: 0 }, ...readings.map((r) => ({ at: Date.parse(r.at), value: r.ballots }))], opensAt),
    timing: 'recorded',
    state: last ? 'recorded' : 'unavailable',
    observedAt: last?.at ?? null,
    source: sourceLink(source),
    previous: previousOf(source),
    reference: null,
  };
}

/** Everything the panel shows, from the record and what was read. Answer weights are available only for a published tally. */
export function buildSnapshot(config: PollTurnoutConfig, reads: TurnoutReads, now: number): TurnoutSnapshot {
  const opensAt = Date.parse(config.opensAt);
  const closed = now >= Date.parse(config.closesAt);
  // Who could vote: the organizer's published count once the poll has closed, the roster while it runs.
  const electorateOf = (source: RecordedSource | SivSource) => (closed && source.eligibleAtClose ? source.eligibleAtClose.value : source.electorate === 'zcap-roster' ? reads.roster : null);
  const bodies = config.sources.map((source) => {
    const read = reads.bodies[source.id];
    if (source.kind === 'recorded' || (source.kind === 'siv' && !read?.data)) return recordedBody(source, electorateOf(source), opensAt);
    const body = readBody(source, read, opensAt);
    if (source.kind === 'siv' && source.compareRoster && !closed && reads.roster && reads.roster >= (body.value ?? 0)) {
      body.listedMembers = reads.roster;
    }
    if (source.kind === 'siv' && (source.electorate === 'zcap-roster' || source.eligibleAtClose)) {
      body.eligible = electorateOf(source);
      body.eligibleLabel = body.eligible === null ? null : 'eligible';
    }
    return body;
  });
  const chain = config.sources.find((s) => s.kind === 'vote-chain');
  const chainRead = chain ? (reads.bodies[chain.id]?.data ?? null) : null;
  const questions = new Map(chainRead?.questions?.map((q) => [q.id, q]));
  return {
    round: config.round,
    opensAt: config.opensAt,
    closesAt: config.closesAt,
    checkedAt: new Date(now).toISOString(),
    phase: pollPhase(config, reads.chainStatus, now),
    previousLabel: config.previousLabel,
    casts: reads.casts,
    queue: reads.queue,
    earlier: chain?.kind === 'vote-chain' ? chain.earlier : undefined,
    bodies,
    questions: config.questions.map((q) => ({
      id: q.id,
      label: q.label,
      shares: questions.get(q.id)?.shares ?? null,
      ...(reads.chainStatus === 'finalized' && questions.get(q.id)?.results ? { results: questions.get(q.id)?.results } : {}),
    })),
  };
}
