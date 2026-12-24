import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import MinerSentiment, { MinerCard } from './miner-sentiment';
import * as turnout from './poll-turnout';
import { POLLS } from '@/lib/shielded-preview/governance-polls';
import type { MinerReading, SaplingMinerReading } from '@/lib/shielded-preview/miner-poll/poll';

const reading: MinerReading = {
  updatedAt: '2026-11-19T15:00:00Z', phase: 'upcoming', height: 3_589_939, tallied: 0, withBallot: 0, questions: null,
};
const render = (data: MinerReading | null, failed = false) => renderToStaticMarkup(createElement(MinerCard, { reading: data, failed }));

const saplingReading: SaplingMinerReading = {
  updatedAt: '2026-12-24T21:03:00Z', phase: 'upcoming', height: null, tallied: 0, withBallot: 0, counts: null,
};
const renderSapling = (data: SaplingMinerReading | null, failed = false) =>
  renderToStaticMarkup(createElement(MinerCard, { poll: 'sapling-pause', reading: data, failed }));

describe('Sapling miner sentiment card', () => {
  it('keeps the shared layout and resources without inventing counts while loading or unavailable', () => {
    const loading = renderToStaticMarkup(createElement(MinerSentiment, { poll: 'sapling-pause' }));
    const unavailable = renderSapling(null, true);
    expect(loading).toContain('Loading the official tally');
    expect(unavailable).toContain('The official tally is unavailable');
    const archive = render({ ...reading, phase: 'final', questions: [{ id: 1, support: 0, oppose: 0, abstain: 0 }] });
    const headings = /<(dt|summary)>[^<]+<\/\1>/g;
    for (const html of [loading, unavailable]) {
      expect(html.match(headings)).toEqual(archive.match(headings));
      expect(html).toContain('id="round-miners"');
      expect(html.match(/<dd>—<\/dd>/g)).toHaveLength(2);
      expect(html).toContain('href="https://miner-poll.zfnd.org/"');
      expect(html).toContain('href="https://github.com/upbqdn/miner-poll/blob/main/sapling-pause.md"');
      expect(html).toContain('href="https://upbqdn.github.io/miner-poll/"');
      expect(html).toContain('href="https://forum.zcashcommunity.com/t/miner-sentiment-poll-pausing-sapling-withdrawals/60513"');
      expect(html).not.toMatch(/nu7|Not started|Final tally|<dd>0<|<td>/i);
    }
  });
  it('keeps stale miner readings distinct from missing data even if the rest of the poll refreshed', () => {
    const feed = vi.spyOn(turnout, 'usePollTurnout');
    const snapshot = {
      round: 'Sapling pause poll', opensAt: '2026-12-23T00:00:00Z', closesAt: '2027-01-05T23:59:00Z',
      checkedAt: saplingReading.updatedAt, previousLabel: '', phase: 'open' as const, bodies: [], questions: [],
    };
    try {
      feed.mockReturnValue({ snapshot, failed: false });
      const renderFeed = () => renderToStaticMarkup(createElement(MinerSentiment, { poll: 'sapling-pause' }));
      expect(renderFeed()).toContain('The official tally is unavailable');
      expect(feed).toHaveBeenCalledWith('sapling-pause');
      feed.mockReturnValue({ snapshot: { ...snapshot, miners: {
        data: saplingReading, observedAt: saplingReading.updatedAt, state: 'stale',
      } }, failed: false });
      const stale = renderFeed();
      expect(stale).toContain('Not started');
      expect(stale).toContain('Showing the last reading received');
    } finally {
      feed.mockRestore();
    }
  });
  it('reports official zeros before opening without treating a missing height as the mainnet tip', () => {
    const html = renderSapling(saplingReading);
    expect(html).toContain('Not started');
    expect(html).toContain('Opens at block 3,722,500');
    expect(html).toContain('3,722,500 to 3,753,600, inclusive');
    expect(html).toContain('of 31,101 eligible blocks (0.0%)');
    expect(html.match(/<dd>0<\/dd>/g)).toHaveLength(2);
    expect(html).toContain('24 Dec, 21:03 UTC');
    expect(html).toContain('Results will appear once voting opens.');
    expect(html).not.toMatch(/Tallied through block|Mainnet block|NaN|<td>|% of tallied/);
  });
  it('pairs each public coinbase tag with its choice and includes the published verification command', () => {
    const html = renderSapling(saplingReading);
    POLLS['sapling-pause'].ballot.choices.forEach(({ label }, i) => {
      expect(html).toContain(`<code>zpoll:sapling-pause:${i + 1}/</code> ${label}`);
    });
    expect(html).toContain('100 confirmations, at block 3,753,699');
    expect(html).toContain('miner-poll tally --election sapling-pause --options 3 --network mainnet --start 3722500 --end 3753600</code>');
    expect(html).toContain('Copy command');
  });
  it('reports provisional counts in ballot order, including unanswered blocks, and marks stale readings', () => {
    const html = renderSapling({ ...saplingReading, phase: 'counting', height: 3_722_699, tallied: 200, withBallot: 50, counts: [20, 25, 5] }, true);
    expect(html).toContain('Provisional tally');
    expect(html).toContain('Tallied through block 3,722,699');
    expect(html).toContain('of 31,101 eligible blocks (0.6%)');
    expect(html).toContain('25.0% of tallied blocks');
    expect(html).toContain('Showing the last reading received');
    expect(html).toContain(POLLS['sapling-pause'].ballot.question);
    expect(html).toContain('<th scope="col">12 Jan pause</th><th scope="col">Risk-triggered pause</th><th scope="col">Defer policy</th><th scope="col">No answer</th>');
    expect(html).toContain('<td>20</td><td>25</td><td>5</td><td>150</td>');
    expect(html).not.toMatch(/Oppose|Abstain|Final tally/);
  });
  it('waits for the official final phase even after all eligible blocks have been tallied', () => {
    const last: SaplingMinerReading = { ...saplingReading, phase: 'confirming', height: 3_753_600, tallied: 31_101, withBallot: 1, counts: [0, 1, 0] };
    expect(renderSapling(last)).toContain('Awaiting final tally');
    const final = renderSapling({ ...last, phase: 'final' });
    expect(final).toContain('Final tally');
    expect(final).toContain('<td>0</td><td>1</td><td>0</td><td>31,100</td>');
  });
});

describe('NU7.1 miner sentiment card', () => {
  it('shows the tally source even when the counts are unavailable', () => {
    const html = render(null, true);
    expect(html).toContain('The official tally is unavailable');
    expect(html).toContain('href="https://upbqdn.github.io/miner-poll/tally/nu7-1.html"');
    expect(html).toContain('Ballot builder source');
    expect(html).not.toContain('href="https://miner-poll.zfnd.org/"');
    expect(html).not.toContain('href="https://upbqdn.github.io/miner-poll/"');
    expect(html).not.toContain('<dt>Blocks with a ballot</dt>');
    expect(html).toContain('Verify the tally');
  });
  it('shows verified pre-opening counts and block distance', () => {
    const html = render(reading);
    expect(html).toContain('Not started');
    expect(html).toContain('Opens in 1,261 blocks');
    expect(html).not.toContain('Results by question');
    expect(html).not.toContain('No blocks tallied yet');
    expect(html).toContain('of 38,451 eligible blocks');
  });
  it('shows the official command and explains how to compare readings', () => {
    const html = render(null, true);
    expect(html).toContain('miner-poll tally --election nu7-1 --options 3,3,3,3,3 --network mainnet --start 3591200 --end 3629650 --addr 127.0.0.1:8232');
    expect(html).toContain('tallied_through_height');
    expect(html).toContain('blocks_with_ballot');
    expect(html).toContain('Copy command');
  });
  it('uses the whole window for progress and tallied blocks for ballot coverage', () => {
    const html = render({ ...reading, phase: 'counting', tallied: 200, withBallot: 50 });
    expect(html).toContain('of 38,451 eligible blocks (0.5%)');
    expect(html).toContain('25.0% of tallied blocks');
  });
  it('preserves a previous reading on refresh failure and separates abstentions from unanswered blocks', () => {
    const html = render({ ...reading, phase: 'counting', tallied: 10, withBallot: 5,
      questions: [{ id: 1, support: 2, oppose: 0, abstain: 1 }] }, true);
    expect(html).toContain('Showing the last reading received');
    expect(html).toContain('<td>2</td><td>0</td><td>1</td><td>7</td>');
  });
});
