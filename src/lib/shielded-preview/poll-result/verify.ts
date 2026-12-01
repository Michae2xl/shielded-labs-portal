import { createHash } from 'node:crypto';
import { parseChainSummary, readFinalWeights, type AnswerWeight, type ChainRoundStatus } from '../poll-turnout/vote-chain';
import type { CoinholderResult, ResultCheck, ResultLink } from './view';

/** What one vote chain server answered: its summary of the round and, once finalized, its tally. Null when it gave no answer. */
export type HostReading = { name: string; summary: unknown | null; tally: unknown | null };
/**
 * The organizers' own posted result: ZEC per answer, in the order of the answers, for each question. An answer the
 * post does not give is null; a figure posted in whole ZEC is compared with the tally rounded to whole ZEC.
 */
export type PublishedResult = { href: string; questions: Record<number, (number | null)[]> };
export type VerifyInput = {
  round: string;
  closesAt: string;
  questions: { id: number; label: string }[];
  hosts: HostReading[];
  casts: number | null;
  sharesOnChain: number | null;
  queue: { waiting: number; servers: number; asked: number } | null;
  published: PublishedResult | null;
  sources: ResultLink[];
  now: number;
};

const N = new Intl.NumberFormat('en-US');
type Weights = Map<number, AnswerWeight[]>;
type HostView = { name: string; status: ChainRoundStatus | 'silent'; weights: Weights | null; error: string | null };

function readHost(host: HostReading, round: string): HostView {
  if (host.summary === null) return { name: host.name, status: 'silent', weights: null, error: null };
  let status: ChainRoundStatus = 'unknown';
  try {
    status = parseChainSummary(host.summary, round).status;
    if (status !== 'finalized') return { name: host.name, status, weights: null, error: null };
    if (host.tally === null) return { name: host.name, status, weights: null, error: null };
    return { name: host.name, status, weights: readFinalWeights(host.summary, host.tally, round), error: null };
  } catch (error) {
    // A finalized round whose tally cannot be matched to its summary stays finalized, with the reason.
    return { name: host.name, status, weights: null, error: error instanceof Error ? error.message : String(error) };
  }
}

const sameWeights = (a: Weights, b: Weights) =>
  a.size === b.size && [...a].every(([id, answers]) => {
    const other = b.get(id);
    return other?.length === answers.length && answers.every((answer, i) => other[i].label === answer.label && other[i].zec === answer.zec);
  });

/** One line per answer, in a fixed order, so anyone can hash the same text from the published tally. */
export function tallyText(weights: Weights): string {
  return [...weights].sort(([a], [b]) => a - b).flatMap(([id, answers]) => answers.map((answer, index) => `${id}/${index}/${answer.label}/${answer.zec}`)).join('\n');
}
export const tallyFingerprint = (weights: Weights) => createHash('sha256').update(tallyText(weights)).digest('hex');

const STATUS_WORD: Record<HostView['status'], string> = { active: 'open', tallying: 'tallying', finalized: 'finalized', pending: 'pending', unknown: 'unreadable', silent: 'not answering' };

/** The coinholder result as the panel shows it: every check is made here, from what the servers answered. */
export function verifyResult(input: VerifyInput): CoinholderResult {
  const hosts = input.hosts.map((host) => readHost(host, input.round));
  const closed = input.now >= Date.parse(input.closesAt);
  const answering = hosts.filter((host) => host.status !== 'silent');
  const finalized = hosts.filter((host) => host.status === 'finalized');
  const counted = hosts.filter((host): host is HostView & { weights: Weights } => host.weights !== null);
  const broken = finalized.filter((host) => host.error !== null);
  const weights = counted[0]?.weights ?? null;
  const expected = input.questions.length === 0 ? 0 : weights ? [...weights.values()].reduce((sum, answers) => sum + answers.length, 0) : 0;
  const rostered = weights !== null && weights.size === input.questions.length && input.questions.every((q) => weights.has(q.id));
  const statuses = hosts.map((host) => `${host.name}: ${STATUS_WORD[host.status]}`).join('; ');

  const checks: ResultCheck[] = [];
  checks.push({
    id: 'finalized', label: 'Round finalized on the vote chain',
    state: answering.length > 0 && finalized.length === answering.length ? 'passed' : 'pending',
    detail: `${statuses}.`,
  });

  const shares = input.sharesOnChain === null ? 'Shares on chain are not available' : `${N.format(input.sharesOnChain)} shares on chain${input.casts === null ? '' : ` from ${N.format(input.casts)} casts`}`;
  checks.push({
    id: 'shares', label: 'No share left in the queue',
    state: closed && input.queue?.waiting === 0 ? 'passed' : 'pending',
    detail: input.queue === null
      ? `${shares}; the submission servers are not answering.`
      : `${shares}; ${input.queue.waiting === 0 ? 'none' : N.format(input.queue.waiting)} waiting in the queue (${input.queue.servers} of ${input.queue.asked} servers answering).`,
  });

  checks.push({
    id: 'rows', label: 'A tally row for every answer',
    state: broken.length ? 'failed' : weights ? (rostered ? 'passed' : 'failed') : 'pending',
    detail: broken.length
      ? `${broken.map((host) => `${host.name}: ${host.error}`).join('; ')}.`
      : weights
        ? rostered ? `${expected} of ${expected} answers have a tally row equal to the summary.` : 'The tally does not cover the questions of this poll.'
        : 'Checked when the tally is published.',
  });

  const agree = counted.length > 1 && counted.every((host) => sameWeights(host.weights, counted[0].weights));
  checks.push({
    id: 'servers', label: 'Both servers publish the same tally',
    state: counted.length > 1 ? (agree ? 'passed' : 'failed') : 'pending',
    detail: counted.length > 1
      ? agree ? `${counted.map((host) => host.name).join(' and ')} return identical rows.` : `${counted.map((host) => host.name).join(' and ')} return different rows.`
      : counted.length === 1 ? `Only ${counted[0].name} has published the tally so far.` : `${hosts.map((host) => host.name).join(' and ')}.`,
  });

  const posted = input.published ? Object.values(input.published.questions).flat().filter((zec): zec is number => zec !== null) : [];
  const matches = weights !== null && input.published !== null && input.questions.every((q) => {
    const ours = weights.get(q.id);
    const theirs = input.published?.questions[q.id];
    return ours !== undefined && theirs?.length === ours.length && theirs.some((zec) => zec !== null)
      && ours.every((answer, i) => theirs[i] === null || (Number.isInteger(theirs[i]) ? Math.round(answer.zec) : answer.zec) === theirs[i]);
  });
  const whole = posted.length > 0 && posted.every((zec) => Number.isInteger(zec));
  checks.push({
    id: 'published', label: 'Matches the organizers’ published result',
    state: weights && input.published ? (matches ? 'passed' : 'failed') : 'pending',
    detail: input.published
      ? weights ? (matches ? `All ${N.format(posted.length)} posted figures equal the tally${whole ? ' in whole ZEC' : ''}.` : 'At least one posted figure differs from the tally.') : 'Compared when the tally is published.'
      : 'No result has been posted yet.',
  });

  const final = weights !== null && rostered && broken.length === 0;
  return {
    phase: final ? 'final' : closed || hosts.some((host) => host.status === 'tallying' || host.status === 'finalized') ? 'counting' : 'open',
    closesAt: input.closesAt,
    checkedAt: new Date(input.now).toISOString(),
    questions: final ? input.questions.map((q) => ({ id: q.id, label: q.label, answers: weights.get(q.id) ?? [] })) : [],
    checks,
    fingerprint: final ? tallyFingerprint(weights) : null,
    sources: input.published ? [...input.sources, { label: 'Organizers’ result', href: input.published.href }] : input.sources,
  };
}
