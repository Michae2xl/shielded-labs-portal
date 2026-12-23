import { expect, it } from 'vitest';
import { POLLS, ballotPhase, pollId, selectedPoll } from './governance-polls';

it('opens the current poll at home and preserves NU7.1 bookmarks', () => {
  expect(selectedPoll(undefined, '')).toBe('sapling-pause');
  expect(selectedPoll(undefined, '#poll-results')).toBe('nu7-1');
  expect(selectedPoll(undefined, '#miner-sentiment')).toBe('nu7-1');
  expect(selectedPoll(undefined, '#round-ballot')).toBe('sapling-pause');
  expect(selectedPoll(pollId('sapling-pause'), '#poll-results')).toBe('sapling-pause');
  expect(selectedPoll(undefined, '#top')).toBe('sapling-pause');
  expect(pollId(['nu7-1', 'sapling-pause'])).toBe('nu7-1');
  expect(pollId('toString')).toBeUndefined();
});

it('closes the announced Sapling polls at the January 5 UTC deadline', () => {
  const ballot = POLLS['sapling-pause'].ballot;
  expect(ballotPhase(ballot, Date.parse('2026-12-22T23:59:59Z'))).toBe('upcoming');
  expect(ballotPhase(ballot, Date.parse('2026-12-23T18:00:00Z'))).toBe('open');
  expect(ballotPhase(ballot, Date.parse('2027-01-05T23:58:59Z'))).toBe('open');
  expect(ballotPhase(ballot, Date.parse('2027-01-05T23:59:00Z'))).toBe('closed');
});
