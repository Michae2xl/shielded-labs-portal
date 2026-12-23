import { describe, expect, it } from 'vitest';
import { HELIOS_PAGE, heliosBallotTimes, heliosUrls, heliosVoterIds } from './helios';

const BRASIL = 'b2b63125-8cee-4f9c-bab5-dd8d5de0d030';

describe('panels on Helios', () => {
  it('keeps one time per voter, converting the latest Pacific ballot time to UTC', () => {
    const times = heliosBallotTimes([
      { voter_uuid: 'a', cast_at: '2026-11-16 11:39:21.731163', vote_hash: 'h1' },
      { voter_uuid: 'b', cast_at: '2026-11-16 12:24:46.692601', vote_hash: 'h2' },
      { voter_uuid: 'a', cast_at: '2026-11-16 13:00:00.000001', vote_hash: 'h3' },
    ]);
    expect(times.sort()).toEqual([Date.parse('2026-11-16T20:24:46.692Z'), Date.parse('2026-11-16T21:00:00.000Z')]);
    expect(() => heliosBallotTimes({ ballots: [] })).toThrow();
  });
  it.each([
    ['2026-12-23 12:08:00', '2026-12-23T20:08:00Z'],
    ['2026-11-19 16:21:00', '2026-11-20T00:21:00Z'],
    ['2026-07-01 15:30:00', '2026-07-01T22:30:00Z'],
    ['2026-03-08 03:15:00', '2026-03-08T10:15:00Z'],
    ['2026-11-01 01:30:00', '2026-11-01T08:30:00Z'],
    ['2026-11-01 02:15:00', '2026-11-01T10:15:00Z'],
    ['2026-12-23T20:08:00.123456Z', '2026-12-23T20:08:00.123Z'],
    ['2026-12-23 17:08:00-03:00', '2026-12-23T20:08:00Z'],
    ['2026-12-23 17:08:00-0300', '2026-12-23T20:08:00Z'],
  ])('maps %s to %s for UTC charts and daily counts', (cast_at, expected) => {
    expect(heliosBallotTimes([{ voter_uuid: 'a', cast_at }])).toEqual([Date.parse(expected)]);
  });
  it('counts voters with missing or impossible times without inventing a chart point', () => {
    expect(heliosBallotTimes([
      { voter_uuid: 'a', cast_at: null },
      { voter_uuid: 'b', cast_at: 'invalid' },
      { voter_uuid: 'c', cast_at: '2026-03-08 02:15:00' },
      { voter_uuid: 'd', cast_at: '2026-11-31 10:00:00' },
    ])).toEqual([NaN, NaN, NaN, NaN]);
  });
  it('counts a ballot without a time, and never returns ids or names', () => {
    expect(heliosBallotTimes([{ voter_uuid: 'a' }])).toHaveLength(1);
    expect(heliosVoterIds([{ uuid: 'v1', name: 'Someone' }])).toEqual(['v1']);
  });
  it('builds URLs only for an election id', () => {
    expect(heliosUrls(BRASIL).ballots).toBe(`https://vote.heliosvoting.org/helios/elections/${BRASIL}/ballots/`);
    expect(heliosUrls(BRASIL).voters('v 2')).toBe(`https://vote.heliosvoting.org/helios/elections/${BRASIL}/voters/?limit=${HELIOS_PAGE}&after=v%202`);
    expect(() => heliosUrls('../admin')).toThrow('Helios');
  });
});
