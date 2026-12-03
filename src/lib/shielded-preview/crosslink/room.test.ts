import { describe, expect, it } from 'vitest';
import { instructionsTag, releaseTag } from '../crosslink-guide/history';
import { debates } from '../transparency/debates';
import { crosslinkFeed, type FeedItem } from './feed';
import { crosslinkRoadmap } from './roadmap';
import { attentionGaps, portalLink, releaseTagOf, roomAttention, roomComms, roomDay, roomDebate, roomDocs, roomTiles, roomTimeline, STALE_DAYS } from './room';

const debate = debates.find(item => item.id === 'crosslink')!;
const item = (date: string, kind: FeedItem['kind'], id = `${kind}:${date}`): FeedItem => ({ id, date, kind, title: id, href: '?view=blog' });

describe('Crosslink room', () => {
  it('reads the release tile and leaves the tiles without a source empty', () => {
    const [release, next, questions] = roomTiles();
    expect(release).toMatchObject({ value: releaseTag, gap: null, href: `https://github.com/ShieldedLabs/crosslink_monolith/releases/tag/${releaseTag}` });
    expect(roomTiles('v99')[0]).toMatchObject({ value: 'v99', detail: 'The latest release GitHub reports' });
    expect(next.value).toBeNull();
    expect(next.detail).toContain(crosslinkRoadmap.window.label);
    expect(next.gap?.from).toBe('The engineering roadmap');
    expect(questions).toMatchObject({ value: null, detail: null, href: null });
    expect(questions.gap).not.toBeNull();
  });

  it('puts both tracks on one axis, a row per quarter, newest first', () => {
    const timeline = roomTimeline([item('2026-11-24', 'Release'), item('2026-10-01', 'Video'), item('2026-05-29', 'Post'), item('2025-03-21', 'Milestone')]);
    expect(timeline.periods.map(period => period.label)).toEqual(['Q4 2026', 'Q2 2026', 'Q1 2025']);
    expect(timeline.periods[0].technical.map(entry => entry.kind)).toEqual(['Release']);
    expect(timeline.periods[0].comms.map(entry => entry.kind)).toEqual(['Video']);
    expect(timeline.periods[0].comms[0]).toMatchObject({ href: '/?view=blog', mark: 'public' });
    expect(timeline.periods[2]).toMatchObject({ comms: [] });
  });

  it('keeps every dated record once and names no upcoming item', () => {
    const feed = crosslinkFeed();
    const timeline = roomTimeline();
    const shown = timeline.periods.flatMap(period => [...period.technical, ...period.comms]);
    expect(shown).toHaveLength(feed.length);
    expect(new Set(shown.map(entry => entry.id)).size).toBe(feed.length);
    expect(timeline.upcoming.technical.from).toBe('The engineering roadmap');
    expect(timeline.upcoming.comms.missing).toContain('No planned');
  });

  it('lists a check as due only after the limit', () => {
    const after = (days: number) => new Date(Date.parse(debate.verifiedOn) + days * 86_400_000).toISOString().slice(0, 10);
    expect(roomAttention(after(STALE_DAYS)).find(row => row.id === 'debate')).toBeUndefined();
    expect(roomAttention(after(STALE_DAYS + 1)).find(row => row.id === 'debate')?.text).toBe(`Debate sources last checked on ${roomDay(debate.verifiedOn)}, ${STALE_DAYS + 1} days ago`);
  });

  it('says when the guide or its instructions are behind the release', () => {
    const rows = roomAttention(debate.verifiedOn, 'v99');
    expect(rows.find(row => row.id === 'guide')?.text).toBe(`The test guide was reviewed against ${releaseTag}; GitHub reports v99`);
    expect(rows.find(row => row.id === 'instructions')?.text).toContain(`${instructionsTag}; the current release is v99`);
    expect(roomAttention(debate.verifiedOn).find(row => row.id === 'guide')).toBeUndefined();
    expect(roomAttention(debate.verifiedOn, instructionsTag).find(row => row.id === 'instructions')).toBeUndefined();
  });

  it('fills only the published stage of the pipeline', () => {
    const stages = roomComms();
    const published = crosslinkFeed().filter(entry => entry.kind === 'Post' || entry.kind === 'Video');
    expect(stages.map(stage => stage.label)).toEqual(['Draft', 'Review', 'Scheduled', 'Published']);
    for (const stage of stages.slice(0, 3)) expect(stage).toMatchObject({ total: null, latest: [] });
    expect(stages[3]).toMatchObject({ total: published.length, gap: null });
    expect(stages[3].latest.map(entry => entry.id)).toEqual(published.slice(0, 4).map(entry => entry.id));
  });

  it('counts the debate from the record the Debate tab draws', () => {
    const summary = roomDebate();
    expect(summary.total).toBe(debate.sides.flatMap(side => side.points).length);
    expect(summary.sides.reduce((sum, side) => sum + side.total, 0)).toBe(summary.total);
    expect(summary.latest).toHaveLength(4);
    expect([...summary.latest].sort((a, b) => b.date.localeCompare(a.date))).toEqual(summary.latest);
    expect(summary.checkedOn).toBe(debate.verifiedOn);
  });

  it('indexes published documents and names no owner', () => {
    const docs = roomDocs();
    expect(docs.map(doc => doc.id)).toEqual(expect.arrayContaining(['crosslink-faq', 'crosslink-roadmap', 'crosslink-handbook']));
    expect(docs.find(doc => doc.id.startsWith('pr-1216-'))).toMatchObject({ where: 'zcash/zips pull request 1216', source: 'https://github.com/zcash/zips/pull/1216' });
    for (const doc of docs) {
      expect(doc.owner).toBeNull();
      expect(doc.mark).toBe('public');
      expect(doc.href.startsWith('/?') || doc.href.startsWith('http')).toBe(true);
    }
  });

  it('carries only public items and stays descriptive', () => {
    const all = JSON.stringify([roomTiles(), roomTimeline(), roomAttention('2026-12-02'), attentionGaps, roomComms(), roomDebate(), roomDocs()]);
    expect(all).not.toMatch(/"mark":"(internal|draft)"/);
    for (const phrase of ['soon', 'on track', 'ahead of', 'will be']) expect(all.toLowerCase()).not.toContain(phrase);
  });

  it('reads the release tag from the portal data answer, and nothing else', () => {
    expect(releaseTagOf({ crosslinkRelease: { tag: 'v20' } })).toBe('v20');
    for (const raw of [null, {}, { crosslinkRelease: null }, { crosslinkRelease: { tag: 20 } }, { crosslinkRelease: { tag: '<b>v20</b>' } }]) expect(releaseTagOf(raw)).toBeNull();
  });

  it('turns portal addresses into links from outside the portal frame', () => {
    expect(portalLink('?view=projects&project=crosslink')).toBe('/?view=projects&project=crosslink');
    expect(portalLink('https://example.org/a')).toBe('https://example.org/a');
  });
});
