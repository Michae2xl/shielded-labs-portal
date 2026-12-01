import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMinerTally } from '../miner-poll/parse';
import { eligibleBlocks } from '../miner-poll/poll';
import { minerResult } from './miners';

// The official page as it stood on 1 Dec 2026, 02:02 UTC, while the tally was provisional.
const page = readFileSync(new URL('./fixtures/miner-poll-provisional.html', import.meta.url), 'utf8');
const states = (result: ReturnType<typeof minerResult>) => Object.fromEntries(result.checks.map((check) => [check.id, check.state]));

describe('the miners in the results', () => {
  it('reads the answers per question from the official page', () => {
    const reading = parseMinerTally(page);
    expect(reading).toMatchObject({ height: 3_629_524, tallied: 38_325, withBallot: 8_517, phase: 'counting' });
    expect(reading.questions).toEqual([
      { id: 1, support: 0, oppose: 2, abstain: 8_515 }, { id: 2, support: 2, oppose: 0, abstain: 8_515 }, { id: 3, support: 0, oppose: 0, abstain: 8_517 },
      { id: 4, support: 0, oppose: 0, abstain: 8_517 }, { id: 5, support: 2, oppose: 8_515, abstain: 0 },
    ]);
  });
  it('shows no figures while the tally is provisional', () => {
    const result = minerResult(parseMinerTally(page));
    expect(states(result)).toEqual({ read: 'passed', range: 'pending', final: 'pending', counted: 'pending' });
    expect(result.questions).toEqual({});
    expect(states(minerResult(null)).read).toBe('pending');
  });
  it('shows the final tally as shares of every block tallied', () => {
    const reading = { ...parseMinerTally(page), tallied: eligibleBlocks, phase: 'final' as const };
    const result = minerResult(reading);
    expect(states(result)).toEqual({ read: 'passed', range: 'passed', final: 'passed', counted: 'passed' });
    expect(result).toMatchObject({ unit: 'blocks', base: eligibleBlocks });
    expect(result.questions[5]).toEqual([{ label: 'Support', zec: 2 }, { label: 'Oppose', zec: 8_515 }, { label: 'Abstain', zec: 0 }]);
    const over = minerResult({ ...reading, withBallot: 100 });
    expect(states(over).counted).toBe('failed');
    expect(over.questions).toEqual({});
  });
});
