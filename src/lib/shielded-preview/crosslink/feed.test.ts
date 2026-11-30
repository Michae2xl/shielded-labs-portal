import { describe, expect, it } from 'vitest';
import { crosslinkVideoCount } from '../crosslink-guide/workshops';
import { editorialCatalog } from '../editorial/library';
import { crosslinkFeed, feedKinds } from './feed';
import { crosslinkRoadmap } from './roadmap';

const feed = crosslinkFeed();
const count = (kind: string) => feed.filter(item => item.kind === kind).length;

describe('Crosslink dated feed', () => {
  it('puts posts, videos, releases and milestones in one list, newest first', () => {
    expect(feedKinds).toEqual(['Post', 'Video', 'Release', 'Milestone']);
    const dates = feed.map(item => item.date);
    for (const date of dates) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(new Set(feed.map(item => item.id)).size).toBe(feed.length);
  });

  it('takes every item from a record the portal already keeps', () => {
    expect(count('Milestone')).toBe(crosslinkRoadmap.milestones.length);
    expect(count('Post')).toBe(editorialCatalog.filter(entry => entry.view === 'blog' && entry.projects.includes('crosslink')).length);
    expect(count('Video')).toBe(crosslinkVideoCount);
    expect(feed.filter(item => item.kind === 'Release').map(item => item.title.slice(0, 3))).toEqual(['v19', 'v18', 'v17', 'v16', 'v15']);
    expect(feed.length).toBe(count('Post') + count('Video') + count('Release') + count('Milestone'));
  });

  it('opens with the latest release and dates it as its source does', () => {
    expect(feed[0]).toEqual({ id: 'release:v19', date: '2026-11-24', kind: 'Release', title: 'v19 · withdrawals wait for finality', href: 'https://github.com/ShieldedLabs/crosslink_monolith/releases/tag/v19' });
    expect(feed.find(item => item.id === 'release:v15')?.date).toBe('2026-10-13');
  });

  it('links a milestone to its heading in the roadmap and a post to its page in the portal', () => {
    expect(feed.find(item => item.kind === 'Milestone' && item.date === '2026-04-15')).toMatchObject({ title: 'Milestone 5 · Pre-Productionization, Tech Debt, Final Refactoring', href: '?view=projects&project=crosslink&section=resources&record=crosslink-roadmap#pre-productionization-tech-debt-final-refactoring' });
    for (const item of feed) expect(item.href.startsWith('?view=') || item.href.startsWith('https://'), item.id).toBe(true);
    for (const item of feed.filter(entry => entry.kind === 'Video')) expect(new URL(item.href).hostname).toBe('www.youtube.com');
  });
});
