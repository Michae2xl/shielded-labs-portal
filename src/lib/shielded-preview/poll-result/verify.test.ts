import { describe, expect, it } from 'vitest';
import valarSummary from './fixtures/nu7-scope-valar-summary.json';
import valarTally from './fixtures/nu7-scope-valar-tally.json';
import zfSummary from './fixtures/nu7-scope-zf-summary.json';
import zfTally from './fixtures/nu7-scope-zf-tally.json';
import { verifyResult, type VerifyInput } from './verify';
import { stepsDone } from './view';

// The NU7 scope poll of September 2026, finalized: the two servers' real answers, saved on 30 Nov 2026.
const ROUND = '16eef7ebc77e0e04fb1c7329abfcc390f4a0c002964671ebb360914a3e5a3f11';
const CLOSES = '2026-09-14T19:00:00Z';
const after = Date.parse('2026-09-15T00:00:00Z');
const questions = [1, 2, 3, 4, 5].map((id) => ({ id, label: `Question ${id}` }));
const base: VerifyInput = {
  round: ROUND, closesAt: CLOSES, questions, casts: 6_677, sharesOnChain: 104_092, queue: { waiting: 0, servers: 15, asked: 15 }, published: null, sources: [], now: after,
  hosts: [{ name: 'Valar Group', summary: valarSummary, tally: valarTally }, { name: 'Zcash Foundation mirror', summary: zfSummary, tally: zfTally }],
};
const states = (input: VerifyInput) => Object.fromEntries(verifyResult(input).checks.map((check) => [check.id, check.state]));
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('coinholder result verification', () => {
  it('reads the finalized NU7 scope poll and passes every check the servers can answer', () => {
    const result = verifyResult(base);
    expect(result.phase).toBe('final');
    expect(states(base)).toEqual({ finalized: 'passed', shares: 'passed', rows: 'passed', servers: 'passed', published: 'pending' });
    expect(result.questions[0].answers).toEqual([
      { label: 'Smooth issuance curve.', zec: 179_079 / 8 }, { label: 'Preserve halvings.', zec: 19_007_459 / 8 },
      { label: 'Do not include issuance smoothing in NU7.', zec: 33_181 / 8 }, { label: 'Abstain.', zec: 8_577 / 8 },
    ]);
    expect(result.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyResult(base).fingerprint).toBe(result.fingerprint);
    expect(stepsDone(result, after, Date.parse(CLOSES))).toBe(3);
  });

  it('fails the server check when the mirror publishes a different weight', () => {
    const tally = copy(zfTally);
    const summary = copy(zfSummary);
    tally.results[0].total_value += 8;
    summary.proposals[0].options[0].total_value += 8;
    const input = { ...base, hosts: [base.hosts[0], { name: 'Zcash Foundation mirror', summary, tally }] };
    expect(states(input)).toMatchObject({ rows: 'passed', servers: 'failed' });
    expect(verifyResult(input).fingerprint).toBe(verifyResult(base).fingerprint);
  });

  it('fails the row check when a tally row is missing or differs from the summary', () => {
    const tally = copy(valarTally);
    tally.results.pop();
    const input = { ...base, hosts: [{ name: 'Valar Group', summary: valarSummary, tally }, base.hosts[1]] };
    const result = verifyResult(input);
    expect(states(input).rows).toBe('failed');
    expect(result.phase).toBe('counting');
    expect(result.questions).toEqual([]);
  });

  it('waits while the round is open or tallying and shows no weights', () => {
    const open = { ...copy(valarSummary), status: 1 };
    const tallying = { ...copy(valarSummary), status: 2 };
    const before = { ...base, now: Date.parse(CLOSES) - 60_000, queue: { waiting: 120, servers: 15, asked: 15 }, hosts: [{ name: 'Valar Group', summary: open, tally: null }, { name: 'Zcash Foundation mirror', summary: open, tally: null }] };
    expect(verifyResult(before).phase).toBe('open');
    expect(states(before)).toEqual({ finalized: 'pending', shares: 'pending', rows: 'pending', servers: 'pending', published: 'pending' });
    const counting = { ...base, hosts: [{ name: 'Valar Group', summary: tallying, tally: null }, { name: 'Zcash Foundation mirror', summary: null, tally: null }] };
    const result = verifyResult(counting);
    expect(result.phase).toBe('counting');
    expect(result.questions).toEqual([]);
    expect(result.fingerprint).toBeNull();
    expect(states(counting)).toMatchObject({ finalized: 'pending', shares: 'passed', servers: 'pending' });
  });

  it('keeps the server check waiting when only one server has the tally', () => {
    const input = { ...base, hosts: [base.hosts[0], { name: 'Zcash Foundation mirror', summary: null, tally: null }] };
    expect(verifyResult(input).phase).toBe('final');
    expect(states(input)).toMatchObject({ finalized: 'passed', rows: 'passed', servers: 'pending' });
  });

  it('compares the posted result answer by answer', () => {
    const posted = Object.fromEntries(verifyResult(base).questions.map((q) => [q.id, q.answers.map((a) => a.zec)]));
    expect(states({ ...base, published: { href: 'https://example.org/result', questions: posted } }).published).toBe('passed');
    const off = { ...posted, 3: posted[3].map((zec, i) => (i === 0 ? zec + 1 : zec)) };
    const result = verifyResult({ ...base, published: { href: 'https://example.org/result', questions: off } });
    expect(result.checks.find((c) => c.id === 'published')?.state).toBe('failed');
    expect(stepsDone(result, after, Date.parse(CLOSES))).toBe(3);
  });

  it('compares a post that gives only some answers, in whole ZEC, at that precision', () => {
    const tally = verifyResult(base).questions;
    const leading = Object.fromEntries(tally.map((q) => {
      const top = Math.max(...q.answers.map((a) => a.zec));
      return [q.id, q.answers.map((a) => (a.zec === top ? Math.round(a.zec) : null))];
    }));
    const result = verifyResult({ ...base, published: { href: 'https://example.org/result', questions: leading } });
    expect(result.checks.find((c) => c.id === 'published')).toMatchObject({ state: 'passed', detail: `All ${tally.length} posted figures equal the tally in whole ZEC.` });
    const first = leading[tally[0].id].findIndex((zec) => zec !== null);
    const wrong = { ...leading, [tally[0].id]: leading[tally[0].id].map((zec, i) => (i === first ? (zec ?? 0) + 1 : zec)) };
    expect(states({ ...base, published: { href: 'https://example.org/result', questions: wrong } }).published).toBe('failed');
    // A question the post leaves out entirely is not a match.
    const silent = { ...leading, [tally[0].id]: tally[0].answers.map(() => null) };
    expect(states({ ...base, published: { href: 'https://example.org/result', questions: silent } }).published).toBe('failed');
  });
});
