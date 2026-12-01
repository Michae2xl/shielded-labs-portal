import { z } from 'zod';
import type { PanelResult, ResultAnswer, ResultCheck, ResultLink } from './view';

/**
 * A community panel's released tally, read from where the panel votes. Only totals per answer leave this module:
 * no ballot, tracking number or voter is kept.
 */
export const PANEL_ANSWERS = ['Support', 'Oppose', 'Abstain'] as const;
/** The three answers in the order every panel lists them, in English or Portuguese. */
const ANSWER_WORDS = [/^(support|apoio|a favor)$/i, /^(oppose|sou contra|en contra)$/i, /^(abstain|abster-se|me abstengo)$/i];
export type PanelTally = { questions: Record<number, ResultAnswer[]>; ballots: number | null };

const count = z.number().int().nonnegative();
const answersOf = (row: number[]): ResultAnswer[] => PANEL_ANSWERS.map((label, i) => ({ label, zec: row[i] }));

/** A Helios election's released result: one row of counts per question, matched to the answers the election lists. */
export function parseHeliosResult(election: unknown, result: unknown, questions: number): PanelTally {
  const design = z.object({ questions: z.array(z.object({ answers: z.array(z.string()) })) }).parse(election).questions;
  const rows = z.array(z.array(count)).parse(result);
  if (design.length !== questions || rows.length !== questions) throw new Error('Unexpected number of questions');
  design.forEach((question, q) => {
    if (question.answers.length !== ANSWER_WORDS.length || rows[q].length !== ANSWER_WORDS.length || !question.answers.every((answer, i) => ANSWER_WORDS[i].test(answer.trim()))) throw new Error('Unexpected answers');
  });
  return { questions: Object.fromEntries(rows.map((row, q) => [q + 1, answersOf(row)])), ballots: null };
}

/** A SIV election's unlocked votes, counted per answer. A ballot may leave a question blank. */
export function parseSivResult(info: unknown, votes: unknown, questions: number): PanelTally | null {
  const design = z.object({
    has_decrypted_votes: z.boolean().optional(),
    ballot_design: z.array(z.object({ id: z.string().min(1), options: z.array(z.object({ name: z.string() })) })),
  }).parse(info);
  if (!design.has_decrypted_votes) return null;
  if (design.ballot_design.length !== questions) throw new Error('Unexpected number of questions');
  for (const question of design.ballot_design) {
    if (question.options.length !== ANSWER_WORDS.length || !question.options.every((option, i) => ANSWER_WORDS[i].test(option.name.trim()))) throw new Error('Unexpected answers');
  }
  const ballots = z.array(z.record(z.string(), z.unknown())).parse(votes);
  if (!ballots.length) return null;
  const tally = design.ballot_design.map(() => [0, 0, 0]);
  for (const ballot of ballots) {
    design.ballot_design.forEach((question, q) => {
      const answer = ballot[question.id];
      if (answer === undefined || answer === null || answer === '' || answer === 'BLANK') return;
      const index = typeof answer === 'string' ? ANSWER_WORDS.findIndex((word) => word.test(answer.trim())) : -1;
      if (index < 0) throw new Error('Unexpected answer on a ballot');
      tally[q][index]++;
    });
  }
  return { questions: Object.fromEntries(tally.map((row, q) => [q + 1, answersOf(row)])), ballots: ballots.length };
}

/** No question may count more answers than there are ballots. */
export function tallyFits(tally: PanelTally, ballots: number | null): boolean {
  const limit = tally.ballots ?? ballots;
  return limit === null || Object.values(tally.questions).every((answers) => answers.reduce((sum, a) => sum + a.zec, 0) <= limit);
}

/** What a panel's own system says about its election: the ballot, when voting ends, and the tally once released. */
export type PanelReading = {
  /** Five questions, each with Support, Oppose and Abstain, in that order. */
  ballotAsExpected: boolean;
  frozenAt: string | null;
  endsAt: string | null;
  tally: PanelTally | null;
  /** Votes the system accepted, when it says so apart from the tally. */
  accepted: number | null;
};
const heliosTime = (value: string | null | undefined) => (value ? `${value.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')}Z` : null);

/** A Helios election and, when its administrator has released it, the result. */
export function readHelios(election: unknown, result: unknown | null, questions: number): PanelReading {
  const facts = z.object({
    frozen_at: z.string().nullish(), voting_ends_at: z.string().nullish(), voting_extended_until: z.string().nullish(),
    questions: z.array(z.object({ answers: z.array(z.string()) })),
  }).parse(election);
  const ballotAsExpected = facts.questions.length === questions && facts.questions.every((q) => q.answers.length === ANSWER_WORDS.length && q.answers.every((answer, i) => ANSWER_WORDS[i].test(answer.trim())));
  return {
    ballotAsExpected,
    frozenAt: heliosTime(facts.frozen_at),
    endsAt: heliosTime(facts.voting_extended_until ?? facts.voting_ends_at),
    tally: result === null ? null : parseHeliosResult(election, result, questions),
    accepted: null,
  };
}

/** A SIV election, its count of accepted votes and, when the election manager has unlocked them, the votes. */
export function readSiv(info: unknown, numVotes: unknown | null, votes: unknown | null, questions: number): PanelReading {
  const facts = z.object({
    ballot_design_finalized: z.boolean().optional(),
    ballot_design: z.array(z.object({ options: z.array(z.object({ name: z.string() })) })),
  }).parse(info);
  const counts = numVotes === null ? null : z.object({ num_votes: count }).parse(numVotes);
  return {
    ballotAsExpected: facts.ballot_design_finalized === true && facts.ballot_design.length === questions && facts.ballot_design.every((q) => q.options.length === ANSWER_WORDS.length && q.options.every((option, i) => ANSWER_WORDS[i].test(option.name.trim()))),
    frozenAt: null,
    endsAt: null,
    tally: votes === null ? null : parseSivResult(info, votes, questions),
    accepted: counts?.num_votes ?? null,
  };
}

const N = new Intl.NumberFormat('en-US');
const SAME_ANSWERS = ANSWER_WORDS.length;
const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const when = (iso: string) => `${WHEN.format(new Date(iso))} UTC`;

/** A panel as the results show it: its tally once released, and each check made on what its own system publishes. */
export function panelResult(panel: {
  id: string; name: string; kind: 'siv' | 'helios'; manager: string | null; sources: ResultLink[];
  ballots: number | null; eligible: number | null; reading: PanelReading | null; closesAt: string; now: number;
}): PanelResult {
  const { reading, kind } = panel;
  const tally = reading?.tally ?? null;
  const cast = reading?.accepted ?? panel.ballots;
  const endsAt = reading?.endsAt ?? panel.closesAt;
  const closed = panel.now >= Date.parse(endsAt);
  const fits = tally ? tallyFits(tally, cast) : null;
  const most = tally ? Math.max(...Object.values(tally.questions).map((answers) => answers.reduce((sum, a) => sum + a.zec, 0))) : null;
  const releaser = kind === 'siv' ? 'election manager' : 'election administrator';
  const checks: ResultCheck[] = [
    {
      id: 'ballot', label: 'Ballot fixed: five questions, three answers each',
      state: reading ? (reading.ballotAsExpected ? 'passed' : 'failed') : 'pending',
      detail: reading ? (reading.ballotAsExpected ? (reading.frozenAt ? `Frozen on ${when(reading.frozenAt)}.` : 'The ballot design is final.') : 'The ballot differs from the five questions and three answers.') : `${kind === 'siv' ? 'SIV' : 'Helios'} is not answering.`,
    },
    {
      id: 'closed', label: 'Voting closed',
      state: closed ? 'passed' : 'pending',
      detail: `${closed ? 'Closed' : 'Closes'} ${when(endsAt)}${cast === null ? '' : `; ${N.format(cast)} ballots cast${panel.eligible === null ? '' : ` of ${N.format(panel.eligible)} eligible`}`}.`,
    },
    {
      id: 'released', label: `Tally released by the ${releaser}`,
      state: tally ? 'passed' : 'pending',
      detail: tally ? `Released on ${kind === 'siv' ? 'SIV' : 'Helios'}${panel.manager ? ` by ${panel.manager}` : ''}.` : 'Not released yet.',
    },
    kind === 'siv'
      ? {
          id: 'counted', label: 'Every accepted vote counted',
          state: tally ? (tally.ballots === reading?.accepted && fits ? 'passed' : 'failed') : 'pending',
          detail: tally ? `${N.format(tally.ballots ?? 0)} votes unlocked of ${reading?.accepted === null || reading?.accepted === undefined ? 'an unknown number' : N.format(reading.accepted)} accepted.` : 'Compared when the votes are unlocked.',
        }
      : {
          id: 'counted', label: 'No question counts more answers than ballots cast',
          state: tally ? (fits ? 'passed' : 'failed') : 'pending',
          detail: tally ? `At most ${N.format(most ?? 0)} answers on a question; ${cast === null ? 'ballot count not available' : `${N.format(cast)} ballots cast`}.` : 'Compared when the tally is released.',
        },
  ];
  return {
    id: panel.id, name: panel.name, system: `${kind === 'siv' ? 'SIV' : 'Helios'}${panel.manager ? ` · ${panel.manager}` : ''}`,
    ballots: tally?.ballots ?? cast, eligible: panel.eligible,
    questions: tally && checks.every((check) => check.state !== 'failed') ? tally.questions : {},
    checks, sources: panel.sources,
  };
}

/**
 * A panel whose tally was copied by hand from what its organizers sent: the checks the copy itself allows. Nothing of
 * it shows before the poll closes, like every other tally.
 */
export function recordedResult(panel: {
  id: string; name: string; questions: number; sources: ResultLink[]; released: boolean;
  tally: { answers: Record<number, number[]>; system: string; note: string; posted: string | null };
}): PanelResult {
  const rows = Array.from({ length: panel.questions }, (_, q) => panel.tally.answers[q + 1] ?? null);
  const complete = rows.every((row) => row !== null && row.length === SAME_ANSWERS && row.every((n) => Number.isInteger(n) && n >= 0));
  const totals = rows.map((row) => (row ?? []).reduce((sum, n) => sum + n, 0));
  const ballots = complete ? Math.max(...totals) : null;
  const even = complete && totals.every((total) => total === ballots);
  const later = 'Checked once the poll closes.';
  const checks: ResultCheck[] = [
    {
      id: 'ballot', label: 'Ballot: five questions, three answers each',
      state: !panel.released ? 'pending' : complete ? 'passed' : 'failed',
      detail: !panel.released ? later : complete ? 'Every question lists Support, Oppose and Abstain.' : 'The tally does not list each question with three answers.',
    },
    {
      id: 'counted', label: 'Every question adds up to the same ballots',
      state: !panel.released ? 'pending' : even ? 'passed' : 'failed',
      detail: !panel.released ? later : even ? `${N.format(ballots ?? 0)} answers on each question.` : `Answers per question: ${totals.map((total) => N.format(total)).join(', ')}.`,
    },
    {
      id: 'posted', label: 'Posted by the organizers in the results topic',
      state: panel.tally.posted ? 'passed' : 'pending',
      detail: panel.tally.posted ? 'Their post shows the same tally.' : "Not posted yet in the forum's results topic.",
    },
  ];
  return {
    id: panel.id, name: panel.name, system: panel.tally.system, ballots: panel.released ? ballots : null, eligible: null,
    questions: panel.released && complete && even ? Object.fromEntries(rows.map((row, q) => [q + 1, answersOf(row ?? [])])) : {},
    checks,
    sources: panel.tally.posted && !panel.sources.some((source) => source.href === panel.tally.posted)
      ? [...panel.sources, { label: "Organizers' post", href: panel.tally.posted }]
      : panel.sources,
    note: panel.tally.note,
  };
}
