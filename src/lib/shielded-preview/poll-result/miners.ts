import { eligibleBlocks, minerPoll, type MinerReading } from '../miner-poll/poll';
import type { PanelResult, ResultCheck } from './view';

const N = new Intl.NumberFormat('en-US');
const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

/**
 * The miners' answers as the results show them: blocks per answer from the official tally, once it is final.
 * Shares are of every block tallied, as the official page gives them, so a block with no answer counts against all three.
 */
export function minerResult(reading: MinerReading | null): PanelResult {
  const questions = reading?.questions ?? null;
  const fits = questions !== null && questions.length === 5 && questions.every((q) => q.support + q.oppose + q.abstain <= (reading?.withBallot ?? 0));
  const checks: ResultCheck[] = [
    {
      id: 'read', label: 'Official tally read',
      state: reading ? 'passed' : 'pending',
      detail: reading ? `Updated ${WHEN.format(new Date(reading.updatedAt))} UTC, at Mainnet block ${N.format(reading.height)}.` : 'The official tally is not answering.',
    },
    {
      id: 'range', label: 'Every block of the range tallied',
      state: reading?.tallied === eligibleBlocks ? 'passed' : 'pending',
      detail: `${reading ? N.format(reading.tallied) : '—'} of ${N.format(eligibleBlocks)} blocks, from ${N.format(minerPoll.start)} to ${N.format(minerPoll.end)}.`,
    },
    {
      id: 'final', label: `Tally final after ${minerPoll.confirmations} confirmations`,
      state: reading?.phase === 'final' ? 'passed' : 'pending',
      detail: reading?.phase === 'final' ? 'The official tally is marked final.' : 'The official tally is provisional.',
    },
    {
      id: 'counted', label: 'No question counts more answers than blocks with a ballot',
      state: reading?.phase === 'final' ? (fits ? 'passed' : 'failed') : 'pending',
      detail: reading ? `${N.format(reading.withBallot)} blocks carry a ballot.` : 'Compared when the tally is final.',
    },
  ];
  const final = reading?.phase === 'final' && fits && questions !== null;
  return {
    id: 'miners', name: 'Miners', system: 'Coinbase ballots · Zcash Foundation tally',
    ballots: reading?.withBallot ?? null, eligible: eligibleBlocks, unit: 'blocks', base: final ? reading.tallied : undefined,
    questions: final ? Object.fromEntries(questions.map((q) => [q.id, [{ label: 'Support', zec: q.support }, { label: 'Oppose', zec: q.oppose }, { label: 'Abstain', zec: q.abstain }]])) : {},
    checks, sources: [{ label: 'Miner poll tally', href: minerPoll.tally }],
  };
}
