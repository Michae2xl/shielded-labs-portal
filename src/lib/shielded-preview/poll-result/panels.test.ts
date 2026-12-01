import { describe, expect, it } from 'vitest';
import { panelResult, parseHeliosResult, parseSivResult, readHelios, readSiv, recordedResult, tallyFits } from './panels';

const answers = (...row: number[]) => [{ label: 'Support', zec: row[0] }, { label: 'Oppose', zec: row[1] }, { label: 'Abstain', zec: row[2] }];
const helios = (names: string[]) => ({ questions: Array.from({ length: 5 }, () => ({ answers: names })) });
const rows = [[8, 9, 1], [11, 6, 1], [7, 9, 2], [9, 8, 1], [13, 3, 2]];
const siv = (unlocked: boolean) => ({
  has_decrypted_votes: unlocked,
  ballot_design: [1, 2, 3, 4, 5].map((n) => ({ id: `Question ${n}`, options: [{ name: 'Support' }, { name: 'Oppose' }, { name: 'Abstain' }] })),
});

describe('panel tallies', () => {
  it('reads a released Helios result, in English, Portuguese or Spanish', () => {
    expect(parseHeliosResult(helios(['Support', 'Oppose', 'Abstain']), rows, 5).questions[1]).toEqual(answers(8, 9, 1));
    expect(parseHeliosResult(helios(['Apoio', 'Sou contra', 'Abster-se']), rows, 5).questions[5]).toEqual(answers(13, 3, 2));
    expect(parseHeliosResult(helios(['A favor', 'En contra', 'Me abstengo']), rows, 5).questions[2]).toEqual(answers(11, 6, 1));
  });
  it('refuses a Helios result whose answers are not the three expected, in order', () => {
    expect(() => parseHeliosResult(helios(['Oppose', 'Support', 'Abstain']), rows, 5)).toThrow('Unexpected answers');
    expect(() => parseHeliosResult(helios(['Support', 'Oppose', 'Abstain']), rows.slice(1), 5)).toThrow('Unexpected number');
    expect(() => parseHeliosResult(helios(['Support', 'Oppose', 'Abstain']), [[1, 2], ...rows.slice(1)], 5)).toThrow('Unexpected answers');
  });
  it('counts unlocked SIV votes per answer and keeps no ballot', () => {
    const votes = [
      { tracking: '1111', 'Question 1': 'Support', 'Question 2': 'Oppose', 'Question 3': 'Abstain', 'Question 4': 'Support', 'Question 5': 'Support' },
      { tracking: '2222', 'Question 1': 'Oppose', 'Question 2': 'Oppose', 'Question 5': 'BLANK' },
    ];
    const tally = parseSivResult(siv(true), votes, 5)!;
    expect(tally.ballots).toBe(2);
    expect(tally.questions[1]).toEqual(answers(1, 1, 0));
    expect(tally.questions[2]).toEqual(answers(0, 2, 0));
    expect(tally.questions[5]).toEqual(answers(1, 0, 0));
    expect(JSON.stringify(tally)).not.toMatch(/1111|2222|tracking/);
    expect(tallyFits(tally, null)).toBe(true);
  });
  it('waits while SIV has not unlocked the votes, and refuses an answer it does not know', () => {
    expect(parseSivResult(siv(false), [], 5)).toBeNull();
    expect(parseSivResult(siv(true), [], 5)).toBeNull();
    expect(() => parseSivResult(siv(true), [{ 'Question 1': 'Maybe' }], 5)).toThrow('Unexpected answer');
  });
  it('flags a tally that counts more answers than ballots', () => {
    const tally = parseHeliosResult(helios(['Support', 'Oppose', 'Abstain']), rows, 5);
    expect(tallyFits(tally, 18)).toBe(true);
    expect(tallyFits(tally, 17)).toBe(false);
  });

  const CLOSES = '2026-12-01T02:59:00Z';
  const after = Date.parse('2026-12-01T03:30:00Z');
  const election = { ...helios(['Support', 'Oppose', 'Abstain']), frozen_at: '2026-11-16 19:05:15.427074', voting_ends_at: '2026-11-30 23:59:00' };
  const states = (panel: ReturnType<typeof panelResult>) => Object.fromEntries(panel.checks.map((check) => [check.id, check.state]));
  const base = { id: 'p', name: 'Panel', manager: null, sources: [], eligible: 31, closesAt: CLOSES };

  it('checks a Helios panel against its own election: frozen ballot, own closing time, released tally, counts within ballots', () => {
    const waiting = panelResult({ ...base, kind: 'helios', ballots: 18, reading: readHelios(election, null, 5), now: Date.parse('2026-11-30T23:00:00Z') });
    expect(states(waiting)).toEqual({ ballot: 'passed', closed: 'pending', released: 'pending', counted: 'pending' });
    expect(waiting.questions).toEqual({});
    const closed = panelResult({ ...base, kind: 'helios', ballots: 18, reading: readHelios(election, null, 5), now: Date.parse('2026-12-01T00:10:00Z') });
    expect(states(closed)).toMatchObject({ closed: 'passed', released: 'pending' });
    const released = panelResult({ ...base, kind: 'helios', ballots: 18, reading: readHelios(election, rows, 5), now: after });
    expect(states(released)).toEqual({ ballot: 'passed', closed: 'passed', released: 'passed', counted: 'passed' });
    expect(released.questions[2]).toEqual(answers(11, 6, 1));
    const over = panelResult({ ...base, kind: 'helios', ballots: 17, reading: readHelios(election, rows, 5), now: after });
    expect(states(over).counted).toBe('failed');
    expect(over.questions).toEqual({});
  });

  it('checks ZCAP on SIV: final ballot design, votes unlocked, every accepted vote counted', () => {
    const votes = [{ 'Question 1': 'Support' }, { 'Question 1': 'Oppose', 'Question 2': 'Abstain' }];
    const info = { ...siv(true), ballot_design_finalized: true };
    const locked = panelResult({ ...base, kind: 'siv', manager: 'Zcash Foundation', ballots: 2, reading: readSiv({ ...siv(false), ballot_design_finalized: true }, { num_votes: 2 }, null, 5), now: after });
    expect(states(locked)).toEqual({ ballot: 'passed', closed: 'passed', released: 'pending', counted: 'pending' });
    const unlocked = panelResult({ ...base, kind: 'siv', manager: 'Zcash Foundation', ballots: 2, reading: readSiv(info, { num_votes: 2 }, votes, 5), now: after });
    expect(states(unlocked)).toEqual({ ballot: 'passed', closed: 'passed', released: 'passed', counted: 'passed' });
    expect(unlocked.system).toBe('SIV · Zcash Foundation');
    const short = panelResult({ ...base, kind: 'siv', manager: 'Zcash Foundation', ballots: 3, reading: readSiv(info, { num_votes: 3 }, votes, 5), now: after });
    expect(states(short).counted).toBe('failed');
    expect(short.questions).toEqual({});
    expect(states(panelResult({ ...base, kind: 'siv', manager: null, ballots: null, reading: null, now: after })).ballot).toBe('pending');
  });

  it('checks a tally copied by hand: every question complete and adding up to the same ballots, the organizers\' post awaited', () => {
    const tally = { answers: { 1: [1, 15, 0], 2: [9, 6, 1], 3: [9, 5, 2], 4: [13, 1, 2], 5: [13, 1, 2] }, system: 'Helios, private page', note: 'copied by hand', posted: null };
    const copied = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: true, tally, sources: [] });
    expect(states(copied)).toEqual({ ballot: 'passed', counted: 'passed', posted: 'pending' });
    expect(copied).toMatchObject({ ballots: 16, system: 'Helios, private page', note: 'copied by hand' });
    expect(copied.questions[1]).toEqual(answers(1, 15, 0));
    const uneven = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: true, tally: { ...tally, answers: { ...tally.answers, 2: [9, 6, 0] } }, sources: [] });
    expect(states(uneven).counted).toBe('failed');
    expect(uneven.questions).toEqual({});
    const missing = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: true, tally: { ...tally, answers: { 1: [1, 15, 0] } }, sources: [] });
    expect(states(missing).ballot).toBe('failed');
    const posted = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: true, tally: { ...tally, posted: 'https://forum.zcashcommunity.com/t/59819' }, sources: [] });
    expect(states(posted).posted).toBe('passed');
    expect(posted.sources).toEqual([{ label: "Organizers' post", href: 'https://forum.zcashcommunity.com/t/59819' }]);
    // The post already given as the source is not linked twice.
    const linked = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: true, tally: { ...tally, posted: 'https://forum.zcashcommunity.com/t/59819' }, sources: [{ label: "Organizers' post", href: 'https://forum.zcashcommunity.com/t/59819' }] });
    expect(linked.sources).toHaveLength(1);
    const early = recordedResult({ id: 'es', name: 'Zcash Español', questions: 5, released: false, tally, sources: [] });
    expect(states(early)).toEqual({ ballot: 'pending', counted: 'pending', posted: 'pending' });
    expect(early).toMatchObject({ ballots: null, questions: {} });
    expect(JSON.stringify(early)).not.toMatch(/Support|Oppose|Abstain/);
  });
});
