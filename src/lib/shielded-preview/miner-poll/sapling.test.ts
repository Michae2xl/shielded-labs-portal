import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseSaplingMinerTally } from './sapling';

const upcoming = readFileSync(new URL('./fixtures/sapling-upcoming.html', import.meta.url), 'utf8');

// Minimal rendering of tally/tally.py. Counts are synthetic, with answers deliberately reordered.
const command = 'miner-poll tally --election sapling-pause --options 3 --network mainnet --start 3722500 --end 3753600';
const fmt = (value: number) => value.toLocaleString('en-US');

function page(tallied: number, final = false) {
  const status = tallied < 31_101 ? 'Open' : final ? 'Final' : 'Awaiting confirmations';
  const note = tallied < 31_101 ? 'Voting closes at block 3,753,600.'
    : final ? 'Block 3,753,600 has 100 confirmations. Its hash is <code>' + 'a'.repeat(64) + '</code>.'
    : 'The tally is final once block 3,753,600 has 100 confirmations.';
  const ballots = tallied > 1 ? 6 : 0;
  const tile = (name: string, value: string, detail: string) =>
    `<div><h3>${name}</h3><p class="big">${value}</p><p>${detail}</p></div>`;
  const share = (n: number) => (100 * n / tallied).toFixed(1) + '%';
  const row = (name: string, n: number) =>
    `<li><span class="key"></span>${name} <b>${share(n)}</b> <small>${fmt(n)}</small></li>`;
  const section = `<section>
    <h3>Do you support temporarily disabling withdrawals in the Sapling pool on January 12th, 2027, until the quantum recovery circuits are live?</h3>
    <ul class="legend">
      ${row('No fixed date. Pause Sapling only if there is demonstrable risk of an imminent threat.', ballots && 3)}
      ${row('Do not set any policy. The decision is deferred.', ballots && 1)}
      ${row('Support: Schedule the pause for January 12th.', ballots && 2)}
      ${row('No answer', tallied - ballots)}
    </ul></section>`;
  return `<main><h1>Miner poll on pausing Sapling withdrawals</h1>
    <p>Each Mainnet block from 3,722,500 to 3,753,600 counts once.</p>
    <div class="tiles">
      ${tile('Status', status, note)}
      ${tile('Blocks tallied', fmt(tallied), 'of 31,101 (' + (100 * tallied / 31_101).toFixed(1) + '%)')}
      ${tile('Blocks with a ballot', fmt(ballots), share(ballots) + ' of the blocks tallied')}
    </div>
    <h2>Results</h2>${section}
    <footer><p>Updated 2026-12-28 01:02 UTC, through Mainnet block ${fmt(3_722_499 + tallied)}.</p>
      <pre><code>${command}</code></pre></footer></main>`;
}

describe('Sapling miner tally', () => {
  it('keeps pre-opening results and height absent while reporting explicit zero totals', () => {
    expect(parseSaplingMinerTally(upcoming)).toEqual({
      updatedAt: '2026-12-24T21:03:00.000Z', height: null, tallied: 0, withBallot: 0, phase: 'upcoming', counts: null,
    });
    expect(() => parseSaplingMinerTally(upcoming.replace('>0</p>', '>1</p>'))).toThrow();
    expect(() => parseSaplingMinerTally(upcoming.replace('UTC.', 'UTC, through Mainnet block 3,722,500.'))).toThrow();
  });

  it('distinguishes no ballots at the start height from no data and orders counts by portal choice', () => {
    expect(parseSaplingMinerTally(page(1))).toMatchObject({ phase: 'counting', height: 3_722_500, counts: [0, 0, 0] });
    expect(parseSaplingMinerTally(page(10))).toMatchObject({
      phase: 'counting', height: 3_722_509, tallied: 10, withBallot: 6, counts: [2, 3, 1],
    });
  });

  it('allows the same exact rounding tie as the Python tally', () => {
    // 1 of 16 is 6.25%, which Python prints as 6.2% and JS toFixed as 6.3%.
    expect(parseSaplingMinerTally(page(16).replace('6.3%', '6.2%')).counts).toEqual([2, 3, 1]);
  });

  it('requires explicit end block confirmation evidence even though the through height stays at the end', () => {
    expect(parseSaplingMinerTally(page(31_101))).toMatchObject({ phase: 'confirming', height: 3_753_600 });
    const final = page(31_101, true);
    expect(parseSaplingMinerTally(final)).toMatchObject({ phase: 'final', height: 3_753_600, counts: [2, 3, 1] });
    expect(() => parseSaplingMinerTally(final.replace('a'.repeat(64), 'not a hash'))).toThrow();
    expect(() => parseSaplingMinerTally(final.replace('100 confirmations', '99 confirmations'))).toThrow();
    expect(() => parseSaplingMinerTally(final.replace('Block 3,753,600', 'Block 3,753,599'))).toThrow();
    expect(() => parseSaplingMinerTally(page(31_101).replace('Awaiting confirmations', 'Final'))).toThrow();
  });

  it.each([
    ['Miner poll on pausing Sapling withdrawals', 'NU7.1 miner poll'],
    ['--election sapling-pause', '--election nu7-1'],
    ['--start 3722500', '--start 3722501'],
    ['of 31,101', 'of 31,100'],
    ['60.0% of the blocks', '6.0% of the blocks'],
    ['(0.0%)', '(15.0%)'],
    ['<b>30.0%</b>', '<b>80.0%</b>'],
    ['for January 12th.', 'for January 15th.'],
    ['support temporarily', 'oppose temporarily'],
    ['through Mainnet block 3,722,509', 'through Mainnet block 3,722,510'],
    ['2026-12-28', '2026-02-30'],
    ['Open', 'Final'],
    ['Blocks with a ballot', 'Blocks tallied'],
    ['class="big">6', 'class="big">5'],
    ['No fixed date.', 'Do not set any policy.'],
    ['Do not set any policy.', 'Abstain'],
    ['No answer', 'Unknown'],
    ['<small>4</small>', '<small>5</small>'],
    ['<small>2</small>', '<small>2%</small>'],
    ['</ul>', '<li>No answer <b>0.0%</b> <small>0</small></li></ul>'],
    ['</main>', '<aside class="demo">Sample</aside></main>'],
  ])('rejects mismatched %s', (from, to) => {
    expect(() => parseSaplingMinerTally(page(10).replace(from, to))).toThrow();
  });
});
