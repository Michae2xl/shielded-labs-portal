import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { POLLS, SAPLING_COINHOLDERS } from '@/lib/shielded-preview/governance-polls';
import { buildSnapshot, type TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import CoinholderResult from './coinholder-result';
import PollResults from './poll-results';


const ballot = POLLS['sapling-pause'].ballot;
const [brasil, panel] = ballot.electorates.filter(group => group.source === 'helios');
const close = Date.parse(ballot.closesAt);

function sapling(now: number, releasedCounts?: number[], eligible: number | null = 12, coinholder?: TurnoutSnapshot['coinholder'], casts?: TurnoutSnapshot['casts'], blankBallots?: number, miners?: TurnoutSnapshot['miners']) {
  const snapshot = buildSnapshot({
    round: 'Sapling pause poll', opensAt: ballot.opensOn, closesAt: ballot.closesAt, previousLabel: '', questions: [],
    sources: [{ id: panel.electionUuid, electionUuid: panel.electionUuid, kind: 'helios', name: panel.name, slot: 1, logos: [], previous: null }],
  }, { roster: null, chainStatus: null, bodies: {} }, now);
  Object.assign(snapshot.bodies[0], { state: 'live', value: 5, eligible, observedAt: new Date(now).toISOString(), releasedCounts, blankBallots });
  snapshot.coinholder = coinholder;
  snapshot.casts = casts;
  snapshot.miners = miners;
  return parse(renderToStaticMarkup(createElement(PollResults, { poll: 'sapling-pause', now, snapshot, failed: false })));
}

describe('governance results by electorate', () => {
  it('uses the same verification layout for current readings, linking each public source and guarding unreleased results', () => {
    const observedAt = '2026-12-24T16:20:00Z';
    const page = sapling(Date.parse(observedAt), [2, 1, 2], 12,
      { state: 'fetched', observedAt, data: { shares: 8, weights: [8, 2, 0] } },
      { state: 'fetched', observedAt, data: { height: 222, questions: { 1: 1 } } });
    const row = page.querySelector('[role="row"]')!;
    expect(row.querySelector('[role="cell"]')?.getAttribute('title')).toContain('1 cast');
    expect(page.querySelector('article')?.text.match(/Results after each poll closes · Coinholders 5 Jan, 18:00 UTC · Panels 5 Jan, 23:59 UTC/g)).toHaveLength(1);
    expect(page.querySelector('[role="table"]')?.text).not.toMatch(/Polling open|Read |Helios ballot|SIV ballot|details pending/);
    expect(page.querySelectorAll('[role="row"]')).toHaveLength(7);
    expect(row.querySelectorAll('span[aria-hidden="true"]')).toHaveLength(4);
    expect(row.text).toContain('8 accepted shares');
    expect(page.querySelector('article #round-ballot')).toBeTruthy();
    const audit = page.querySelector('details[data-state]')!;
    expect(audit.getAttribute('data-state')).toBe('pending');
    expect(audit.querySelector('h3')?.text).toBe('Verification');
    expect(audit.querySelectorAll('details summary strong').map(name => name.text)).toEqual(ballot.electorates.map(group => group.name));
    expect(audit.querySelectorAll('li[data-state=passed]')).toHaveLength(3);
    expect(audit.querySelectorAll('details[data-state=passed]')).toHaveLength(0);
    const groups = audit.querySelectorAll('details');
    expect(audit.text).not.toContain('Source pending');
    const spanish = groups.find(group => group.querySelector('strong')?.text === 'Zcash Español')!;
    expect(spanish.querySelectorAll('a').map(link => link.getAttribute('href'))).toEqual([
      'https://vote.heliosvoting.org/helios/elections/ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce/view',
      'https://vote.heliosvoting.org/helios/elections/ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce/voters/list',
    ]);
    expect(groups.at(-1)?.querySelector('a[href="https://miner-poll.zfnd.org/"]')).toBeTruthy();
    expect(audit.querySelector('a[href*="height=222"]')).toBeTruthy();
    expect(audit.querySelector('a[href*="' + SAPLING_COINHOLDERS.round + '"]')).toBeTruthy();
    expect(audit.querySelector('a[href*="' + panel.electionUuid + '"]')).toBeTruthy();
  });

  it('uses all eligible blocks for percentages and only releases fresh, reconciled final miner results', () => {
    const observedAt = '2027-01-06T01:00:00Z';
    const data = { updatedAt: observedAt, phase: 'final' as const, height: 3753600, tallied: 31101, withBallot: 3110,
      counts: [2000, 1000, 110] as [number, number, number] };
    const reading = { state: 'fetched' as const, observedAt, data };
    const render = (miners: TurnoutSnapshot['miners']) => sapling(Date.parse(observedAt), undefined, null, undefined, undefined, undefined, miners);
    const page = render(reading);
    const row = page.querySelectorAll('[role="row"]').at(-1)!;
    expect(row.text).toContain('3,110 blocks');
    expect(row.querySelectorAll('[role="cell"][data-answer] b').map(cell => cell.text)).toEqual(['6.4%', '3.2%', '0.4%']);
    expect(page.querySelectorAll('details[data-state]').at(-1)?.querySelectorAll('li[data-state=passed]')).toHaveLength(4);
    for (const withheld of [
      render({ ...reading, state: 'stale' }),
      render({ ...reading, data: { ...data, phase: 'confirming' } }),
      render({ ...reading, data: { ...data, withBallot: 3111 } }),
    ]) {
      expect(withheld.querySelectorAll('[role="cell"][data-answer]')).toHaveLength(0);
    }
  });

  it('timestamps a fallback cast count even when the share count is current', () => {
    const page = sapling(close - 1, undefined, null,
      { state: 'fetched', observedAt: ballot.closesAt, data: { shares: 6, weights: null } },
      { state: 'stale', observedAt: '2026-12-23T21:39:46Z', data: { height: 13185977, questions: { 1: 2 } } });
    expect(page.querySelector('[role="row"] [role="cell"]')?.getAttribute('title')).toContain('2 casts · Last available 23 Dec, 21:39 UTC · 6 accepted shares');
  });

  it('requires fresh observations for a successful check and flags inconsistent panel turnout', () => {
    const page = sapling(close, [2, 1, 2], 4,
      { state: 'stale', observedAt: ballot.closesAt, data: { shares: 5, weights: [1, 2, 3] } });
    const audit = page.querySelector('details[data-state]')!;
    expect(audit.getAttribute('data-state')).toBe('failed');
    expect(audit.querySelector('details')?.querySelectorAll('li[data-state=passed]')).toHaveLength(0);
    expect(audit.querySelector('li[data-state=failed]')?.text).toContain('5 ballots exceed the 4 eligible voters.');
  });

  it('uses accepted shares before the coinholder deadline and published ZEC weights after it', () => {
    const deadline = Date.parse(SAPLING_COINHOLDERS.closesAt);
    const reading = { state: 'fetched' as const, observedAt: SAPLING_COINHOLDERS.closesAt, data: { shares: 1, weights: [8, 2, 0] } };
    const before = sapling(deadline - 1, undefined, null, reading);
    expect(before.querySelector('[role="row"]')?.querySelectorAll('[role="cell"]').at(-1)?.text).toBe('1 accepted share');
    expect(before.querySelectorAll('[role="cell"][data-answer]')).toHaveLength(0);
    const after = sapling(deadline, undefined, null, reading);
    expect(after.querySelector('[data-phase="open"]')?.text).toBe('Polling open');
    expect(after.text).toContain('10 ZEC');
    expect(after.text).not.toContain('Results after');
    expect(after.querySelectorAll('[role="cell"][data-answer] b').map(cell => cell.text)).toEqual(['80.0%', '20.0%', '0.0%']);
  });
  it('shows turnout alone until the deadline, even if a reading contains choices', () => {
    const page = sapling(close - 1, [2, 1, 0]);
    expect(page.querySelector('[data-phase="open"]')?.text).toBe('Polling open');
    expect(page.text).toContain('5 of 12');
    expect(page.querySelectorAll('[role="cell"][data-answer]')).toHaveLength(0);
  });

  it('keeps a missing tally pending and shows known ballots even without a roster', () => {
    const page = sapling(close, undefined, null);
    expect(page.querySelector('[data-phase="closed"]')?.text).toBe('Awaiting tallies');
    expect(page.text).toContain('Awaiting published results');
    expect(page.text).toContain('5 ballots');
    expect(page.querySelectorAll('[role="cell"][data-answer]')).toHaveLength(0);
  });

  it('labels a partial release and divides by the answers counted within that panel', () => {
    const page = sapling(close, [2, 1, 0], 12, undefined, undefined, 2);
    expect(page.querySelector('[role="table"]')?.text).toContain('Percentages exclude blank ballots');
    expect(page.querySelector('[aria-label="5 ballots cast of 12 eligible voters, 2 blank ballots"] small')?.text).toBe('2 blank ballots');
    expect(page.querySelector('[data-phase="partial"]')?.text).toBe('Partial results');
    const cells = page.querySelectorAll('[role="cell"][data-answer]');
    expect(cells.map(cell => cell.getAttribute('data-label'))).toEqual(ballot.choices.map(choice => choice.label));
    expect(cells.map(cell => cell.querySelector('b')?.text)).toEqual(['66.7%', '33.3%', '0.0%']);
    expect(cells.map(cell => cell.querySelector('i')?.text)).toEqual(['2', '1', '0']);
    expect(page.querySelector('a[aria-label$="published tally on Helios"]')?.getAttribute('href')).toContain(panel.electionUuid);
    expect(page.querySelector('[aria-current="step"]')?.text).toContain('Tallies published');
  });

  it('distinguishes a released all-zero tally from a missing tally', () => {
    const page = sapling(close, [0, 0, 0], 12, undefined, undefined, 5);
    expect(page.querySelector('[role="table"]')?.text).toContain('No answers selected');
    expect(page.querySelector('[role="table"]')?.text).toContain('5 blank ballots');
    expect(page.querySelectorAll('[role="cell"][data-answer] b').map(cell => cell.text)).toEqual(['—', '—', '—']);
    expect(page.querySelectorAll('[role="cell"][data-answer] i').map(cell => cell.text)).toEqual(['0', '0', '0']);
    expect(page.querySelectorAll('i[data-answer]')).toHaveLength(0);
  });

  it('shows a failed reconciliation without publishing percentages or inferring blank ballots', () => {
    const snapshot = buildSnapshot({
      round: 'Sapling pause poll', opensAt: ballot.opensOn, closesAt: ballot.closesAt, previousLabel: '', questions: [],
      sources: [{ id: brasil.electionUuid, electionUuid: brasil.electionUuid, kind: 'helios', name: brasil.name, slot: 1, logos: [], previous: null }],
    }, { roster: null, chainStatus: null, bodies: {} }, close);
    Object.assign(snapshot.bodies[0], { state: 'live', value: 5, eligible: 20, observedAt: ballot.closesAt, tallyMismatch: true });
    const page = parse(renderToStaticMarkup(createElement(PollResults, { poll: 'sapling-pause', now: close, snapshot, failed: false })));
    const table = page.querySelector('[role="table"]')!;
    expect(table.text).toContain('5 of 20');
    expect(table.text).toContain('Tally mismatch');
    expect(table.text).not.toMatch(/%|blank/);
    expect(page.querySelector('li[data-state=failed]')?.text).toContain('Results withheld');
  });

  it('preserves the NU7.1 miner column order, unit and share of all blocks', () => {
    const page = parse(renderToStaticMarkup(createElement(CoinholderResult, { result: {
      phase: 'final', closesAt: ballot.closesAt, checkedAt: null, checks: [], fingerprint: null, sources: [], questions: [],
      labels: [{ id: 1, label: 'Archived question' }], panels: [{
        id: 'miners', name: 'Miners', unit: 'blocks', system: 'Blocks', ballots: null, eligible: null, base: 100,
        checks: [], sources: [], questions: { 1: [{ label: 'Support', zec: 30 }, { label: 'Oppose', zec: 20 }, { label: 'Abstain', zec: 10 }] },
      }],
    } })));
    expect(page.querySelectorAll('[role="cell"][data-answer]').map(cell => cell.getAttribute('aria-label'))).toEqual([
      'Support: 30.0%, 30 blocks', 'Abstain: 10.0%, 10 blocks', 'Oppose: 20.0%, 20 blocks',
    ]);
    expect(page.querySelector('i[data-answer="none"]')?.getAttribute('style')).toContain('flex-grow:40');
  });
});
